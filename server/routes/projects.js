const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const authGuard = require('../middleware/authGuard');
const upload = require('../middleware/upload');
const projectService = require('../services/projectService');
const reviewService = require('../services/reviewService');
const llmReviewService = require('../services/llmReviewService');
const versionService = require('../services/versionService');
const tagService = require('../services/tagService');
const accessService = require('../services/accessService');
const { getMimeType } = require('../utils/mime');
const { sanitizeRelPath } = require('../utils/filename');
const config = require('../config');
const { query } = require('../db');
const { getLang, t, translateError } = require('../i18n');

// 将 multer 收到的文件映射为内部结构，并清洗相对路径；
// 路径非法（含 ../ 等）的文件直接丢弃并删除其临时文件
async function mapUploadedFiles(reqFiles) {
  const files = [];
  for (const file of reqFiles) {
    const relPath = sanitizeRelPath(file.originalname);
    if (!relPath) {
      await fs.promises.rm(file.path, { force: true }).catch(() => {});
      continue;
    }
    files.push({
      tempPath: file.path,
      relPath,
      mimeType: getMimeType(file.originalname),
      size: file.size,
    });
  }
  return files;
}

// 上传创建项目
router.post('/', authGuard, upload.array('files', config.storage.maxFileCount), async (req, res) => {
  const lang = getLang(req);
  try {
    const files = await mapUploadedFiles(req.files || []);
    if (files.length === 0) {
      return res.status(400).json({ error: t(lang, 'upload.noFiles') });
    }

    const totalSize = files.reduce((sum, f) => sum + f.size, 0);
    if (totalSize > config.storage.maxProjectSize) {
      return res.status(400).json({ error: t(lang, 'upload.projectTooLarge') });
    }

    let name = req.body.name || '';
    if (!name) {
      const firstPath = files[0].relPath;
      name = firstPath.includes('/') ? firstPath.split('/')[0] : path.basename(firstPath, path.extname(firstPath));
    }

    const expiresIn = parseInt(req.body.expiresIn, 10) || null;
    const visibility = ['private', 'team', 'public'].includes(req.body.visibility) ? req.body.visibility : 'team';

    // 目标目录（可选，默认根目录）
    let dirId = null;
    if (req.body.dirId !== undefined && req.body.dirId !== '' && req.body.dirId !== null) {
      dirId = parseInt(req.body.dirId, 10);
      const dirs = await query('SELECT id FROM directories WHERE id = ? AND user_id = ?', [dirId, req.session.user.id]);
      if (!dirs.length) return res.status(400).json({ error: t(lang, 'upload.dirNotFound') });
    }
    const tags = req.body.tags ? req.body.tags.split(',').map(t => t.trim()).filter(Boolean) : [];

    const result = await projectService.createProject(req.session.user.id, name, files, expiresIn, visibility, dirId);

    // 设置标签
    if (tags.length) {
      await tagService.setProjectTags(req.session.user.id, result.projectId, tags);
    }

    // 审查流水线
    const reviewMode = config.review.mode;
    if (reviewMode === 'strict') {
      const review = await reviewService.reviewProject(result.projectId, result.shortId);
      if (review.passed) await llmReviewService.llmReviewProject(result.projectId, result.shortId);
    } else if (reviewMode === 'standard') {
      (async () => {
        try {
          const review = await reviewService.reviewProject(result.projectId, result.shortId);
          if (review.passed) await llmReviewService.llmReviewProject(result.projectId, result.shortId);
        } catch (err) { console.error('Review pipeline failed:', err.message); }
      })();
    } else {
      const { query } = require('../db');
      query('UPDATE projects SET review_status = ? WHERE id = ?', ['passed', result.projectId]);
    }

    const url = `${config.serviceUrl}/s/${result.shortId}`;
    res.status(201).json({
      projectId: result.projectId,
      shortId: result.shortId,
      entryFile: result.entryFile,
      url,
      expiresAt: result.expiresAt || null,
      reviewStatus: reviewMode === 'relaxed' ? 'passed' : 'pending',
    });
  } catch (err) {
    console.error('Upload failed:', err);
    res.status(500).json({ error: t(lang, 'upload.failed') + ': ' + err.message });
  }
});

// 项目列表（自己的）
router.get('/', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const dirId = (req.query.dirId === undefined || req.query.dirId === '') ? null : parseInt(req.query.dirId, 10);
    const projects = await projectService.listProjects(req.session.user.id, dirId);
    // 附加标签
    for (const p of projects) {
      p.tags = await tagService.getProjectTags(p.id);
    }
    res.json({ projects });
  } catch (err) {
    res.status(500).json({ error: t(lang, 'projects.listFailed') });
  }
});

