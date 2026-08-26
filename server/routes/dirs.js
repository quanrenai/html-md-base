const express = require('express');
const router = express.Router();
const authGuard = require('../middleware/authGuard');
const dirService = require('../services/dirService');
const { getLang, t, translateError } = require('../i18n');

function parseNullableId(value) {
  if (value === undefined || value === '' || value === 'null') return null;
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? null : n;
}

// 列出子目录：GET /api/dirs?parentId=
router.get('/', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const parentId = parseNullableId(req.query.parentId);
    const dirs = await dirService.listChildren(req.session.user.id, parentId);
    res.json({ dirs });
  } catch (err) {
    res.status(500).json({ error: t(lang, 'dirs.listFailed') });
  }
});

// 面包屑路径：GET /api/dirs/path?id=
router.get('/path', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const dirId = parseNullableId(req.query.id);
    const path = await dirService.getPath(req.session.user.id, dirId);
    res.json({ path });
  } catch (err) {
    res.status(500).json({ error: t(lang, 'dirs.pathFailed') });
  }
});

// 创建目录：POST /api/dirs
router.post('/', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const parentId = parseNullableId(req.body.parentId);
    const dir = await dirService.createDirectory(req.session.user.id, req.body.name, parentId);
    res.status(201).json({ dir });
  } catch (err) {
    res.status(400).json({ error: translateError(lang, err) });
  }
});

// 递归删除目录：DELETE /api/dirs/:id
router.delete('/:id', authGuard, async (req, res) => {
  const lang = getLang(req);
  try {
    const result = await dirService.deleteDirectory(req.session.user.id, parseInt(req.params.id, 10));
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: translateError(lang, err) });
  }
});

module.exports = router;
