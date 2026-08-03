const mimeTypes = require('mime-types');
const path = require('path');

function getMimeType(filePath) {
  return mimeTypes.lookup(filePath) || 'application/octet-stream';
}

function getExtension(filePath) {
  return path.extname(filePath).toLowerCase();
}

module.exports = { getMimeType, getExtension };
