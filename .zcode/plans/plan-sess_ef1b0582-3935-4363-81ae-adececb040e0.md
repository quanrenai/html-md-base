# 让上传的 md 文档支持 mermaid 图渲染

## 根因（已实测确认）

1. `server/utils/markdown.js` 用 `marked@4.3.0` 渲染，```mermaid 围栏只输出为 `<pre><code class="language-mermaid">…</code></pre>` 纯文本，不会变成图。
2. `server/routes/serve.js` 的 `sendMarkdown` 给 md 页设置了 `default-src 'none'` CSP（完全禁脚本）。这是有意设计：marked 会把 md 中内嵌的原始 HTML（`<script>`、`<img onerror>` 等）原样透传，禁脚本是当前唯一的 XSS 防线。mermaid 必须靠客户端 JS，天然被挡住。

## 方案：客户端渲染 + 服务端 HTML 消毒（已选定）

### 1. 依赖
- 新增 `sanitize-html` 依赖（服务端 HTML 消毒，成熟库）。
- 自托管 mermaid（**不用 CDN**，内网离线可用）：将 `mermaid@10.9.1` 的 UMD 包放到 `public/js/vendor/mermaid.min.js`。获取方式：优先 `npm i --no-save mermaid@10.9.1` 后拷贝 `node_modules/mermaid/dist/mermaid.min.js`（npm 源可达时最稳），备选 jsdelivr 下载。

### 2. `server/utils/markdown.js`（核心修改）
- `body` 渲染后先过 `sanitize-html` 消毒：
  - 允许默认白名单 + `img/input/del/details/summary` 等常用良性标签；
  - 属性白名单：`a[href,title]`、`img[src,alt,title]`、`code[class]`、`span[class]`、`input[type,checked,disabled]`；
  - `allowedClasses: { code: ['language-*'] }` 保留语言类（含 `language-mermaid`）；
  - `exclusiveFilter` 彻底移除 `<script>`/`<style>`（连同内容），杜绝执行与样式注入。
- 检测消毒后 HTML 是否含 `language-mermaid`：
  - **有** → 注入 `<script defer src="/js/vendor/mermaid.min.js"></script>` + `<script defer src="/js/markdown-viewer.js"></script>`（绝对路径，md 页挂在 `/s/:id/...` 任意深度），并在模板 CSS 中加 `.mermaid` 容器样式（卡片边框圆角、`svg { max-width:100%; height:auto }`、横向滚动，配色对齐现有暖色风格）。
  - **无** → 不注入脚本，零开销，CSP 维持现状不变。
- 消毒对**所有** md 页生效（当前透传原始 HTML 的行为变更为过滤，良性 HTML 如 `<details>` 仍可用）。

### 3. 新增 `public/js/markdown-viewer.js`
- `mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', 主题色对齐页面 } )`；
- 遍历 `pre code.language-mermaid`，逐个 `await mermaid.render(id, el.textContent)`，成功则用 `.mermaid` 容器替换原 `<pre>`，失败则保留原代码块并 `console.error`（页面仍可读）。

### 4. `server/routes/serve.js` CSP 调整（仅 mermaid 页）
- 有 mermaid 时改为：`default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data: https:; base-uri 'none'; frame-ancestors 'none'`
  - **不加 `unsafe-inline`**：内联脚本、事件属性（onerror 等）依然被 CSP 阻断；脚本只能来自本站 public 目录。
  - mermaid 渲染出的 SVG 内联 `<style>`/`style` 属性由 `style-src 'unsafe-inline'` 覆盖（已存在）。
- 无 mermaid 页的 CSP 保持与现在完全一致。

### 5. 安全闭环
上传时静态规则扫描（reviewService）+ LLM 审查仍在前置兜底；渲染层消毒 + 严格 CSP 双保险。mermaid 本身 `securityLevel: 'strict'` 转义节点文本，防 SVG 注入。

## 测试与验证
1. Node 脚本单测 `renderMarkdownPage`：样例 md 含 mermaid + 恶意 HTML（`<script>`、`onerror`、`javascript:` 链接），断言：脚本被剥离、`language-mermaid` 保留、脚本标签仅在有 mermaid 时注入、页面 CSP 头正确。
2. 用 browser-use 起真实浏览器打开渲染结果（搭一个最小 express 测试服务，不依赖 MySQL）：
   - 流程图正常渲染成 SVG（可视验证）；
   - 注入的恶意脚本在控制台被 CSP 拦截；
   - 无 mermaid 的 md 页行为与现状一致。
3. 回归：现有无 mermaid 文档的页面输出与 CSP 与改动前一致。

## 部署
- `npm install`（新增 sanitize-html）→ PM2 重启 server（`markdown.js`/`serve.js` 有改动）；`public/js/` 下新增文件无需构建，随重启后生效。
- 备注：浏览器侧 mermaid.min.js 约 2.9MB（gzip 后约 800KB），仅含 mermaid 的页面会加载。
