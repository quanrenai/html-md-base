const express = require('express');
const session = require('express-session');
const path = require('path');
const config = require('./config');
const securityHeaders = require('./middleware/securityHeaders');
const { getLang, t } = require('./i18n');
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
  const lang = getLang(req);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: t(lang, 'upload.fileTooLarge') });
  }
  if (err.code === 'LIMIT_FILE_COUNT') {
    return res.status(400).json({ error: t(lang, 'upload.tooManyFiles') });
  }
  if (err.message && err.message.includes('不允许的文件类型')) {
    return res.status(400).json({ error: err.message });
  }
  console.error('Unhandled error:', err);
  res.status(500).json({ error: t(lang, 'common.internalError') });
});

app.listen(config.port, () => {
  console.log(`HTML-MD-Base running at http://localhost:${config.port}`);
  console.log(`Review mode: ${config.review.mode}`);
  startExpirationTimer();
});
