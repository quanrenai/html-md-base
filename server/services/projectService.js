const { query, getConnection } = require('../db');
const { generateShortId } = require('../utils/shortId');
const storageService = require('./storageService');
const { detectEntryFile } = require('../utils/entryFile');

async function createProject(userId, name, files, expiresInDays = null, visibility = 'team', dirId = null) {
  const shortId = generateShortId();

  const entryFile = detectEntryFile(files);

  const totalSize = files.reduce((sum, f) => sum + f.size, 0);
  const fileCount = files.length;

  let expiresAt = null;
  if (expiresInDays && expiresInDays > 0) {
    const d = new Date();
    d.setDate(d.getDate() + expiresInDays);
    expiresAt = d.toISOString().slice(0, 19).replace('T', ' ');
  }

  // 先落盘、后提交数据库：文件持久化失败时直接抛错，库里不会留下悬空记录
  await storageService.persistFiles(shortId, files);

  const conn = await getConnection();
  try {
    await conn.beginTransaction();

    const [result] = await conn.execute(
      `INSERT INTO projects (short_id, user_id, dir_id, name, entry_file, total_size, file_count, expires_at, visibility)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [shortId, userId, dirId, name, entryFile, totalSize, fileCount, expiresAt, visibility]
    );
    const projectId = result.insertId;

    for (const file of files) {
      await conn.execute(
        'INSERT INTO files (project_id, rel_path, mime_type, size) VALUES (?, ?, ?, ?)',
        [projectId, file.relPath, file.mimeType, file.size]
      );
    }

    await conn.commit();

    return { projectId, shortId, entryFile, expiresAt };
  } catch (err) {
    await conn.rollback();
    // 数据库提交失败时清理已落盘的文件，避免磁盘残留
    await storageService.removeProjectFiles(shortId).catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

async function listProjects(userId, dirId = null) {
  const dirClause = dirId === null ? 'dir_id IS NULL' : 'dir_id = ?';
  const params = dirId === null ? [userId] : [userId, dirId];
  return query(
    `SELECT id, short_id, name, entry_file, total_size, file_count, access_count,
            current_version, review_status, visibility, expires_at, dir_id, created_at,
            (SELECT rel_path FROM files WHERE project_id = projects.id ORDER BY id ASC LIMIT 1) AS first_file
     FROM projects
     WHERE user_id = ? AND status = 'active' AND ${dirClause}
     ORDER BY created_at DESC`,
    params
  );
}

async function getProjectById(userId, projectId) {
  const rows = await query(
    `SELECT id, short_id, name, entry_file, total_size, file_count, access_count,
            current_version, review_status, visibility, expires_at, dir_id, created_at
     FROM projects WHERE id = ? AND user_id = ? AND status = 'active'`,
    [projectId, userId]
  );
  return rows[0] || null;
}

async function deleteProjects(userId, projectIds) {
  if (!projectIds.length) return 0;

  const placeholders = projectIds.map(() => '?').join(',');
  const projects = await query(
    `SELECT id, short_id FROM projects WHERE id IN (${placeholders}) AND user_id = ? AND status = 'active'`,
    [...projectIds, userId]
  );

  if (!projects.length) return 0;

  const validIds = projects.map(p => p.id);
  const validPlaceholders = validIds.map(() => '?').join(',');

  // 获取所有版本的 storage_id 用于物理删除
  const versions = await query(
    `SELECT storage_id FROM project_versions WHERE project_id IN (${validPlaceholders})`,
    validIds
  );

  await query(`UPDATE projects SET status = 'deleted' WHERE id IN (${validPlaceholders})`, validIds);

  // 删除当前版本文件（short_id 目录）
  for (const project of projects) {
    await storageService.removeProjectFiles(project.short_id);
  }
  // 删除历史版本文件
  for (const v of versions) {
    await storageService.removeProjectFiles(v.storage_id);
  }

  // 磁盘已清，DB 侧也要清掉挂载在该项目上的子表行，避免软删后留下孤儿数据
  // （files/version 内容/tags；access_logs 作为访问历史保留，墓碑 projects 行也保留）
  await query(`DELETE FROM files WHERE project_id IN (${validPlaceholders})`, validIds);
  await query(`DELETE FROM project_versions WHERE project_id IN (${validPlaceholders})`, validIds);
  await query(`DELETE FROM project_tags WHERE project_id IN (${validPlaceholders})`, validIds);

  return projects.length;
}

// 仅取项目元信息（含当前版本 storage_id），不加载 files 列表。
// 用于分享入口的重定向路径等不需要文件清单的场景，避免无谓加载全部文件。
async function getProjectMetaByShortId(shortId) {
  const projects = await query(
    `SELECT p.id, p.short_id, p.user_id, p.name, p.entry_file, p.file_count,
            p.access_count, p.current_version, p.review_status, p.visibility, p.expires_at, p.created_at,
            pv.storage_id as version_storage_id
     FROM projects p
     LEFT JOIN project_versions pv ON pv.project_id = p.id AND pv.version = p.current_version
     WHERE p.short_id = ? AND p.status = 'active'`,
    [shortId]
  );
  return projects[0] || null;
}

async function getByShortId(shortId) {
  // 获取项目 + 当前版本的 storage_id
  const projects = await query(
    `SELECT p.id, p.short_id, p.user_id, p.name, p.entry_file, p.total_size, p.file_count,
            p.access_count, p.current_version, p.review_status, p.visibility, p.expires_at, p.created_at,
            pv.storage_id as version_storage_id
     FROM projects p
     LEFT JOIN project_versions pv ON pv.project_id = p.id AND pv.version = p.current_version
     WHERE p.short_id = ? AND p.status = 'active'`,
    [shortId]
  );
  if (!projects.length) return null;

  const project = projects[0];
  const files = await query(
    'SELECT rel_path, mime_type, size FROM files WHERE project_id = ?',
    [project.id]
  );

  return { project, files };
}

module.exports = { createProject, listProjects, getProjectById, deleteProjects, getByShortId, getProjectMetaByShortId };
