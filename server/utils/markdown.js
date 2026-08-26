const { marked } = require('marked');
const sanitizeHtml = require('sanitize-html');
const { t, langSwitchHtml } = require('../i18n');

marked.setOptions({
  gfm: true,
  breaks: false,
  headerIds: true,
  mangle: false,
});

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// marked 会把 md 中内嵌的原始 HTML 原样透传，渲染页又允许脚本（mermaid 需要），
// 因此必须先消毒：剥离 script/style 等危险标签，再进入页面模板。
// 良性 HTML（details、video 等）仍保留可用。
const SANITIZE_OPTIONS = {
  allowedTags: sanitizeHtml.defaults.allowedTags.concat([
    'img', 'input', 'del', 'details', 'summary', 'video', 'audio', 'source',
  ]),
  allowedAttributes: {
    a: ['href', 'title'],
    img: ['src', 'alt', 'title', 'width', 'height'],
    code: ['class'],
    span: ['class'],
    input: ['type', 'checked', 'disabled'],
    details: ['open'],
    video: ['src', 'controls', 'poster', 'width', 'height'],
    audio: ['src', 'controls'],
    source: ['src', 'type'],
  },
  // 保留 marked 生成的语言类（如 language-mermaid）
  allowedClasses: { code: ['language-*'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  // 彻底移除 script/style 连同内容，杜绝执行与样式注入
  exclusiveFilter: (frame) => frame.tag === 'script' || frame.tag === 'style',
};

/**
 * 消毒 marked 渲染出的 HTML（上传的 md 属不可信内容）
 * @param {string} html
 * @returns {string}
 */
function sanitizeBody(html) {
  return sanitizeHtml(html, SANITIZE_OPTIONS);
}

// mermaid 页注入的脚本（绝对路径：md 页挂在 /s/:id/... 任意深度下）
const MERMAID_SCRIPTS = [
  '<script defer src="/js/vendor/mermaid.min.js"></script>',
  '<script defer src="/js/markdown-viewer.js"></script>',
].join('\n');

const MERMAID_STYLES = `
  .md-body .mermaid {
    margin: 1.2em 0; padding: 18px 20px;
    background: #fffdf8; border: 2px solid var(--border);
    border-radius: 16px; overflow-x: auto;
  }
  .md-body .mermaid svg { max-width: 100%; height: auto; display: block; margin: 0 auto; }`;

/**
 * 将 Markdown 文本渲染为完整的 HTML 页面（animal-island 风格排版）
 * @param {string} mdContent
 * @param {string} title
 * @param {string} [downloadUrl] 下载原始文件的链接（右上角按钮），空串则不显示
 * @param {'zh'|'en'} [lang] 页面语言（下载按钮文案、语言切换链接）
 * @returns {{ html: string, hasMermaid: boolean }}
 */
function renderMarkdownPage(mdContent, title, downloadUrl = '', lang = 'zh') {
  const body = sanitizeBody(marked.parse(mdContent || ''));
  const safeTitle = escapeHtml(title || 'Markdown');
  const hasMermaid = body.includes('language-mermaid');
  // 语言切换链接固定在右下角（页面 CSP 禁脚本，只能用纯链接）
  const langSwitch = `
  <style>
    .md-lang { position: fixed; right: 16px; bottom: 14px; z-index: 100;
      font-family: 'Nunito', 'Noto Sans SC', sans-serif; font-size: 12.5px; }
    .md-lang a { color: #8c7b6b; text-decoration: none; font-weight: 700; }
    .md-lang a:hover { color: #4a9d78; text-decoration: underline; }
    .md-lang .current { color: #4a3f35; font-weight: 800; }
    .md-lang .lang-sep { margin: 0 6px; color: #d8cbb6; }
  </style>
  <div class="md-lang">${langSwitchHtml(downloadUrl ? downloadUrl.split('?')[0] : '', lang)}</div>`;

  const html = `<!DOCTYPE html>
<html lang="${lang === 'en' ? 'en' : 'zh-CN'}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${safeTitle}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;500;600;700;800;900&family=Noto+Sans+SC:wght@400;500;700&display=swap" rel="stylesheet">
<style>
  :root {
    --bg: #fdf6e3; --card: #fffdf8; --border: #e8dcc8;
    --text: #4a3f35; --muted: #8c7b6b; --primary: #5aa87e; --primary-bg: #e8f5ee;
    --code-bg: #f5eeda; --link: #4a9d78;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: var(--bg); color: var(--text);
    font-family: 'Nunito', 'Noto Sans SC', -apple-system, sans-serif;
    font-weight: 500; line-height: 1.75; letter-spacing: 0.01em;
    padding: 40px 20px;
  }
  .md-body {
    max-width: 820px; margin: 0 auto; background: var(--card);
    border: 2px solid var(--border); border-radius: 24px;
    padding: 48px 56px;
  }
  .md-body h1, .md-body h2, .md-body h3, .md-body h4 {
    font-weight: 800; line-height: 1.3; margin: 1.6em 0 0.6em;
  }
  .md-body h1 { font-size: 30px; font-weight: 900; padding-bottom: 12px; border-bottom: 2px solid var(--border); }
  .md-body h2 { font-size: 24px; padding-bottom: 8px; border-bottom: 2px solid var(--border); }
  .md-body h3 { font-size: 19px; }
  .md-body h1:first-child, .md-body h2:first-child { margin-top: 0; }
  .md-body p { margin: 0.9em 0; }
  .md-body a { color: var(--link); font-weight: 700; text-decoration: none; border-bottom: 2px solid var(--primary-bg); }
  .md-body a:hover { border-bottom-color: var(--primary); }
  .md-body ul, .md-body ol { padding-left: 1.6em; margin: 0.9em 0; }
  .md-body li { margin: 0.35em 0; }
  .md-body blockquote {
    margin: 1.2em 0; padding: 12px 20px; background: var(--primary-bg);
    border-left: 4px solid var(--primary); border-radius: 0 12px 12px 0;
    color: var(--muted);
  }
  .md-body blockquote p { margin: 0.3em 0; }
  .md-body code {
    font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', monospace;
    font-size: 0.88em; background: var(--code-bg); padding: 2px 7px;
    border-radius: 6px; color: #b3541e;
  }
  .md-body pre {
    background: #3d3428; color: #f5eeda; padding: 18px 22px;
    border-radius: 16px; overflow-x: auto; margin: 1.2em 0; line-height: 1.6;
  }
  .md-body pre code { background: none; color: inherit; padding: 0; font-size: 13.5px; }
  .md-body table { border-collapse: collapse; width: 100%; margin: 1.2em 0; font-size: 14.5px; }
  .md-body th, .md-body td { border: 2px solid var(--border); padding: 9px 14px; text-align: left; }
  .md-body th { background: var(--code-bg); font-weight: 800; }
  .md-body tr:nth-child(even) td { background: #fbf7ec; }
  .md-body img { max-width: 100%; border-radius: 12px; border: 2px solid var(--border); }
  .md-body hr { border: none; border-top: 2px solid var(--border); margin: 2em 0; }
  .md-body input[type="checkbox"] { accent-color: var(--primary); margin-right: 6px; }
  .md-download {
    position: fixed; top: 16px; right: 16px; z-index: 100;
    display: inline-flex; align-items: center; gap: 6px;
    padding: 9px 16px; background: var(--primary); color: #fff;
    font-size: 13.5px; font-weight: 800; border-radius: 999px;
    box-shadow: 0 4px 14px rgba(90, 168, 126, 0.35);
    text-decoration: none; letter-spacing: 0.02em;
  }
  .md-download:hover { background: #4a9d78; }
  ${hasMermaid ? MERMAID_STYLES : ''}
  @media (max-width: 640px) { .md-body { padding: 28px 22px; border-radius: 18px; } }
</style>
</head>
<body>
${downloadUrl ? `<a class="md-download" href="${escapeHtml(downloadUrl)}" download title="${t(lang, 'serve.downloadTitle')}">${t(lang, 'serve.download')}</a>` : ''}
<article class="md-body">${body}</article>
${hasMermaid ? MERMAID_SCRIPTS : ''}
${langSwitch}
</body>
</html>`;

  return { html, hasMermaid };
}

module.exports = { renderMarkdownPage, escapeHtml };
