// md 预览页的 mermaid 渲染脚本。
// 仅在检测到 mermaid 代码块时随页面注入（见 server/utils/markdown.js），
// 且页面 CSP 只允许本站脚本（script-src 'self'，无 unsafe-inline）。
(function () {
  const blocks = document.querySelectorAll('pre code.language-mermaid');
  if (!blocks.length) return;

  if (typeof window.mermaid === 'undefined') {
    console.error('mermaid.js 加载失败，流程图无法渲染');
    return;
  }

  mermaid.initialize({
    startOnLoad: false,
    // 严格模式：节点文本全部转义，防止上传内容注入 SVG/HTML
    securityLevel: 'strict',
    theme: 'base',
    themeVariables: {
      primaryColor: '#e8f5ee',
      primaryTextColor: '#4a3f35',
      primaryBorderColor: '#5aa87e',
      lineColor: '#8c7b6b',
      secondaryColor: '#f5eeda',
      tertiaryColor: '#fdf6e3',
      fontSize: '14px',
    },
  });

  blocks.forEach(async (el, i) => {
    try {
      const { svg } = await mermaid.render('mmd-' + i + '-' + Date.now(), el.textContent);
      const container = document.createElement('div');
      container.className = 'mermaid';
      container.innerHTML = svg;
      el.closest('pre').replaceWith(container);
    } catch (err) {
      // 语法错误等渲染失败时保留原代码块，页面仍可读
      console.error('Mermaid 渲染失败：', err);
    }
  });
})();
