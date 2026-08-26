const express = require('express');
const router = express.Router();
const config = require('../config');
const casService = require('../services/casService');
const { query } = require('../db');
const { getLang, shouldPersistLang, persistLang, t, langSwitchHtml } = require('../i18n');

// GET /auth/login（支持 ?lang=zh|en 切换语言并写入 cookie，供表单提交后沿用）
router.get('/login', async (req, res) => {
  const lang = getLang(req);
  if (shouldPersistLang(req)) persistLang(res, lang);

  if (config.authMode === 'dev') {
    return res.send(renderDevLoginPage(lang));
  }
  const loginUrl = await casService.getLoginUrl();
  res.redirect(loginUrl);
});

// POST /auth/dev-login（仅 dev 模式）
router.post('/dev-login', async (req, res) => {
  const lang = getLang(req);
  if (config.authMode !== 'dev') {
    return res.status(404).send('Not Found');
  }

  const { username, password } = req.body;
  if (username !== config.devAdmin.user || password !== config.devAdmin.pass) {
    return res.status(401).send(renderDevLoginPage(lang, 'login.badCredentials'));
  }

  // 确保 dev 用户存在于数据库
  await query(
    `INSERT INTO users (cas_id, username, email) VALUES (?, ?, NULL)
     ON DUPLICATE KEY UPDATE username = VALUES(username)`,
    ['dev_' + username, username]
  );
  const users = await query('SELECT id, cas_id, username FROM users WHERE cas_id = ?', ['dev_' + username]);

  req.session.user = {
    id: users[0].id,
    casId: users[0].cas_id,
    username: users[0].username,
    email: null,
  };

  res.redirect('/');
});

// GET /auth/callback?ticket=xxx（CAS 模式）
router.get('/callback', async (req, res) => {
  const lang = getLang(req);
  if (config.authMode === 'dev') {
    return res.redirect('/');
  }

  const { ticket } = req.query;
  if (!ticket) return res.status(400).send(t(lang, 'auth.missingTicket'));

  try {
    const userInfo = await casService.validateTicket(ticket);

    await query(
      `INSERT INTO users (cas_id, username, email) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE username = VALUES(username), email = VALUES(email)`,
      [userInfo.casId, userInfo.username, userInfo.email]
    );

    const users = await query('SELECT id, cas_id, username, email FROM users WHERE cas_id = ?', [userInfo.casId]);
    const user = users[0];

    req.session.user = {
      id: user.id,
      casId: user.cas_id,
      username: user.username,
      email: user.email,
    };

    const casConfig = await casService.getCASConfig();
    res.redirect(casConfig.frontendOrigin + '/');
  } catch (err) {
    console.error('CAS validation failed:', err.message);
    res.status(401).send(`${t(lang, 'auth.casFailed')}: ${err.message}`);
  }
});

// POST /auth/logout
router.post('/logout', async (req, res) => {
  if (config.authMode === 'dev') {
    req.session.destroy(() => res.json({ logoutUrl: '/auth/login' }));
    return;
  }
  const logoutUrl = await casService.getLogoutUrl();
  req.session.destroy(() => res.json({ logoutUrl }));
});

// GET /auth/me
router.get('/me', (req, res) => {
  if (req.session && req.session.user) {
    return res.json({ user: req.session.user });
  }
  res.status(401).json({ error: 'Unauthorized' });
});

// GET /auth/cas/status
router.get('/cas/status', async (req, res) => {
  if (config.authMode === 'dev') {
    return res.json({ enabled: false, mode: 'dev' });
  }
  const casConfig = await casService.getCASConfig();
  res.json({ enabled: true, mode: 'cas', loginUrl: casConfig.loginUrl, serverName: casConfig.serverName });
});

