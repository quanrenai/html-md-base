const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const projectService = require('../services/projectService');
const storageService = require('../services/storageService');
const accessService = require('../services/accessService');
const { getMimeType } = require('../utils/mime');
const { renderMarkdownPage } = require('../utils/markdown');
const { query } = require('../db');
const { normalizeDir, pathKind, listEntries, renderDirectoryIndex, encodeRelPath } = require('../utils/directoryIndex');


function isMarkdown(filePath) {
  return /\.md$/i.test(filePath);
}

/**
 * 渲染并发送 Markdown 页面
 * 默认仍完全禁用脚本（上传内容中的原始 HTML 已被服务端消毒，CSP 为纵深防御）；
 * 仅当文档含 mermaid 代码块时，允许本站脚本（自托管 mermaid.js）以渲染流程图。
 */
function sendMarkdown(res, absPath, title) {
  const content = fs.readFileSync(absPath, 'utf-8');
  const { html, hasMermaid } = renderMarkdownPage(content, title);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', hasMermaid
    ? "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data: https:; base-uri 'none'; frame-ancestors 'none'"
    : "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data: https:; base-uri 'none'; frame-ancestors 'none'");
  res.send(html);
}

/**
 * 可见性鉴权（public 允许匿名访问）
 */
function authorize(req, res, project, { redirectOnAuthFail }) {
  const isLoggedIn = !!(req.session && req.session.user);
  const isOwner = isLoggedIn && req.session.user.id === project.user_id;

  if (project.visibility === 'public') return true;

  if (!isLoggedIn) {
    if (redirectOnAuthFail) { res.redirect('/auth/login'); return false; }
    res.status(401).send('Unauthorized'); return false;
  }

  if (project.visibility === 'private' && !isOwner) {
    res.status(403).send('该项目为私有，仅所有者可访问'); return false;
  }

  return true;
}

// ===== 分享入口：/s/:shortId =====
// 有入口文件 → 302 重定向到 /s/:shortId/<入口>，使文档内的相对链接有正确的 URL 基准
//   （否则入口被服务在裸 URL 上，相对链接会丢掉 shortId 而断链）
// 无入口文件 → 渲染根目录索引（替代过去的 404「没有可预览的入口文件」）
router.get('/s/:shortId', async (req, res) => {
  try {
    const { shortId } = req.params;
    const project = await projectService.getProjectMetaByShortId(shortId);

    if (!project) return res.status(404).send('项目不存在或已删除');
    if (!authorize(req, res, project, { redirectOnAuthFail: true })) return;

    if (project.expires_at && new Date(project.expires_at) < new Date()) {
      return res.status(410).send('该链接已过期');
    }
    if (project.review_status === 'blocked') {
      return res.status(403).send('该项目未通过安全审查，已被禁止访问');
    }

    const userId = req.session.user ? req.session.user.id : null;
    const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket.remoteAddress;
    accessService.recordAccess(project.id, userId, ip, req.headers['user-agent']);

    if (project.entry_file) {
      const target = `/s/${encodeURIComponent(shortId)}/${encodeRelPath(project.entry_file)}`;
      return res.redirect(302, target);
    }

    // 无入口：渲染根目录索引
    const files = await query(
      'SELECT rel_path, size FROM files WHERE project_id = ? ORDER BY rel_path',
      [project.id]
    );
    if (!files.length) return res.status(404).send('该项目没有可预览的内容');

    // 根目录只裹了一个子目录、且无散落文件时（典型：上传文件夹时文件夹名成了
    // 唯一顶层段），直接下钻进该子目录，省掉「根 → 点目录名」的多余一跳。
    // 路径结构仍保留，文档内部的相对引用不受影响。
    const rootEntries = listEntries(files, '');
    if (rootEntries.files.length === 0 && rootEntries.dirs.length === 1) {
      return res.redirect(302, `/s/${encodeURIComponent(shortId)}/${encodeRelPath(rootEntries.dirs[0])}`);
    }

    const html = renderDirectoryIndex({
      shortId, projectName: project.name, dirPath: '',
      entries: listEntries(files, ''),
    });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'");
    res.send(html);
  } catch (err) {
    console.error('Serve entry failed:', err);
    res.status(500).send('服务错误');
  }
});

// ===== 项目内文件 / 子目录：/s/:shortId/<relPath> =====
// 归一化路径（去尾斜杠）后判定：文件 → 服务（md 渲染 / 原样）；目录 → 渲染索引；都不是 → 404
router.get('/s/:shortId/*', async (req, res) => {
  try {
    const { shortId } = req.params;
    const relPath = normalizeDir(req.params[0]);

    const result = await projectService.getByShortId(shortId);
    if (!result) return res.status(404).send('Not Found');

    const { project, files } = result;
    if (!authorize(req, res, project, { redirectOnAuthFail: false })) return;

    if (project.expires_at && new Date(project.expires_at) < new Date()) {
      return res.status(410).send('Gone');
    }
    if (project.review_status === 'blocked') {
      return res.status(403).send('Forbidden');
    }

    const kind = pathKind(files.map(f => f.rel_path), relPath);

    if (kind === 'dir') {
      const html = renderDirectoryIndex({
        shortId, projectName: project.name, dirPath: relPath,
        entries: listEntries(files, relPath),
      });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'");
      return res.send(html);
    }

    if (kind !== 'file') {
      return res.status(404).send('Not Found');
    }

    const storageDir = project.version_storage_id || shortId;
    const filePath = storageService.getFilePath(storageDir, relPath);
    if (!filePath) return res.status(403).send('Forbidden');
    if (!fs.existsSync(filePath)) return res.status(404).send('Not Found');

    // 直接访问 .md 子文件时渲染为网页
    if (isMarkdown(filePath)) {
      return sendMarkdown(res, filePath, path.basename(relPath));
    }

    const mimeType = getMimeType(relPath);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(filePath);
  } catch (err) {
    console.error('Serve file failed:', err);
    res.status(500).send('服务错误');
  }
});

module.exports = router;
