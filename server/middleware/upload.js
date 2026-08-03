const multer = require('multer');
const path = require('path');
const fs = require('fs');
const config = require('../config');
const { getExtension } = require('../utils/mime');

// 临时目录放在存储目录内部，保证与最终目标同一文件系统，
// 避免 fs.rename 跨设备时报 EXDEV（如 /tmp 与 /data 分属不同分区）
const tmpDir = path.join(config.storage.dir, '.tmp');
fs.mkdirSync(tmpDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, tmpDir);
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
  // 保留 multipart 文件名中的相对路径（如 "docs/assets/a.css"）。
  // busboy 默认 basename() 会把目录前缀剥掉，导致拖入文件夹上传后结构全平。
  // 路径穿越（../ 等）由 routes 层 fixOriginalName 之后的清洗逻辑兜底。
  preservePath: true,
  limits: {
    fileSize: config.storage.maxFileSize,
    files: config.storage.maxFileCount,
  },
});

module.exports = upload;
