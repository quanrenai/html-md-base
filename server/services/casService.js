const { query } = require('../db');

/**
 * 从 sys_configs 表读取配置，查不到则回退到默认值
 */
async function getSysConfig(key, fallback = '') {
  const rows = await query('SELECT config_value FROM sys_configs WHERE config_key = ?', [key]);
  if (rows.length && rows[0].config_value) {
    return rows[0].config_value;
  }
  return fallback;
}

/**
 * 获取完整 CAS 配置（每次请求实时读库，改库即生效）
 */
async function getCASConfig() {
  const [serverUrlPrefix, loginUrl, validatePath, callbackUrl, serverName, frontendOrigin] =
    await Promise.all([
      getSysConfig('cas_server_url_prefix', 'https://authserver.hcc.edu.cn/authserver'),
      getSysConfig('cas_login_url', 'https://authserver.hcc.edu.cn/authserver/login'),
      getSysConfig('cas_validate_path', '/serviceValidate'),
      getSysConfig('cas_callback_url', 'http://localhost:3000/auth/callback'),
      getSysConfig('server_name', 'localhost:3000'),
      getSysConfig('frontend_origin', 'http://localhost:3000'),
    ]);

  return { serverUrlPrefix, loginUrl, validatePath, callbackUrl, serverName, frontendOrigin };
}

/**
 * 构建 CAS 登录跳转 URL
 * service 参数使用固定的 cas_callback_url（CAS 要求 login 和 validate 的 service 完全一致）
 */
async function getLoginUrl() {
  const config = await getCASConfig();
  const service = encodeURIComponent(config.callbackUrl);
  return `${config.loginUrl}?service=${service}`;
}

/**
 * 构建 CAS 登出 URL
 */
async function getLogoutUrl() {
  const config = await getCASConfig();
  const service = encodeURIComponent(config.frontendOrigin);
  return `${config.serverUrlPrefix}/logout?service=${service}`;
}

/**
 * 验证 CAS ticket，返回用户信息
 * 调用 {serverUrlPrefix}{validatePath}?service={callbackUrl}&ticket={ticket}
 * CAS 返回 XML，解析其中的 <cas:user> 和 <cas:attributes>
 *
 * @param {string} ticket - CAS 颁发的 service ticket
 * @returns {Promise<{casId: string, username: string, email: string|null}>}
 */
async function validateTicket(ticket) {
  const config = await getCASConfig();
  const service = encodeURIComponent(config.callbackUrl);
  const url = `${config.serverUrlPrefix}${config.validatePath}?service=${service}&ticket=${ticket}`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`CAS 验证请求失败: HTTP ${response.status}`);
  }

  const body = await response.text();

  // CAS 默认返回 XML 格式
  // 成功: <cas:authenticationSuccess><cas:user>学工号</cas:user>...</cas:authenticationSuccess>
  // 失败: <cas:authenticationFailure code="...">...</cas:authenticationFailure>
  const failureMatch = body.match(/<cas:authenticationFailure[^>]*>([\s\S]*?)<\/cas:authenticationFailure>/);
  if (failureMatch) {
    throw new Error(`CAS 认证失败: ${failureMatch[1].trim()}`);
  }

  const successMatch = body.match(/<cas:authenticationSuccess>/);
  if (!successMatch) {
    throw new Error('CAS 返回格式异常，无法解析认证结果');
  }

  // 提取学工号
  const userMatch = body.match(/<cas:user>(.*?)<\/cas:user>/);
  if (!userMatch) {
    throw new Error('CAS 响应中未找到用户标识');
  }
  const casId = userMatch[1].trim();

  // 提取可选属性
  const nameMatch = body.match(/<cas:name>(.*?)<\/cas:name>/) ||
                    body.match(/<cas:displayName>(.*?)<\/cas:displayName>/);
  const emailMatch = body.match(/<cas:email>(.*?)<\/cas:email>/) ||
                     body.match(/<cas:mail>(.*?)<\/cas:mail>/);

  return {
    casId,
    username: nameMatch ? nameMatch[1].trim() : casId,
    email: emailMatch ? emailMatch[1].trim() : null,
  };
}

module.exports = { getCASConfig, getLoginUrl, getLogoutUrl, validateTicket };
