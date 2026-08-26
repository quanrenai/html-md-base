/**
 * 服务端轻量 i18n（零依赖，中文 / 英文）。
 *
 * 语言协商链：URL ?lang= > cookie `lang` > Accept-Language（zh* → zh，其余 → en）> zh。
 * 前端主界面切换语言时会写 cookie `lang`（1 年），服务端渲染页面也读同一个 cookie，
 * 因此所有页面（静态前端、登录页、分享页、API 错误消息）语言保持一致。
 */

const SUPPORTED = ['zh', 'en'];
const DEFAULT_LANG = 'zh';
const LANG_COOKIE = 'lang';
const LANG_COOKIE_MAX_AGE = 31536000; // 1 年

const MESSAGES = {
  zh: {
    // 通用
    'common.internalError': '服务器内部错误',

    // 上传
    'upload.fileTooLarge': '文件大小超过 50MB 限制',
    'upload.tooManyFiles': '文件数量超过 500 个限制',
    'upload.noFiles': '没有上传文件',
    'upload.noValidFiles': '没有有效的上传文件',
    'upload.projectTooLarge': '项目总大小超过 200MB 限制',
    'upload.dirNotFound': '目标目录不存在',
    'upload.failed': '上传失败',

    // 认证 / 登录页
    'login.title': 'HTML-MD-Base 登录',
    'login.tagline': '团队静态资源托管',
    'login.username': '用户名',
    'login.password': '密码',
    'login.passwordPlaceholder': '请输入密码',
    'login.submit': '登 录',
    'login.devBadge': 'DEV 模式 · 无需 CAS',
    'login.badCredentials': '用户名或密码错误',
    'auth.missingTicket': '缺少 ticket 参数',
    'auth.casFailed': 'CAS 认证失败',

    // 项目 API
    'projects.listFailed': '获取列表失败',
    'projects.searchFailed': '搜索失败',
    'projects.tagsFailed': '获取标签失败',
    'projects.detailFailed': '获取详情失败',
    'projects.notFound': '项目不存在',
    'projects.forbidden': '无权操作此项目',
    'projects.notFoundOrForbidden': '项目不存在或无权删除',
    'projects.updateFailed': '修改失败',
    'projects.deleteFailed': '删除失败',
    'projects.batchDeleteFailed': '批量删除失败',
    'projects.missingIds': '请提供要删除的项目 ID',
    'projects.updatedToVersion': '已更新到 v{n}',
    'projects.tagsMustBeArray': 'tags 必须是数组',
    'projects.badVisibility': 'visibility 必须是 private、team 或 public',

    // 目录
    'dirs.listFailed': '获取目录失败',
    'dirs.pathFailed': '获取路径失败',
    'dir.nameEmpty': '目录名不能为空',
    'dir.nameTooLong': '目录名不能超过 64 个字符',
    'dir.nameInvalidChars': '目录名不能包含 / 或 \\',
    'dir.parentNotFound': '父目录不存在',
    'dir.duplicate': '当前目录下已存在同名目录',
    'dir.notFound': '目录不存在',

    // 分享访问页
    'serve.unauthorized': '未登录',
    'serve.forbidden': '无权访问',
    'serve.notFound': '内容不存在',
    'serve.gone': '该链接已过期',
    'serve.serverError': '服务错误',
    'serve.privateProject': '该项目为私有，仅所有者可访问',
    'serve.projectNotFound': '项目不存在或已删除',
    'serve.blockedByReview': '该项目未通过安全审查，已被禁止访问',
    'serve.noPreviewContent': '该项目没有可预览的内容',
    'serve.download': '⬇ 下载原文件',
    'serve.downloadTitle': '下载原始文件',

    // 目录索引页
    'dirIndex.defaultProjectName': '项目',
    'dirIndex.root': '根目录',
    'dirIndex.folder': '目录',
    'dirIndex.title': '{name} - 目录',
    'dirIndex.shareId': '分享 ID：',
    'dirIndex.empty': '该目录为空',

    // 语言切换链接
    'lang.zh': '中文',
    'lang.en': 'English',
  },

  en: {
    // Common
    'common.internalError': 'Internal server error',

    // Upload
    'upload.fileTooLarge': 'File exceeds the 50MB limit',
    'upload.tooManyFiles': 'Too many files (limit: 500)',
    'upload.noFiles': 'No files uploaded',
    'upload.noValidFiles': 'No valid files uploaded',
    'upload.projectTooLarge': 'Project exceeds the 200MB total size limit',
    'upload.dirNotFound': 'Target folder does not exist',
    'upload.failed': 'Upload failed',

    // Auth / login page
    'login.title': 'HTML-MD-Base Login',
    'login.tagline': 'Team static file hosting',
    'login.username': 'Username',
    'login.password': 'Password',
    'login.passwordPlaceholder': 'Enter password',
    'login.submit': 'Sign in',
    'login.devBadge': 'DEV mode · no CAS required',
    'login.badCredentials': 'Incorrect username or password',
    'auth.missingTicket': 'Missing ticket parameter',
    'auth.casFailed': 'CAS authentication failed',

    // Projects API
    'projects.listFailed': 'Failed to load list',
    'projects.searchFailed': 'Search failed',
    'projects.tagsFailed': 'Failed to load tags',
    'projects.detailFailed': 'Failed to load details',
    'projects.notFound': 'Project not found',
    'projects.forbidden': 'No permission to access this project',
    'projects.notFoundOrForbidden': 'Project not found or not permitted',
    'projects.updateFailed': 'Update failed',
    'projects.deleteFailed': 'Delete failed',
    'projects.batchDeleteFailed': 'Batch delete failed',
    'projects.missingIds': 'Please provide project IDs to delete',
    'projects.updatedToVersion': 'Updated to v{n}',
    'projects.tagsMustBeArray': 'tags must be an array',
    'projects.badVisibility': 'visibility must be private, team or public',

    // Directories
    'dirs.listFailed': 'Failed to load folders',
    'dirs.pathFailed': 'Failed to load path',
    'dir.nameEmpty': 'Folder name cannot be empty',
    'dir.nameTooLong': 'Folder name cannot exceed 64 characters',
    'dir.nameInvalidChars': 'Folder name cannot contain / or \\',
    'dir.parentNotFound': 'Parent folder does not exist',
    'dir.duplicate': 'A folder with the same name already exists here',
    'dir.notFound': 'Folder not found',

    // Share pages
    'serve.unauthorized': 'Unauthorized',
    'serve.forbidden': 'Forbidden',
    'serve.notFound': 'Not Found',
    'serve.gone': 'This link has expired',
    'serve.serverError': 'Server error',
    'serve.privateProject': 'This project is private and only accessible to its owner',
    'serve.projectNotFound': 'Project not found or deleted',
    'serve.blockedByReview': 'This project failed the security review and has been blocked',
    'serve.noPreviewContent': 'This project has no previewable content',
    'serve.download': '⬇ Download file',
    'serve.downloadTitle': 'Download the original file',

    // Directory index page
    'dirIndex.defaultProjectName': 'Project',
    'dirIndex.root': 'Root',
    'dirIndex.folder': 'Folder',
    'dirIndex.title': '{name} - Folder',
    'dirIndex.shareId': 'Share ID: ',
    'dirIndex.empty': 'This folder is empty',

    // Language switch links
    'lang.zh': '中文',
    'lang.en': 'English',
  },
};

