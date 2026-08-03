/**
 * 修复 multer/busboy 对非 ASCII 文件名的解码问题。
 * busboy 默认将 multipart 中的 UTF-8 文件名字节按 latin1 解码，
 * 导致中文名变成乱码；这里按 latin1 取回原始字节再还原为 UTF-8。
 * 纯 ASCII 名称不受影响（latin1 与 utf8 在 0-127 区间一致）。
 * @param {string} name
 * @returns {string}
 */
function fixOriginalName(name) {
  if (!name) return name;
  try {
    const fixed = Buffer.from(name, 'latin1').toString('utf8');
    // 若还原后出现替换字符（说明本就不是 latin1 误码），回退原值
    if (fixed.includes('\uFFFD')) return name;
    return fixed;
  } catch {
    return name;
  }
}

module.exports = { fixOriginalName };
