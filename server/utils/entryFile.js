/**
 * 从上传文件列表中识别入口文件。
 * 优先级：index.html > 根目录 html > 任意 html > index/README.md > 根目录 md > 任意 md
 * @param {Array<{relPath: string}>} files
 * @returns {string|null}
 */
function detectEntryFile(files) {
  const htmlFiles = files.filter(f => /\.(html?|htm)$/i.test(f.relPath));
  const mdFiles = files.filter(f => /\.md$/i.test(f.relPath));

  const indexHtml = htmlFiles.find(f => /(^|\/)index\.html?$/i.test(f.relPath));
  if (indexHtml) return indexHtml.relPath;

  const rootHtml = htmlFiles.find(f => !f.relPath.includes('/'));
  if (rootHtml) return rootHtml.relPath;

  if (htmlFiles.length) return htmlFiles[0].relPath;

  const indexMd = mdFiles.find(f => /(^|\/)(index|readme)\.md$/i.test(f.relPath));
  if (indexMd) return indexMd.relPath;

  const rootMd = mdFiles.find(f => !f.relPath.includes('/'));
  if (rootMd) return rootMd.relPath;

  if (mdFiles.length) return mdFiles[0].relPath;

  return null;
}

module.exports = { detectEntryFile };
