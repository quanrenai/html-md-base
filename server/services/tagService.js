const { query } = require('../db');
const { i18nError } = require('../i18n');

/**
 * 设置项目标签（全量替换）
 * @param {number} userId
 * @param {number} projectId
 * @param {string[]} tagNames
 */
async function setProjectTags(userId, projectId, tagNames) {
  // 验证归属
  const projects = await query(
    'SELECT id FROM projects WHERE id = ? AND user_id = ? AND status = "active"',
    [projectId, userId]
  );
  if (!projects.length) throw i18nError('projects.notFoundOrForbidden');

  // 清除旧标签
  await query('DELETE FROM project_tags WHERE project_id = ?', [projectId]);

  if (!tagNames || !tagNames.length) return;

  for (const name of tagNames) {
    const trimmed = name.trim().slice(0, 64);
    if (!trimmed) continue;

    // 确保标签存在
    await query('INSERT IGNORE INTO tags (name) VALUES (?)', [trimmed]);
    const tags = await query('SELECT id FROM tags WHERE name = ?', [trimmed]);
    if (tags.length) {
      await query(
        'INSERT IGNORE INTO project_tags (project_id, tag_id) VALUES (?, ?)',
        [projectId, tags[0].id]
      );
    }
  }
}

/**
 * 获取项目标签
 * @param {number} projectId
 * @returns {Promise<string[]>}
 */
async function getProjectTags(projectId) {
  const rows = await query(
    `SELECT t.name FROM tags t
     JOIN project_tags pt ON pt.tag_id = t.id
     WHERE pt.project_id = ?`,
    [projectId]
  );
  return rows.map(r => r.name);
}

/**
 * 搜索项目（按名称 + 标签）
 * @param {number} userId
 * @param {string} keyword
 * @param {string} tag
 * @returns {Promise<Array>}
 */
async function searchProjects(userId, keyword = '', tag = '') {
  let sql = `
    SELECT DISTINCT p.id, p.short_id, p.name, p.entry_file, p.total_size,
           p.file_count, p.access_count, p.current_version, p.review_status,
           p.visibility, p.expires_at, p.created_at,
           (SELECT rel_path FROM files WHERE project_id = p.id ORDER BY id ASC LIMIT 1) AS first_file
    FROM projects p
  `;
  const conditions = ['p.status = "active"'];
  const params = [];

  // 可见性：自己的全部可见 + team 的对所有人可见
  conditions.push('(p.user_id = ? OR p.visibility = "team")');
  params.push(userId);

  if (tag) {
    sql += ' JOIN project_tags pt ON pt.project_id = p.id JOIN tags t ON t.id = pt.tag_id';
    conditions.push('t.name = ?');
    params.push(tag);
  }

  if (keyword) {
    conditions.push('p.name LIKE ?');
    params.push(`%${keyword}%`);
  }

  sql += ' WHERE ' + conditions.join(' AND ') + ' ORDER BY p.created_at DESC LIMIT 100';

  const projects = await query(sql, params);

  // 附加标签
  for (const project of projects) {
    project.tags = await getProjectTags(project.id);
  }

  return projects;
}

/**
 * 获取所有标签（供前端筛选）
 * @returns {Promise<Array<{name: string, count: number}>>}
 */
async function getAllTags() {
  return query(`
    SELECT t.name, COUNT(pt.project_id) as count
    FROM tags t LEFT JOIN project_tags pt ON pt.tag_id = t.id
    GROUP BY t.id, t.name
    HAVING count > 0
    ORDER BY count DESC
  `);
}

module.exports = { setProjectTags, getProjectTags, searchProjects, getAllTags };
