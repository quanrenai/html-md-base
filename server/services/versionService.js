const { query, getConnection } = require('../db');
const { generateShortId } = require('../utils/shortId');
const storageService = require('./storageService');
const reviewService = require('./reviewService');
const config = require('../config');
const { detectEntryFile } = require('../utils/entryFile');
const { i18nError } = require('../i18n');

/**
 * 覆盖上传（新版本）
 * 保留旧版本文件，新版本使用新的 storage_id 目录
 * @param {number} userId
 * @param {number} projectId
 * @param {Array<{tempPath, relPath, mimeType, size}>} files
 * @returns {Promise<{version: number, storageId: string}>}
 */
async function uploadNewVersion(userId, projectId, files) {
  // 验证项目归属
  const projects = await query(
    'SELECT id, user_id, current_version, short_id FROM projects WHERE id = ? AND status = "active"',
    [projectId]
  );
  if (!projects.length) throw i18nError('projects.notFound');
  if (projects[0].user_id !== userId) throw i18nError('projects.forbidden');

  const project = projects[0];
  const newVersion = project.current_version + 1;
  const storageId = generateShortId();

  // 确定入口文件（支持 html / md）
  const entryFile = detectEntryFile(files);

  const totalSize = files.reduce((sum, f) => sum + f.size, 0);
  const fileCount = files.length;

  // 先落盘、后提交数据库：文件持久化失败时直接抛错，库里不会留下悬空记录
  await storageService.persistFiles(storageId, files);

  const conn = await getConnection();
  try {
    await conn.beginTransaction();

    // 保存旧版本快照到 project_versions（如果还没有保存过）
    const existingVersions = await conn.execute(
      'SELECT id FROM project_versions WHERE project_id = ? AND version = ?',
      [projectId, project.current_version]
    );
    if (existingVersions[0].length === 0) {
      await conn.execute(
        `INSERT INTO project_versions (project_id, version, storage_id, entry_file, total_size, file_count)
         SELECT id, current_version, short_id, entry_file, total_size, file_count
         FROM projects WHERE id = ?`,
        [projectId]
      );
    }

    // 插入新版本记录
    await conn.execute(
      `INSERT INTO project_versions (project_id, version, storage_id, entry_file, total_size, file_count)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [projectId, newVersion, storageId, entryFile, totalSize, fileCount]
    );

    // 更新项目主表（指向新版本）
    await conn.execute(
      `UPDATE projects SET current_version = ?, entry_file = ?, total_size = ?, file_count = ?,
       review_status = 'pending', updated_at = NOW() WHERE id = ?`,
      [newVersion, entryFile, totalSize, fileCount, projectId]
    );

    // 替换 files 表记录
    await conn.execute('DELETE FROM files WHERE project_id = ?', [projectId]);
    for (const file of files) {
      await conn.execute(
        'INSERT INTO files (project_id, rel_path, mime_type, size) VALUES (?, ?, ?, ?)',
        [projectId, file.relPath, file.mimeType, file.size]
      );
    }

    await conn.commit();

    // 异步审查新版本
    if (config.review.mode !== 'relaxed') {
      reviewService.reviewProject(projectId, storageId).catch(err => {
        console.error('Version review failed:', err.message);
      });
    }

    return { version: newVersion, storageId };
  } catch (err) {
    await conn.rollback();
    // 数据库提交失败时清理已落盘的新版本文件（旧版本目录不受影响）
    await storageService.removeProjectFiles(storageId).catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * 获取版本历史
 * @param {number} userId
 * @param {number} projectId
 * @returns {Promise<Array>}
 */
async function getVersionHistory(userId, projectId) {
  const projects = await query(
    'SELECT id, user_id, current_version FROM projects WHERE id = ? AND status = "active"',
    [projectId]
  );
  if (!projects.length) throw i18nError('projects.notFound');
  if (projects[0].user_id !== userId) throw i18nError('projects.forbidden');

  const versions = await query(
    `SELECT version, storage_id, entry_file, total_size, file_count, created_at
     FROM project_versions WHERE project_id = ? ORDER BY version DESC`,
    [projectId]
  );

  return { currentVersion: projects[0].current_version, versions };
}

module.exports = { uploadNewVersion, getVersionHistory };
