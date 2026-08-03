const fs = require('fs/promises');
const path = require('path');
const { query } = require('../db');
const config = require('../config');

async function getSysConfig(key, fallback = '') {
  const rows = await query('SELECT config_value FROM sys_configs WHERE config_key = ?', [key]);
  if (rows.length && rows[0].config_value) return rows[0].config_value;
  return fallback;
}

const SYSTEM_PROMPT = `你是一个内容安全审查员。请检查以下 HTML/文本内容是否存在安全问题或违规内容。

检查维度：
1. 社会工程/钓鱼话术（伪装成登录页、诱导输入敏感信息）
2. 敏感信息泄露（API 密钥、密码、内部 IP、数据库连接串）
3. 违规内容（违法、色情、暴力、政治敏感）
4. 恶意诱导行为（伪装下载按钮、欺骗性弹窗）

请以 JSON 格式回复，不要包含其他内容：
{"safe": true/false, "issues": [{"type": "问题类型", "severity": "info|warning|blocked", "detail": "具体描述"}]}

如果内容安全，返回：{"safe": true, "issues": []}`;

/**
 * 调用 LLM 对项目入口文件进行语义级安全审查
 * @param {number} projectId
 * @param {string} shortId
 * @returns {Promise<{reviewed: boolean, safe: boolean, issues: Array}>}
 */
async function llmReviewProject(projectId, shortId) {
  const apiUrl = await getSysConfig('llm_api_url');
  if (!apiUrl) {
    return { reviewed: false, safe: true, issues: [] };
  }

  const apiKey = await getSysConfig('llm_api_key');
  const model = await getSysConfig('llm_model', 'gpt-4o-mini');

  // 读取入口文件内容
  const projects = await query(
    'SELECT entry_file FROM projects WHERE id = ? AND status = "active"',
    [projectId]
  );
  if (!projects.length || !projects[0].entry_file) {
    return { reviewed: false, safe: true, issues: [] };
  }

  const entryPath = path.join(config.storage.dir, shortId, projects[0].entry_file);
  let content;
  try {
    content = await fs.readFile(entryPath, 'utf-8');
  } catch {
    return { reviewed: false, safe: true, issues: [] };
  }

  // 截断至 8000 字符（控制 token 消耗）
  if (content.length > 8000) {
    content = content.slice(0, 8000) + '\n... [内容已截断]';
  }

  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `项目名称: ${shortId}\n\n内容:\n${content}` },
        ],
        temperature: 0.1,
        max_tokens: 500,
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      console.error(`LLM API error: HTTP ${response.status}`);
      return { reviewed: false, safe: true, issues: [] };
    }

    const data = await response.json();
    const reply = data.choices?.[0]?.message?.content || '';

    // 解析 JSON 响应（兼容 markdown code block 包裹）
    const jsonStr = reply.replace(/^```(?:json)?\s*/m, '').replace(/\s*```$/m, '').trim();
    const result = JSON.parse(jsonStr);

    const issues = (result.issues || []).map(issue => ({
      type: issue.type || 'unknown',
      severity: ['info', 'warning', 'blocked'].includes(issue.severity) ? issue.severity : 'warning',
      detail: issue.detail || '',
    }));

    // 写入审查日志
    for (const issue of issues) {
      await query(
        'INSERT INTO review_logs (project_id, source, rule_id, severity, detail) VALUES (?, ?, ?, ?, ?)',
        [projectId, 'llm', issue.type, issue.severity, issue.detail]
      );
    }

    // 如果 LLM 发现 blocked 级别问题，更新项目状态
    const hasBlocked = issues.some(i => i.severity === 'blocked');
    if (hasBlocked) {
      await query('UPDATE projects SET review_status = ? WHERE id = ?', ['blocked', projectId]);
    } else {
      // 仅在规则审查已通过时标记为 passed
      await query(
        `UPDATE projects SET review_status = 'passed' WHERE id = ? AND review_status != 'blocked'`,
        [projectId]
      );
    }

    return { reviewed: true, safe: result.safe !== false, issues };
  } catch (err) {
    console.error('LLM review failed:', err.message);
    return { reviewed: false, safe: true, issues: [] };
  }
}

module.exports = { llmReviewProject };