// 搜索项目
router.get('/search', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const { q, tag } = req.query;
    const projects = await tagService.searchProjects(req.session.user.id, q || '', tag || '');
    res.json({ projects });
  } catch (err) {
    res.status(500).json({ error: t(lang, 'projects.searchFailed') });
  }
});

// 获取所有标签
router.get('/tags', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const tags = await tagService.getAllTags();
    res.json({ tags });
  } catch (err) {
    res.status(500).json({ error: t(lang, 'projects.tagsFailed') });
  }
});

// 项目详情（含统计）
router.get('/:id', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const projectId = parseInt(req.params.id, 10);
    const project = await projectService.getProjectById(req.session.user.id, projectId);
    if (!project) return res.status(404).json({ error: t(lang, 'projects.notFound') });
    const stats = await accessService.getAccessStats(projectId);
    const tags = await tagService.getProjectTags(projectId);
    res.json({ project, stats, tags });
  } catch (err) {
    res.status(500).json({ error: t(lang, 'projects.detailFailed') });
  }
});

// 覆盖上传（新版本）
router.post('/:id/upload', authGuard, upload.array('files', config.storage.maxFileCount), async (req, res) => {
  const lang = getLang(req);
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: t(lang, 'upload.noFiles') });
    }

    const files = await mapUploadedFiles(req.files);
    if (files.length === 0) {
      return res.status(400).json({ error: t(lang, 'upload.noValidFiles') });
    }

    const projectId = parseInt(req.params.id, 10);
    const result = await versionService.uploadNewVersion(req.session.user.id, projectId, files);

    res.json({
      version: result.version,
      message: t(lang, 'projects.updatedToVersion', { n: result.version }),
    });
  } catch (err) {
    res.status(400).json({ error: translateError(lang, err) });
  }
});

// 版本历史
router.get('/:id/versions', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const projectId = parseInt(req.params.id, 10);
    const result = await versionService.getVersionHistory(req.session.user.id, projectId);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: translateError(lang, err) });
  }
});

// 设置标签
router.put('/:id/tags', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const projectId = parseInt(req.params.id, 10);
    const { tags } = req.body;
    if (!Array.isArray(tags)) return res.status(400).json({ error: t(lang, 'projects.tagsMustBeArray') });
    await tagService.setProjectTags(req.session.user.id, projectId, tags);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: translateError(lang, err) });
  }
});

// 修改有效期（expiresIn 为天数；null/0 表示永久）
router.put('/:id/expires', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const projectId = parseInt(req.params.id, 10);
    const raw = req.body.expiresIn;
    const days = raw === null || raw === '' || raw === undefined ? null : parseInt(raw, 10);

    let expiresAt = null;
    if (days && days > 0) {
      const d = new Date();
      d.setDate(d.getDate() + days);
      expiresAt = d.toISOString().slice(0, 19).replace('T', ' ');
    }

    const { query } = require('../db');
    const result = await query(
      'UPDATE projects SET expires_at = ? WHERE id = ? AND user_id = ? AND status = "active"',
      [expiresAt, projectId, req.session.user.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: t(lang, 'projects.notFound') });
    res.json({ ok: true, expiresAt });
  } catch (err) {
    res.status(500).json({ error: t(lang, 'projects.updateFailed') });
  }
});

// 修改可见性
router.put('/:id/visibility', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const projectId = parseInt(req.params.id, 10);
    const { visibility } = req.body;
    if (!['private', 'team', 'public'].includes(visibility)) {
      return res.status(400).json({ error: t(lang, 'projects.badVisibility') });
    }
    const { query } = require('../db');
    const result = await query(
      'UPDATE projects SET visibility = ? WHERE id = ? AND user_id = ? AND status = "active"',
      [visibility, projectId, req.session.user.id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: t(lang, 'projects.notFound') });
    res.json({ ok: true, visibility });
  } catch (err) {
    res.status(500).json({ error: t(lang, 'projects.updateFailed') });
  }
});

// 删除单个
router.delete('/:id', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const projectId = parseInt(req.params.id, 10);
    const count = await projectService.deleteProjects(req.session.user.id, [projectId]);
    if (count === 0) return res.status(404).json({ error: t(lang, 'projects.notFoundOrForbidden') });
    res.json({ deleted: count });
  } catch (err) {
    res.status(500).json({ error: t(lang, 'projects.deleteFailed') });
  }
});

// 批量删除
router.delete('/', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: t(lang, 'projects.missingIds') });
    }
    const count = await projectService.deleteProjects(req.session.user.id, ids.map(Number));
    res.json({ deleted: count });
  } catch (err) {
    res.status(500).json({ error: t(lang, 'projects.batchDeleteFailed') });
  }
});

module.exports = router;
