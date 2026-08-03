const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const projectService = require('../services/projectService');
const storageService = require('../services/storageService');
const accessService = require('../services/accessService');
const { getMimeType } = require('../utils/mime');
const { renderMarkdownPage } = require('../utils/markdown');


function isMarkdown(filePath) {
  return /\.md$/i.test(filePath);
}

/**
 * 渲染并发送 Markdown 页面（脚本被 CSP 完全禁用）
 */
function sendMarkdown(res, absPath, title) {
  const content = fs.readFileSync(absPath, 'utf-8');
  const html = renderMarkdownPage(content, title);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Markdown 渲染页禁用一切脚本，仅允许内联样式与图片
  res.setHeader('Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data: https:; base-uri 'none'; frame-ancestors 'none'");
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

router.get('/s/:shortId', async (req, res) => {
  try {
    const { shortId } = req.params;
    const result = await projectService.getByShortId(shortId);

    if (!result) return res.status(404).send('项目不存在或已删除');

    const { project } = result;
    if (!authorize(req, res, project, { redirectOnAuthFail: true })) return;

    if (project.expires_at && new Date(project.expires_at) < new Date()) {
      return res.status(410).send('该链接已过期');
    }
    if (project.review_status === 'blocked') {
      return res.status(403).send('该项目未通过安全审查，已被禁止访问');
    }
    if (!project.entry_file) {
      return res.status(404).send('该项目没有可预览的入口文件');
    }

    const storageDir = project.version_storage_id || shortId;
    const filePath = storageService.getFilePath(storageDir, project.entry_file);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).send('入口文件不存在');
    }

    const userId = req.session.user ? req.session.user.id : null;
    const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket.remoteAddress;
    accessService.recordAccess(project.id, userId, ip, req.headers['user-agent']);

    if (isMarkdown(filePath)) {
      return sendMarkdown(res, filePath, project.name);
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.sendFile(filePath);
  } catch (err) {
    console.error('Serve failed:', err);
    res.status(500).send('服务错误');
  }
});

router.get('/s/:shortId/*', async (req, res) => {
  try {
    const { shortId } = req.params;
    const relPath = req.params[0];

    const result = await projectService.getByShortId(shortId);
    if (!result) return res.status(404).send('Not Found');

    const { project } = result;
    if (!authorize(req, res, project, { redirectOnAuthFail: false })) return;

    if (project.expires_at && new Date(project.expires_at) < new Date()) {
      return res.status(410).send('Gone');
    }
    if (project.review_status === 'blocked') {
      return res.status(403).send('Forbidden');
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
    res.status(500).send('服务错误');
  }
});

module.exports = router;
