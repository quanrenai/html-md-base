const { query } = require('../db');

/**
 * 记录访问日志（fire-and-forget，不阻塞响应）
 * @param {number} projectId
 * @param {number|null} userId
 * @param {string} ip
 * @param {string} userAgent
 */
function recordAccess(projectId, userId, ip, userAgent) {
  query(
    'INSERT INTO access_logs (project_id, user_id, ip, user_agent) VALUES (?, ?, ?, ?)',
    [projectId, userId, ip, userAgent ? userAgent.slice(0, 512) : null]
  ).catch(err => console.error('Access log failed:', err.message));

  query(
    'UPDATE projects SET access_count = access_count + 1 WHERE id = ?',
    [projectId]
  ).catch(() => {});
}

/**
 * 获取项目访问统计
 * @param {number} projectId
 * @returns {Promise<{total: number, today: number, recent: Array}>}
 */
async function getAccessStats(projectId) {
  const [totalRow] = await query(
    'SELECT COUNT(*) as total FROM access_logs WHERE project_id = ?',
    [projectId]
  );
  const [todayRow] = await query(
    'SELECT COUNT(*) as today FROM access_logs WHERE project_id = ? AND DATE(accessed_at) = CURDATE()',
    [projectId]
  );
  const recent = await query(
    `SELECT al.accessed_at, u.username
     FROM access_logs al LEFT JOIN users u ON u.id = al.user_id
     WHERE al.project_id = ?
     ORDER BY al.accessed_at DESC LIMIT 10`,
    [projectId]
  );

  return { total: totalRow.total, today: todayRow.today, recent };
}

module.exports = { recordAccess, getAccessStats };
