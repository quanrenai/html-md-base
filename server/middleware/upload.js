const multer = require('multer');
const path = require('path');
const os = require('os');
const config = require('../config');
const { getExtension } = require('../utils/mime');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, os.tmpdir());
  },
  filename: (req, file, cb) => {
    const uniqueName = `hb-${Date.now()}-${Math.random().toString(36).slice(2)}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  },
});

function fileFilter(req, file, cb) {
  const ext = getExtension(file.originalname);
  // 不支持的类型静默跳过（不中断整个文件夹上传）；前端已先行过滤并提示
  cb(null, config.allowedExtensions.has(ext));
}

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: config.storage.maxFileSize,
    files: config.storage.maxFileCount,
  },
});

module.exports = upload;