// Dev 登录页 HTML（animal-island 风格）
// errorKey 为 i18n 词条 key，空则不显示错误
function renderDevLoginPage(lang, errorKey = '') {
  const errorHtml = errorKey ? `\n    <p class="error">${t(lang, errorKey)}</p>` : '';
  return `<!DOCTYPE html>
<html lang="${lang === 'en' ? 'en' : 'zh-CN'}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${t(lang, 'login.title')}</title>
  <link href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;500;600;700;800;900&family=Noto+Sans+SC:wght@400;500;700&display=swap" rel="stylesheet">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Nunito', 'Noto Sans SC', sans-serif;
      background: #fdf6e3;
      display: flex; align-items: center; justify-content: center;
      min-height: 100vh;
    }
    .login-card {
      background: #fffdf8;
      border: 2px solid #e8dcc8;
      border-radius: 24px;
      padding: 48px 40px;
      width: 360px;
      text-align: center;
    }
    .login-card h1 {
      font-size: 28px; font-weight: 900;
      color: #5aa87e; margin-bottom: 8px;
    }
    .login-card p {
      font-size: 13px; color: #8c7b6b;
      margin-bottom: 32px; font-weight: 500;
    }
    .form-group {
      margin-bottom: 16px; text-align: left;
    }
    .form-group label {
      display: block; font-size: 13px; font-weight: 700;
      color: #4a3f35; margin-bottom: 6px;
    }
    .form-group input {
      width: 100%; padding: 12px 18px;
      font-family: inherit; font-size: 15px; font-weight: 600;
      border: 2px solid #e8dcc8; border-radius: 50px;
      background: #fdf6e3; color: #4a3f35; outline: none;
      transition: border-color 0.2s;
    }
    .form-group input:focus { border-color: #ffcc00; }
    .btn-login {
      width: 100%; margin-top: 24px; padding: 14px;
      font-family: inherit; font-size: 16px; font-weight: 700;
      background: #7ec8a0; color: #fff; border: none;
      border-radius: 50px; cursor: pointer;
      box-shadow: 0 4px 0 0 #5aa87e;
      transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    }
    .btn-login:hover { background: #6ab88e; transform: translateY(-1px); box-shadow: 0 5px 0 0 #5aa87e; }
    .btn-login:active { transform: translateY(2px); box-shadow: 0 2px 0 0 #5aa87e; }
    .error { color: #e87c6c; font-size: 13px; font-weight: 700; margin-bottom: 12px; }
    .dev-badge {
      display: inline-block; margin-top: 20px;
      padding: 4px 12px; border-radius: 50px;
      background: #fef9e7; color: #b8860b;
      font-size: 11px; font-weight: 700;
    }
    .lang-row { margin-top: 16px; font-size: 12px; }
    .lang-switch { color: #8c7b6b; }
    .lang-switch a { color: #4a9d78; text-decoration: none; font-weight: 700; }
    .lang-switch a:hover { text-decoration: underline; }
    .lang-switch .current { color: #4a3f35; font-weight: 800; }
    .lang-sep { margin: 0 6px; color: #d8cbb6; }
  </style>
</head>
<body>
  <div class="login-card">
    <h1>HTML-MD-Base</h1>
    <p>${t(lang, 'login.tagline')}</p>
    <!--ERROR-->
    ${errorHtml}
    <form method="POST" action="/auth/dev-login">
      <div class="form-group">
        <label>${t(lang, 'login.username')}</label>
        <input type="text" name="username" value="admin" autocomplete="username">
      </div>
      <div class="form-group">
        <label>${t(lang, 'login.password')}</label>
        <input type="password" name="password" placeholder="${t(lang, 'login.passwordPlaceholder')}" autocomplete="current-password">
      </div>
      <button type="submit" class="btn-login">${t(lang, 'login.submit')}</button>
    </form>
    <span class="dev-badge">${t(lang, 'login.devBadge')}</span>
    <div class="lang-row">${langSwitchHtml('/auth/login', lang)}</div>
  </div>
</body>
</html>`;
}

module.exports = router;
