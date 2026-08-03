const fs = require('fs/promises');
const path = require('path');
const { query } = require('../db');
const config = require('../config');
const { getExtension } = require('../utils/mime');

const TEXT_EXTENSIONS = new Set([
  '.html', '.htm', '.css', '.js', '.mjs', '.json', '.svg', '.xml', '.txt', '.md', '.csv',
]);

const RULES = [
  {
    id: 'EXT_BLOCKED',
    description: '禁止的文件扩展名',
    severity: 'blocked',
    test(content, relPath) {
      const ext = getExtension(relPath);
      if (config.blockedExtensions.has(ext)) {
        return { hit: true, detail: `文件 ${relPath} 使用了禁止的扩展名 ${ext}` };
      }
      return { hit: false };
    },
  },
  {
    id: 'EXTERNAL_SCRIPT',
    description: '引用外部域名的 script 标签',
    severity: 'warning',
    test(content, relPath) {
      const ext = getExtension(relPath);
      if (ext !== '.html' && ext !== '.htm') return { hit: false };
      const matches = content.match(/<script[^>]+src\s*=\s*["']https?:\/\/[^"']+["']/gi);
      if (matches && matches.length > 0) {
        return { hit: true, detail: `${relPath} 引用了外部脚本: ${matches[0].slice(0, 120)}` };
      }
      return { hit: false };
    },
  },
  {
    id: 'EVAL_USAGE',
    description: '使用 eval / new Function 动态执行',
    severity: 'warning',
    test(content, relPath) {
      const ext = getExtension(relPath);
      if (!['.html', '.htm', '.js', '.mjs'].includes(ext)) return { hit: false };
      const matches = content.match(/\beval\s*\(|new\s+Function\s*\(/g);
      if (matches && matches.length > 0) {
        return { hit: true, detail: `${relPath} 包含 ${matches.length} 处 eval/Function 调用` };
      }
      return { hit: false };
    },
  },
  {
    id: 'COOKIE_STEAL',
    description: '疑似窃取 Cookie 并外发',
    severity: 'blocked',
    test(content, relPath) {
      const ext = getExtension(relPath);
      if (!['.html', '.htm', '.js', '.mjs'].includes(ext)) return { hit: false };
      const hasCookie = /document\.cookie/.test(content);
      const hasExfil = /fetch\s*\(|XMLHttpRequest|navigator\.sendBeacon|new\s+Image\s*\(\s*\)\s*\.src/.test(content);
      if (hasCookie && hasExfil) {
        return { hit: true, detail: `${relPath} 读取 document.cookie 并存在外发请求` };
      }
      return { hit: false };
    },
  },
  {
    id: 'PHISHING_FORM',
    description: '疑似钓鱼表单（外部 action + 密码字段）',
    severity: 'blocked',
    test(content, relPath) {
      const ext = getExtension(relPath);
      if (ext !== '.html' && ext !== '.htm') return { hit: false };
      const hasExternalForm = /<form[^>]+action\s*=\s*["']https?:\/\/[^"']+["']/i.test(content);
      const hasPassword = /type\s*=\s*["']password["']/i.test(content);
      if (hasExternalForm && hasPassword) {
        return { hit: true, detail: `${relPath} 包含指向外部的密码提交表单` };
      }
      return { hit: false };
    },
  },
  {
    id: 'HIDDEN_IFRAME',
    description: '隐藏 iframe（可能用于钓鱼/挖矿）',
    severity: 'blocked',
    test(content, relPath) {
      const ext = getExtension(relPath);
      if (ext !== '.html' && ext !== '.htm') return { hit: false };
      const iframePattern = /<iframe[^>]*(?:display\s*:\s*none|width\s*[:=]\s*["']?0|height\s*[:=]\s*["']?0|visibility\s*:\s*hidden|opacity\s*:\s*0)[^>]*>/gi;
      const matches = content.match(iframePattern);
      if (matches && matches.length > 0) {
        return { hit: true, detail: `${relPath} 包含 ${matches.length} 个隐藏 iframe` };
      }
      return { hit: false };
    },
  },
  {
    id: 'KEYLOGGER',
    description: '疑似键盘记录器',
    severity: 'blocked',
    test(content, relPath) {
      const ext = getExtension(relPath);
      if (!['.html', '.htm', '.js', '.mjs'].includes(ext)) return { hit: false };
      const hasKeyCapture = /addEventListener\s*\(\s*["']key(?:down|up|press)["']/.test(content);
      const hasExfil = /fetch\s*\(|XMLHttpRequest|navigator\.sendBeacon/.test(content);
      if (hasKeyCapture && hasExfil) {
        return { hit: true, detail: `${relPath} 监听键盘事件并存在外发请求` };
      }
      return { hit: false };
    },
  },
  {
    id: 'CRYPTO_MINER',
    description: '疑似加密货币挖矿脚本',
    severity: 'blocked',
    test(content, relPath) {
      const patterns = /coinhive|cryptonight|coinimp|webminepool|stratum\+tcp|minerd|cpuminer/i;
      if (patterns.test(content)) {
        return { hit: true, detail: `${relPath} 包含挖矿相关特征字符串` };
      }
      return { hit: false };
    },
  },
];

/**
 * 对项目所有文件执行规则审查
 * @param {number} projectId
 * @param {string} shortId
 * @returns {Promise<{passed: boolean, logs: Array}>}
 */
async function reviewProject(projectId, shortId) {
  const projectDir = path.join(config.storage.dir, shortId);
  const logs = [];
  let blocked = false;

  const files = await query('SELECT rel_path FROM files WHERE project_id = ?', [projectId]);

  for (const file of files) {
    const ext = getExtension(file.rel_path);
    const absPath = path.join(projectDir, file.rel_path);

    // 扩展名规则（不需要读内容）
    const extRule = RULES.find(r => r.id === 'EXT_BLOCKED');
    const extResult = extRule.test('', file.rel_path);
    if (extResult.hit) {
      logs.push({ rule_id: extRule.id, severity: extRule.severity, detail: extResult.detail });
      if (extRule.severity === 'blocked') blocked = true;
      continue;
    }

    // 非文本文件跳过内容检测
    if (!TEXT_EXTENSIONS.has(ext)) continue;

    let content;
    try {
      content = await fs.readFile(absPath, 'utf-8');
    } catch {
      continue;
    }

    // 截断过长文件（只检测前 500KB）
    if (content.length > 512000) {
      content = content.slice(0, 512000);
    }

    for (const rule of RULES) {
      if (rule.id === 'EXT_BLOCKED') continue;
      const result = rule.test(content, file.rel_path);
      if (result.hit) {
        logs.push({ rule_id: rule.id, severity: rule.severity, detail: result.detail });
        if (rule.severity === 'blocked') blocked = true;
      }
    }
  }

  // 写入审查日志
  for (const log of logs) {
    await query(
      'INSERT INTO review_logs (project_id, source, rule_id, severity, detail) VALUES (?, ?, ?, ?, ?)',
      [projectId, 'rule', log.rule_id, log.severity, log.detail]
    );
  }

  // 更新项目审查状态
  const reviewStatus = blocked ? 'blocked' : 'passed';
  await query('UPDATE projects SET review_status = ? WHERE id = ?', [reviewStatus, projectId]);

  return { passed: !blocked, logs };
}

module.exports = { reviewProject, RULES };
