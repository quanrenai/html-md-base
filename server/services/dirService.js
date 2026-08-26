const { query } = require('../db');
const { i18nError } = require('../i18n');

/**
 * 创建目录
 * @param {number} userId
 * @param {string} name
 * @param {number|null} parentId
 */
async function createDirectory(userId, name, parentId = null) {
  const trimmed = (name || '').trim();
  if (!trimmed) throw i18nError('dir.nameEmpty');
  if (trimmed.length > 64) throw i18nError('dir.nameTooLong');
  if (/[/\\]/.test(trimmed)) throw i18nError('dir.nameInvalidChars');

  if (parentId !== null) {
    const parents = await query('SELECT id FROM directories WHERE id = ? AND user_id = ?', [parentId, userId]);
    if (!parents.length) throw i18nError('dir.parentNotFound');
  }

  // 同级重名检查
  const dupSql = 'SELECT id FROM directories WHERE user_id = ? AND name = ? AND ' +
    (parentId === null ? 'parent_id IS NULL' : 'parent_id = ?');
  const dupParams = parentId === null ? [userId, trimmed] : [userId, trimmed, parentId];
  const dup = await query(dupSql, dupParams);
  if (dup.length) throw i18nError('dir.duplicate');

  const result = await query(
    'INSERT INTO directories (user_id, parent_id, name) VALUES (?, ?, ?)',
    [userId, parentId, trimmed]
  );
  return { id: result.insertId, name: trimmed, parentId };
}

/**
 * 列出某目录下的子目录
 */
async function listChildren(userId, parentId = null) {
  const sql = 'SELECT id, name, parent_id, created_at FROM directories WHERE user_id = ? AND ' +
    (parentId === null ? 'parent_id IS NULL' : 'parent_id = ?') + ' ORDER BY created_at ASC';
  const params = parentId === null ? [userId] : [userId, parentId];
  return query(sql, params);
}

/**
 * 获取从根到指定目录的路径（面包屑）
 * @returns {Promise<Array<{id:number,name:string}>>}
 */
async function getPath(userId, dirId = null) {
  const path = [];
  let current = dirId;
  const seen = new Set();
  while (current !== null && current !== undefined) {
    if (seen.has(current)) break; // 防御性防环
    seen.add(current);
    const rows = await query(
      'SELECT id, name, parent_id FROM directories WHERE id = ? AND user_id = ?',
      [current, userId]
    );
    if (!rows.length) break;
    path.unshift({ id: rows[0].id, name: rows[0].name });
    current = rows[0].parent_id;
  }
  return path;
}

/**
 * 递归删除目录（含子目录与其中项目，项目走软删除并清理物理文件）
 */
async function deleteDirectory(userId, dirId) {
  const dirs = await query('SELECT id FROM directories WHERE id = ? AND user_id = ?', [dirId, userId]);
  if (!dirs.length) throw i18nError('dir.notFound');

  // 递归收集所有后代目录 id
  const allDirIds = [dirId];
  let frontier = [dirId];
  while (frontier.length) {
    const ph = frontier.map(() => '?').join(',');
    const children = await query(
      `SELECT id FROM directories WHERE parent_id IN (${ph}) AND user_id = ?`,
      [...frontier, userId]
    );
    const childIds = children.map(c => c.id);
    if (!childIds.length) break;
    allDirIds.push(...childIds);
    frontier = childIds;
  }

  // 清理这些目录下的项目（软删除 + 删除磁盘文件）
  const projectService = require('./projectService');
  const dirPh = allDirIds.map(() => '?').join(',');
  const projects = await query(
    `SELECT id FROM projects WHERE dir_id IN (${dirPh}) AND user_id = ? AND status = 'active'`,
    [...allDirIds, userId]
  );
  let deletedProjects = 0;
  if (projects.length) {
    deletedProjects = await projectService.deleteProjects(userId, projects.map(p => p.id));
  }

  // 删除目录行
  await query(`DELETE FROM directories WHERE id IN (${dirPh}) AND user_id = ?`, [...allDirIds, userId]);

  return { deletedDirs: allDirIds.length, deletedProjects };
}

module.exports = { createDirectory, listChildren, getPath, deleteDirectory };
