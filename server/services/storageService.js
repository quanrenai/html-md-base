const fs = require('fs/promises');
const path = require('path');
const config = require('../config');

async function persistFiles(shortId, files) {
  const projectDir = path.join(config.storage.dir, shortId);
  await fs.mkdir(projectDir, { recursive: true });

  for (const file of files) {
    const destPath = path.join(projectDir, file.relPath);
    const destDir = path.dirname(destPath);
    await fs.mkdir(destDir, { recursive: true });
    await fs.rename(file.tempPath, destPath);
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

module.exports = { persistFiles, removeProjectFiles, getFilePath };
