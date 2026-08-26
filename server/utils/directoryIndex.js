/**
 * 目录索引页：用于无入口文件的项目、或访问项目内某个子目录时，
 * 列出该目录下的直接子项（文件夹 + 文件），供浏览与分享。
 *
 * 设计要点：
 * - 项目内的目录结构完全由 files.rel_path 隐式表达（如 "js/a.js"），
 *   不依赖 directories 表（那是用户的项目分组）。
 * - 索引页内所有链接均为绝对路径 /s/<shortId>/<relPath>，由本工具控制，
 *   不依赖当前 URL 是否带尾斜杠，相对链接解析稳定。
 * - 所有用户内容（文件名/目录名/项目名）必须 escapeHtml，防注入。
 */

const { t, langSwitchHtml } = require('../i18n');

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 把 rel_path 按段 encodeURIComponent，保留 / 分隔，用于拼进 URL 路径 */
function encodeRelPath(relPath) {
  return relPath.split('/').map(encodeURIComponent).join('/');
}

/** 去掉请求路径首尾的空段与多余斜杠，归一化为目录相对路径（'' 表示根） */
function normalizeDir(p) {
  return String(p || '').replace(/^\/+|\/+$/g, '');
}

/**
 * 判定一个路径在当前文件集合里是 文件 / 目录 / 不存在。
 * 根目录（path === ''）只要项目有任意文件即为目录。
 * @param {string[]} fileRelPaths
 * @param {string} path 归一化后的相对路径
 * @returns {'file'|'dir'|'none'}
 */
function pathKind(fileRelPaths, path) {
  if (path === '') return fileRelPaths.length ? 'dir' : 'none';
  const prefix = path + '/';
  for (const rel of fileRelPaths) {
    if (rel === path) return 'file';
    if (rel.startsWith(prefix)) return 'dir';
  }
  return 'none';
}

/**
 * 列出某目录下的直接子项。
 * @param {Array<{rel_path:string,size:number}>} files
 * @param {string} dirPath 归一化后的目录相对路径，'' 为根
 */
function listEntries(files, dirPath) {
  const prefix = dirPath ? dirPath + '/' : '';
  const dirs = new Map(); // name -> true
  const fileList = [];
  for (const f of files) {
    const rel = f.rel_path;
    if (dirPath && !rel.startsWith(prefix)) continue;
    const rest = dirPath ? rel.slice(prefix.length) : rel;
    if (!rest) continue;
    const slash = rest.indexOf('/');
    if (slash === -1) {
      fileList.push({ name: rest, path: rel, size: f.size });
    } else {
      dirs.set(rest.slice(0, slash), true);
    }
  }
  return {
    dirs: [...dirs.keys()].sort((a, b) => a.localeCompare(b)),
    files: fileList.sort((a, b) => a.name.localeCompare(b.name)),
  };
}

const EXT_LABEL = {
  html: 'HTML', htm: 'HTML', md: 'MD', txt: 'TXT', csv: 'CSV',
  json: 'JSON', xml: 'XML', svg: 'SVG', css: 'CSS', js: 'JS', mjs: 'JS',
  map: 'MAP', wasm: 'WASM', woff: 'FONT', woff2: 'FONT', ttf: 'FONT', otf: 'FONT', eot: 'FONT',
  png: 'IMG', jpg: 'IMG', jpeg: 'IMG', gif: 'IMG', webp: 'IMG', ico: 'IMG', avif: 'IMG',
};