/** 手写解析 Cookie 头（避免引入 cookie-parser 依赖） */
function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key) out[key] = decodeURIComponent(pair.slice(idx + 1).trim());
  }
  return out;
}

/** 从 Accept-Language 头粗略取首选语言（只看第一项） */
function langFromAcceptLanguage(header) {
  if (!header) return DEFAULT_LANG;
  const first = header.split(',')[0].trim().toLowerCase();
  return first.startsWith('zh') ? 'zh' : 'en';
}

/**
 * 解析请求语言：?lang= > cookie `lang` > Accept-Language > zh
 * @returns {'zh'|'en'}
 */
function getLang(req) {
  const q = req.query && req.query.lang;
  if (typeof q === 'string' && SUPPORTED.includes(q)) return q;
  const cookie = parseCookies(req.headers.cookie)[LANG_COOKIE];
  if (SUPPORTED.includes(cookie)) return cookie;
  return langFromAcceptLanguage(req.headers['accept-language']);
}

/** 是否需要为该请求固化语言偏好（带 ?lang= 时写 cookie，供后续访问沿用） */
function shouldPersistLang(req) {
  const q = req.query && req.query.lang;
  return typeof q === 'string' && SUPPORTED.includes(q);
}

/** 写语言 cookie（express 原生 res.cookie 即可，无需 cookie-parser） */
function persistLang(res, lang) {
  res.cookie(LANG_COOKIE, lang, {
    path: '/',
    maxAge: LANG_COOKIE_MAX_AGE * 1000,
    sameSite: 'lax',
  });
}

/** 取词典文案，`{n}` 插值；目标语言缺 key 时回退中文，仍缺则返回 key 本身 */
function t(lang, key, params) {
  let text = (MESSAGES[lang] && MESSAGES[lang][key]) || MESSAGES[DEFAULT_LANG][key] || key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.split(`{${k}}`).join(String(v));
    }
  }
  return text;
}

/** 创建带 i18nKey 的错误（services 抛错用，路由层用 translateError 还原为对应语言文案） */
function i18nError(key, params) {
  const err = new Error(key);
  err.i18nKey = key;
  err.i18nParams = params;
  return err;
}

/** 将 service / route 抛出的错误翻译为用户语言：有 i18nKey 则翻译，否则原样返回 */
function translateError(lang, err) {
  if (err && err.i18nKey) return t(lang, err.i18nKey, err.i18nParams);
  return err && err.message ? err.message : t(lang, 'common.internalError');
}

/**
 * 生成「中文 | English」切换链接（用于无脚本的服务端渲染页面，CSP default-src 'none'）。
 * @param {string} currentPath 当前页面路径（不含查询串），链接追加 ?lang=
 * @param {'zh'|'en'} lang 当前语言（当前项不加链接，纯文本高亮）
 */
function langSwitchHtml(currentPath, lang) {
  const base = String(currentPath || '/').split('?')[0];
  const link = (code) =>
    `<a class="lang-opt" href="${base}?lang=${code}">${t(lang, 'lang.' + code)}</a>`;
  const plain = (code) =>
    `<span class="lang-opt current">${t(lang, 'lang.' + code)}</span>`;
  const zh = lang === 'zh' ? plain('zh') : link('zh');
  const en = lang === 'en' ? plain('en') : link('en');
  return `<span class="lang-switch">${zh}<span class="lang-sep">·</span>${en}</span>`;
}

module.exports = {
  SUPPORTED,
  DEFAULT_LANG,
  getLang,
  shouldPersistLang,
  persistLang,
  t,
  i18nError,
  translateError,
  langSwitchHtml,
};
