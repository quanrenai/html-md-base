const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const projectService = require('../services/projectService');
const storageService = require('../services/storageService');
const accessService = require('../services/accessService');
const { getMimeType, getExtension } = require('../utils/mime');
const { renderMarkdownPage, escapeHtml } = require('../utils/markdown');
const { query } = require('../db');
const { normalizeDir, pathKind, listEntries, renderDirectoryIndex, encodeRelPath } = require('../utils/directoryIndex');
const { getLang, t } = require('../i18n');


function isMarkdown(filePath) {
  return /\.md$/i.test(filePath);
}

/**
 * 渲染并发送 Markdown 页面
 * 默认仍完全禁用脚本（上传内容中的原始 HTML 已被服务端消毒，CSP 为纵深防御）；
 * 仅当文档含 mermaid 代码块时，允许本站脚本（自托管 mermaid.js）以渲染流程图。
 */
function sendMarkdown(req, res, filePath, title) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const { html, hasMermaid } = renderMarkdownPage(content, title, downloadUrlOf(req), getLang(req));
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', hasMermaid
    ? "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data: https:; base-uri 'none'; frame-ancestors 'none'"
    : "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data: https:; base-uri 'none'; frame-ancestors 'none'");
  res.send(html);
}

/**
 * 当前页面对应的「下载原始文件」链接：同路径追加 ?download
 */
function downloadUrlOf(req) {
  return req.originalUrl.split('?')[0] + '?download';
}

// 注入到原始 HTML 页面的下载按钮（内联样式即可，无需脚本，不受页面自身 CSP 影响）
const HTML_DOWNLOAD_BUTTON_STYLE =
  "position:fixed;top:14px;right:14px;z-index:99999;display:inline-flex;align-items:center;gap:6px;" +
  "padding:8px 14px;background:#ffffff;color:#333333;font-size:13px;font-weight:600;" +
  "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;" +
  "border:1px solid #d9d9d9;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,0.18);text-decoration:none;";

/**
 * 发送原始 HTML 页面，并在 </body> 前注入右上角下载按钮（磁盘上的文件不被修改）
 */
function sendHtmlWithDownload(res, filePath, downloadUrl, lang) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const button = `<a href="${escapeHtml(downloadUrl)}" download title="${t(lang, 'serve.downloadTitle')}" style="${HTML_DOWNLOAD_BUTTON_STYLE}">${t(lang, 'serve.download')}</a>`;
  const idx = content.lastIndexOf('</body>');
  const injected = idx === -1 ? content + button : content.slice(0, idx) + button + content.slice(idx);
  res.setHeader('Content-Type', getMimeType(filePath));
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(injected);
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
    res.status(401).send(t(getLang(req), 'serve.unauthorized')); return false;
  }

  if (project.visibility === 'private' && !isOwner) {
    res.status(403).send(t(getLang(req), 'serve.privateProject')); return false;
  }

  return true;
}

// ===== 分享入口：/s/:shortId =====
// 有入口文件 → 302 重定向到 /s/:shortId/<入口>，使文档内的相对链接有正确的 URL 基准
//   （否则入口被服务在裸 URL 上，相对链接会丢掉 shortId 而断链）
// 无入口文件 → 渲染根目录索引（替代过去的 404「没有可预览的入口文件」）
router.get('/s/:shortId', async (req, res) => {
  const lang = getLang(req);
  try {
    const { shortId } = req.params;
    const project = await projectService.getProjectMetaByShortId(shortId);

    if (!project) return res.status(404).send(t(lang, 'serve.projectNotFound'));
    if (!authorize(req, res, project, { redirectOnAuthFail: true })) return;

    if (project.expires_at && new Date(project.expires_at) < new Date()) {
      return res.status(410).send(t(lang, 'serve.gone'));
    }
    if (project.review_status === 'blocked') {
      return res.status(403).send(t(lang, 'serve.blockedByReview'));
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
    if (!files.length) return res.status(404).send(t(lang, 'serve.noPreviewContent'));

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
      lang, pageUrl: `/s/${encodeURIComponent(shortId)}`,
    });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'");
    res.send(html);
  } catch (err) {
    console.error('Serve entry failed:', err);
    res.status(500).send(t(getLang(req), 'serve.serverError'));
  }
});

// ===== 项目内文件 / 子目录：/s/:shortId/<relPath> =====
// 归一化路径（去尾斜杠）后判定：文件 → 服务（md 渲染 / 原样）；目录 → 渲染索引；都不是 → 404
router.get('/s/:shortId/*', async (req, res) => {
  const lang = getLang(req);
  try {
    const { shortId } = req.params;
    const relPath = normalizeDir(req.params[0]);

    const result = await projectService.getByShortId(shortId);
    if (!result) return res.status(404).send(t(lang, 'serve.notFound'));

    const { project, files } = result;
    if (!authorize(req, res, project, { redirectOnAuthFail: false })) return;

    if (project.expires_at && new Date(project.expires_at) < new Date()) {
      return res.status(410).send(t(lang, 'serve.gone'));
    }
    if (project.review_status === 'blocked') {
      return res.status(403).send(t(lang, 'serve.forbidden'));
    }

    const kind = pathKind(files.map(f => f.rel_path), relPath);

    if (kind === 'dir') {
      const html = renderDirectoryIndex({
        shortId, projectName: project.name, dirPath: relPath,
        entries: listEntries(files, relPath),
        lang, pageUrl: req.originalUrl.split('?')[0],
      });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'");
      return res.send(html);
    }

    if (kind !== 'file') {
      return res.status(404).send(t(lang, 'serve.notFound'));
    }

    const storageDir = project.version_storage_id || shortId;
    const filePath = storageService.getFilePath(storageDir, relPath);
    if (!filePath) return res.status(403).send(t(lang, 'serve.forbidden'));
    if (!fs.existsSync(filePath)) return res.status(404).send(t(lang, 'serve.notFound'));

    // 下载原始文件：不渲染 md、不注入 HTML 按钮，原样发送并标记为附件
    const isDownload = req.query.download !== undefined;

    if (isMarkdown(filePath) && !isDownload) {
      return sendMarkdown(req, res, filePath, path.basename(relPath));
    }

    if (isDownload) {
      res.attachment(path.basename(relPath));
      return res.sendFile(filePath);
    }

    // 原始 HTML 页面：注入右上角「下载原文件」按钮
    const ext = getExtension(relPath);
    if (ext === '.html' || ext === '.htm') {
      return sendHtmlWithDownload(res, filePath, downloadUrlOf(req), lang);
    }

    const mimeType = getMimeType(relPath);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(filePath);
  } catch (err) {
    console.error('Serve file failed:', err);
    res.status(500).send(t(getLang(req), 'serve.serverError'));
  }
});

module.exports = router;