function extOf(name) {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

function formatSize(n) {
  if (!n) return '-';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}

function sharePath(shortId, relPath) {
  return `/s/${encodeURIComponent(shortId)}/${encodeRelPath(relPath)}`;
}

/**
 * 渲染目录索引 HTML 页面。
 * @param {{shortId:string, projectName:string, dirPath:string,
 *          entries:{dirs:string[], files:Array<{name:string,path:string,size:number}>},
 *          lang?:'zh'|'en', pageUrl?:string}} opts
 */
function renderDirectoryIndex({ shortId, projectName, dirPath, entries, lang = 'zh', pageUrl = '' }) {
  const safeName = escapeHtml(projectName || t(lang, 'dirIndex.defaultProjectName'));
  const safeShort = escapeHtml(shortId);

  // 面包屑：根 + 各级目录
  const segs = dirPath ? dirPath.split('/') : [];
  const crumbs = [`<a class="crumb" href="/s/${safeShort}">${t(lang, 'dirIndex.root')}</a>`];
  let acc = '';
  segs.forEach((seg, i) => {
    acc = acc ? acc + '/' + seg : seg;
    const isLast = i === segs.length - 1;
    const href = sharePath(shortId, acc);
    crumbs.push(`<span class="sep">/</span>`);
    crumbs.push(isLast
      ? `<span class="crumb current">${escapeHtml(seg)}</span>`
      : `<a class="crumb" href="${href}">${escapeHtml(seg)}</a>`);
  });

  const dirRows = entries.dirs.map(d => {
    const href = sharePath(shortId, dirPath ? dirPath + '/' + d : d);
    return `<a class="entry dir" href="${href}">
      <span class="icon">📁</span>
      <span class="name">${escapeHtml(d)}</span>
      <span class="meta">${t(lang, 'dirIndex.folder')}</span>
    </a>`;
  }).join('');

  const fileRows = entries.files.map(f => {
    const href = sharePath(shortId, f.path);
    const label = EXT_LABEL[extOf(f.name)] || 'FILE';
    return `<a class="entry file" href="${href}">
      <span class="icon">📄</span>
      <span class="ext">${label}</span>
      <span class="name">${escapeHtml(f.name)}</span>
      <span class="meta">${formatSize(f.size)}</span>
    </a>`;
  }).join('');

  const body = `${dirRows}${fileRows}`;

  return `<!DOCTYPE html>
<html lang="${lang === 'en' ? 'en' : 'zh-CN'}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${t(lang, 'dirIndex.title', { name: safeName })}</title>
<style>
  :root {
    --bg: #fdf6e3; --card: #fffdf8; --border: #e8dcc8;
    --text: #4a3f35; --muted: #8c7b6b; --link: #4a9d78;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: var(--bg); color: var(--text);
    font-family: -apple-system, 'Noto Sans SC', 'Nunito', sans-serif;
    font-weight: 500; line-height: 1.6;
    padding: 32px 20px 64px;
  }
  .wrap { max-width: 760px; margin: 0 auto; }
  h1 { font-size: 22px; font-weight: 800; margin: 0 0 6px; }
  .sub { color: var(--muted); font-size: 13px; margin-bottom: 18px; }
  .breadcrumb { font-size: 14px; margin-bottom: 18px; word-break: break-all; }
  .crumb { color: var(--link); text-decoration: none; font-weight: 600; }
  .crumb:hover { text-decoration: underline; }
  .crumb.current { color: var(--text); font-weight: 700; }
  .sep { color: var(--muted); margin: 0 6px; }
  .entries {
    background: var(--card); border: 2px solid var(--border); border-radius: 16px;
    overflow: hidden;
  }
  .entry {
    display: flex; align-items: center; gap: 12px;
    padding: 12px 18px; color: var(--text); text-decoration: none;
    border-bottom: 1px solid var(--border); font-size: 15px;
  }
  .entry:last-child { border-bottom: none; }
  .entry:hover { background: #fbf3df; }
  .entry .icon { font-size: 18px; flex-shrink: 0; }
  .entry .ext {
    flex-shrink: 0; font-size: 10px; font-weight: 800; letter-spacing: .04em;
    color: #6e6152; background: #ece5d8; border-radius: 5px; padding: 2px 7px;
    min-width: 40px; text-align: center;
  }
  .entry.dir .ext { display: none; }
  .entry .name { flex: 1; word-break: break-all; }
  .entry.file .name { color: var(--link); font-weight: 600; }
  .entry .meta { flex-shrink: 0; color: var(--muted); font-size: 12px; }
  .empty { color: var(--muted); padding: 40px; text-align: center; }
  .sub .lang-switch { font-size: 12px; font-weight: 600; }
  .lang-switch a { color: var(--muted); text-decoration: none; font-weight: 700; }
  .lang-switch a:hover { color: var(--link); text-decoration: underline; }
  .lang-switch .current { color: var(--text); font-weight: 800; }
  .lang-sep { margin: 0 6px; color: #d8cbb6; }
</style>
</head>
<body>
<div class="wrap">
  <h1>${safeName}</h1>
  <div class="sub">${t(lang, 'dirIndex.shareId')}<code>${safeShort}</code> · ${langSwitchHtml(pageUrl, lang)}</div>
  <nav class="breadcrumb">${crumbs.join('')}</nav>
  <div class="entries">${body || `<div class="empty">${t(lang, 'dirIndex.empty')}</div>`}</div>
</div>
</body>
</html>`;
}

module.exports = { escapeHtml, encodeRelPath, normalizeDir, pathKind, listEntries, renderDirectoryIndex };
