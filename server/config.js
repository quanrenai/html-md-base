require('dotenv').config();
const path = require('path');

module.exports = {
  port: parseInt(process.env.PORT, 10) || 3000,
  serviceUrl: process.env.SERVICE_URL || 'http://localhost:3000',
  authMode: process.env.AUTH_MODE || 'cas',
  devAdmin: {
    user: process.env.DEV_ADMIN_USER || 'admin',
    pass: process.env.DEV_ADMIN_PASS || 'admin123',
  },
  mysql: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'html_base',
  },
  session: {
    secret: process.env.SESSION_SECRET || 'dev-secret',
  },
  storage: {
    dir: path.resolve(process.env.STORAGE_DIR || './storage'),
    maxFileSize: 50 * 1024 * 1024,
    maxProjectSize: 200 * 1024 * 1024,
    maxFileCount: 500,
  },
  review: {
    mode: process.env.REVIEW_MODE || 'standard',
  },
  // 仅支持网页/文本类内容及其配套资源；与 public/js/upload.js 的 ALLOWED_EXTENSIONS 保持一致
  allowedExtensions: new Set([
    '.html', '.htm', '.md', '.txt', '.csv', '.json', '.xml', '.svg',
    '.css', '.js', '.mjs', '.map', '.wasm',
    '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.avif',
    '.woff', '.woff2', '.ttf', '.eot', '.otf',
  ]),
  blockedExtensions: new Set([
    '.exe', '.sh', '.bat', '.cmd', '.com', '.msi', '.scr',
    '.php', '.phtml', '.jsp', '.jspx', '.asp', '.aspx',
    '.py', '.rb', '.pl', '.cgi', '.dll', '.so',
  ]),
};
