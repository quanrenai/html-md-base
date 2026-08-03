// 允许的文件类型（须与 server/config.js 的 allowedExtensions 保持一致）
const ALLOWED_EXTENSIONS = new Set([
  // 网页与文本（可被渲染的内容）
  'html', 'htm', 'md', 'txt', 'csv', 'json', 'xml', 'svg',
  // 网页源码与资源清单
  'css', 'js', 'mjs', 'map', 'wasm',
  // HTML 页面配套的图片
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'avif',
  // HTML 页面配套的字体
  'woff', 'woff2', 'ttf', 'eot', 'otf',
]);

function extOf(name) {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

const uploadManager = {
  /**
   * 过滤出允许上传的文件，返回保留项与被跳过数量。
   */
  filterAllowed(files) {
    const kept = [];
    let skipped = 0;
    for (const item of files) {
      if (ALLOWED_EXTENSIONS.has(extOf(item.relPath))) kept.push(item);
      else skipped++;
    }
    return { kept, skipped };
  },

  /**
   * 递归读取拖入的文件/文件夹。
   * 关键：必须在同步阶段取完所有顶层 entry —— DataTransferItemList 在
   * 事件处理函数让出事件循环（第一次 await）后会被浏览器清空，
   * 否则会出现"文件夹只读到第一个文件"的问题。
   */
  async readEntries(dataTransferItems) {
    // ① 同步捕获所有顶层 entry
    const topEntries = [];
    for (let i = 0; i < dataTransferItems.length; i++) {
      const item = dataTransferItems[i];
      if (item.kind !== 'file') continue;
      const entry = item.webkitGetAsEntry ? item.webkitGetAsEntry() : null;
      if (entry) {
        topEntries.push(entry);
      } else {
        const file = item.getAsFile();
        if (file) topEntries.push({ __plainFile: file });
      }
    }

    const files = [];

    async function readFile(fileEntry, basePath) {
      const file = await new Promise((resolve, reject) => fileEntry.file(resolve, reject));
      files.push({ file, relPath: basePath + fileEntry.name });
    }

    async function readDir(dirEntry, basePath) {
      const reader = dirEntry.createReader();
      // readEntries 每次最多返回一批，需反复调用直到返回空数组
      const all = [];
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
        if (!batch.length) break;
        all.push(...batch);
      }
      const dirPath = basePath + dirEntry.name + '/';
      for (const child of all) {
        if (child.isFile) await readFile(child, dirPath);
        else if (child.isDirectory) await readDir(child, dirPath);
      }
    }

    // ② 异步递归（此时顶层 entry 已全部握在手里，不受清单清空影响）
    for (const entry of topEntries) {
      if (entry.__plainFile) {
        files.push({ file: entry.__plainFile, relPath: entry.__plainFile.name });
      } else if (entry.isFile) {
        await readFile(entry, '');
      } else if (entry.isDirectory) {
        await readDir(entry, '');
      }
    }

    return files;
  },

  buildFormData(files) {
    const formData = new FormData();
    for (const { file, relPath } of files) {
      formData.append('files', file, relPath);
    }
    return formData;
  },
};
