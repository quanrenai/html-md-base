const express = require('express');
const session = require('express-session');
const path = require('path');
const config = require('./config');
const securityHeaders = require('./middleware/securityHeaders');
const { startExpirationTimer } = require('./services/expirationService');

const authRoutes = require('./routes/auth');
const projectRoutes = require('./routes/projects');
const dirRoutes = require('./routes/dirs');
const serveRoutes = require('./routes/serve');

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
  secret: config.session.secret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: 'lax',
  },
}));

app.use(securityHeaders);
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/dirs', dirRoutes);
app.use('/', serveRoutes);

app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: '文件大小超过 50MB 限制' });
  }
  if (err.code === 'LIMIT_FILE_COUNT') {
    return res.status(400).json({ error: '文件数量超过 500 个限制' });
  }
  if (err.message && err.message.includes('不允许的文件类型')) {
    return res.status(400).json({ error: err.message });
  }
  console.error('Unhandled error:', err);
  res.status(500).json({ error: '服务器内部错误' });
});

app.listen(config.port, () => {
  console.log(`HTML-Base running at http://localhost:${config.port}`);
  console.log(`Review mode: ${config.review.mode}`);
  startExpirationTimer();
});
