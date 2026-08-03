/**
 * 从上传文件列表中识别入口文件。
 *
 * 判定原则（区分「单文档」与「文档集合」）：
 *   - index.html / index.md / readme.md 是显式入口约定，始终优先（整站、文档站）。
 *   - 否则统计可预览文档（html/md）数量：
 *       全项目仅 1 个 → 视为单文档，直接打开它（其余文件都是它的配套资源）；
 *       有 0 个       → 无可预览内容（纯资源），交给目录索引；
 *       有多个       → 文档集合，不自动选，交给目录索引浏览。
 *
 * 这样：单页 html/md、单页+资源、带 index 的站点都直接打开；
 *       而一个文件夹里塞了多个 md/html 时，点开看到的是目录而不是被随机选中一个文件。
 * @param {Array<{relPath: string}>} files
 * @returns {string|null}
 */
function detectEntryFile(files) {
  const htmlFiles = files.filter(f => /\.(html?|htm)$/i.test(f.relPath));
  const mdFiles = files.filter(f => /\.md$/i.test(f.relPath));

  // 1. index.html（站点入口约定）
  const indexHtml = htmlFiles.find(f => /(^|\/)index\.html?$/i.test(f.relPath));
  if (indexHtml) return indexHtml.relPath;

  // 2. index.md / readme.md（文档入口约定）
  const indexMd = mdFiles.find(f => /(^|\/)(index|readme)\.md$/i.test(f.relPath));
  if (indexMd) return indexMd.relPath;

  // 3. 全项目只有一个可预览文档 → 单文档，直接打开
  const previewableCount = htmlFiles.length + mdFiles.length;
  if (previewableCount === 1) {
    return (htmlFiles[0] || mdFiles[0]).relPath;
  }

  // 4. 0 个或多个 → 交给目录索引
  return null;
}

module.exports = { detectEntryFile };
