const { query } = require('../db');
const storageService = require('./storageService');

/**
 * 清理过期项目（标记删除 + 物理删除文件）
 * 由定时器调用，也可手动触发
 * @returns {Promise<number>} 清理数量
 */
async function cleanupExpired() {
  const expired = await query(
    `SELECT id, short_id FROM projects
     WHERE expires_at IS NOT NULL AND expires_at < NOW() AND status = 'active'`
  );

  if (!expired.length) return 0;

  const ids = expired.map(p => p.id);
  const placeholders = ids.map(() => '?').join(',');
  await query(
    `UPDATE projects SET status = 'deleted' WHERE id IN (${placeholders})`,
    ids
  );

  for (const project of expired) {
    await storageService.removeProjectFiles(project.short_id);
  }

  console.log(`[Expiration] Cleaned up ${expired.length} expired project(s)`);
  return expired.length;
}

/**
 * 启动定时清理（每小时执行一次）
 */
function startExpirationTimer() {
  const INTERVAL = 60 * 60 * 1000;
  setInterval(() => {
    cleanupExpired().catch(err => {
      console.error('[Expiration] Cleanup failed:', err.message);
    });
  }, INTERVAL);
  console.log('[Expiration] Timer started (interval: 1h)');
}

module.exports = { cleanupExpired, startExpirationTimer };
