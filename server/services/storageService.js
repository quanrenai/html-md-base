const fs = require('fs/promises');
const path = require('path');
const config = require('../config');

/**
 * 移动文件：优先原子 rename；跨设备（EXDEV）时降级为复制+删除
 */
async function moveFile(src, dest) {
  try {
    await fs.rename(src, dest);
  } catch (err) {
    if (err.code === 'EXDEV') {
      await fs.copyFile(src, dest);
      await fs.rm(src, { force: true });
    } else {
      throw err;
    }
  }
}

async function persistFiles(shortId, files) {
  const projectDir = path.join(config.storage.dir, shortId);
  await fs.mkdir(projectDir, { recursive: true });

  try {
    for (const file of files) {
      const destPath = path.join(projectDir, file.relPath);
      const destDir = path.dirname(destPath);
      await fs.mkdir(destDir, { recursive: true });
      await moveFile(file.tempPath, destPath);
    }
  } catch (err) {
    // 落盘失败时清理半成品目录和未转移的临时文件，避免磁盘残留
    await fs.rm(projectDir, { recursive: true, force: true });
    for (const file of files) {
      await fs.rm(file.tempPath, { force: true });
    }
    throw err;
  }
}

async function removeProjectFiles(shortId) {
  const projectDir = path.join(config.storage.dir, shortId);
  await fs.rm(projectDir, { recursive: true, force: true });
}

function getFilePath(shortId, relPath) {
  const projectDir = path.resolve(config.storage.dir, shortId);
  const filePath = path.resolve(projectDir, relPath);

  if (!filePath.startsWith(projectDir + path.sep) && filePath !== projectDir) {
    return null;
  }
  return filePath;
}

module.exports = { persistFiles, removeProjectFiles, getFilePath, moveFile };
