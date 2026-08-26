/**
 * 前端轻量 i18n（中文 / 英文），需在其他脚本之前加载。
 *
 * - 语言协商链与服务端一致：cookie `lang` > 浏览器语言 > zh。
 * - HTML 默认内容为中文（zh 用户零闪烁）；切到 en 时由 applyStatic() 按
 *   data-i18n / data-i18n-title / data-i18n-placeholder 属性替换。
 * - 切换语言：写 cookie（前后端共享）后整页刷新，保证所有动态渲染一致。
 */
(function () {
  const SUPPORTED = ['zh', 'en'];
  const DEFAULT_LANG = 'zh';

  const MESSAGES = {
    zh: {
      // 页面框架
      'app.title': 'HTML-MD-Base · 团队静态资源托管',
      'header.tagline': '团队静态资源托管 · 拖入即分享',
      'header.logout': '退出',

      // 上传面板
      'upload.title': '上传资源',
      'upload.targetDir': '目标目录',
      'upload.rootDir': '📂 根目录',
      'upload.targetDirTitle': '上传将保存到当前目录',
      'upload.expiry': '有效期',
      'upload.expiry.forever': '永久',
      'upload.expiry.days': '{n} 天',
      'upload.visibility': '可见性',
      'vis.team': '团队可见',
      'vis.public': '公开访问',
      'vis.private': '仅自己',
      'upload.dropText': '拖拽文件 / 文件夹到此处',
      'upload.dropHint1': 'HTML · CSS · JS · 图片 · 字体 · Markdown',
      'upload.dropHint2': '单文件 ≤ 50MB，保留目录结构',
      'upload.note1': '支持 html / md / txt 等网页与文本文件（含配套 css、js、图片、字体）。',
      'upload.note2': 'pdf、Office 文档、压缩包、音视频等可直接发送的文件不支持。',
      'upload.selectBtn': '点击选择文件',
      'upload.uploading': '上传中...',
      'upload.done': '完成',

      // 管理面板
      'search.placeholder': '搜索项目名称...',
      'list.title': '我的上传',
      'list.newDir': '新建目录',
      'list.copyAll': '复制所选地址',
      'list.deleteAll': '删除所选',
      'table.name': '名称',
      'table.size': '大小',
      'table.views': '访问',
      'table.time': '时间',
      'table.actions': '操作',
      'empty.title': '还没有上传任何文件',
      'empty.hint': '把文件拖到左侧区域，马上生成分享链接',

      // 分享弹窗
      'share.title': '分享',
      'share.titleWithName': '分享 · {name}',
      'share.close': '关闭',
      'share.copy': '复制',
      'share.visibility': '可见性',
      'share.expiry': '有效期',
      'share.newProject': '新上传的项目',

      // 新建目录弹窗
      'dirModal.title': '新建目录',
      'dirModal.placeholder': '输入目录名称',
      'dirModal.create': '创建',
      'common.cancel': '取消',

      // 确认弹窗
      'confirm.deleteTitle': '确定要删除吗？',
      'confirm.delete': '确定删除',

      // 有效期
      'expiry.foreverValid': '永久有效',
      'expiry.expired': '已过期',
      'expiry.daysLeft': '{n} 天后过期',
      'expiry.soonTag': '{n}天后过期',
      'expiry.daysTag': '{n}天',

      // 时间
      'time.justNow': '刚刚',
      'time.minutesAgo': '{n} 分钟前',
      'time.hoursAgo': '{n} 小时前',
      'time.daysAgo': '{n} 天前',

      // 状态徽标
      'review.pending': '审查中',
      'review.blocked': '已拦截',
      'vis.team.desc': '团队可见（需登录）',
      'vis.public.desc': '公开访问（免登录）',
      'vis.private.desc': '仅自己可见',
      'fileMeta.fileCount': '{n} 个文件',

      // 面包屑 / 目录
      'breadcrumb.root': '🏠 根目录',
      'breadcrumb.searchResults': '🔍 搜索结果（全部目录）',
      'target.saveToPrefix': '上传将保存到：',
      'target.rootName': '根目录',
      'action.edit': '编辑',
      'action.delete': '删除',
      'action.deleteDir': '删除目录',

      // 批量操作
      'batch.copyN': '复制所选地址 ({n})',
      'batch.deleteN': '删除所选 ({n})',

      // 确认文案
      'confirm.deleteProject': '确定要删除这个项目吗？删除后不可恢复。',
      'confirm.deleteDir': '确定要删除目录「{name}」吗？其中的子目录和项目将一并删除。',
      'confirm.batchDelete': '确定要删除选中的 {n} 个项目吗？',

      // toast
      'toast.linkCopied': '链接已复制',
      'toast.setVis': '已设为 {label}',
      'toast.setExpireForever': '已设为永久有效',
      'toast.setExpireDays': '已设为 {n} 天后过期',
      'toast.loadFailed': '加载失败',
      'toast.deleted': '已删除',
      'toast.dirDeleted': '已删除 {dirs} 个目录、{projects} 个项目',
      'toast.copiedN': '已复制 {n} 个访问地址',
      'toast.batchDeleted': '已删除 {n} 个项目',
      'toast.dirNameRequired': '请输入目录名称',
      'toast.dirCreated': '目录已创建',
      'toast.skippedN': '已跳过 {n} 个不支持的文件',
      'toast.noSupported': '没有支持的文件类型',
      'toast.uploadBlocked': '上传完成，但未通过安全审查',
      'toast.uploadSuccess': '上传成功',

      // api.js fallback
      'api.uploadFailed': '上传失败',
      'api.networkError': '网络错误',
      'api.listFailed': '获取列表失败',
      'api.dirsFailed': '获取目录失败',
      'api.createDirFailed': '创建目录失败',
      'api.deleteDirFailed': '删除目录失败',
      'api.searchFailed': '搜索失败',
      'api.setTagsFailed': '设置标签失败',
      'api.setExpiresFailed': '修改有效期失败',
      'api.setVisibilityFailed': '修改可见性失败',
      'api.deleteFailed': '删除失败',
      'api.batchDeleteFailed': '批量删除失败',
    },

    en: {
      // Page frame
      'app.title': 'HTML-MD-Base · Team Static Hosting',
      'header.tagline': 'Team static hosting · Drag & drop to share',
      'header.logout': 'Sign out',

      // Upload panel
      'upload.title': 'Upload',
      'upload.targetDir': 'Destination',
      'upload.rootDir': '📂 Root',
      'upload.targetDirTitle': 'Uploads will be saved to the current folder',
      'upload.expiry': 'Expiry',
      'upload.expiry.forever': 'Never',
      'upload.expiry.days': '{n} day | {n} days',
      'upload.visibility': 'Visibility',
      'vis.team': 'Team',
      'vis.public': 'Public',
      'vis.private': 'Private',
      'upload.dropText': 'Drag files / folders here',
      'upload.dropHint1': 'HTML · CSS · JS · Images · Fonts · Markdown',
      'upload.dropHint2': 'Max 50MB per file, folder structure preserved',
      'upload.note1': 'Supports web & text files such as html / md / txt (with css, js, images, fonts).',
      'upload.note2': 'PDF, Office documents, archives and media files that can be sent directly are not supported.',
      'upload.selectBtn': 'Select files',
      'upload.uploading': 'Uploading...',
      'upload.done': 'Done',

      // Manage panel
      'search.placeholder': 'Search projects...',
      'list.title': 'My uploads',
      'list.newDir': 'New folder',
      'list.copyAll': 'Copy links',
      'list.deleteAll': 'Delete',
      'table.name': 'Name',
      'table.size': 'Size',
      'table.views': 'Views',
      'table.time': 'Time',
      'table.actions': 'Actions',
      'empty.title': 'Nothing uploaded yet',
      'empty.hint': 'Drop files into the left panel to get a share link instantly',

      // Share modal
      'share.title': 'Share',
      'share.titleWithName': 'Share · {name}',
      'share.close': 'Close',
      'share.copy': 'Copy',
      'share.visibility': 'Visibility',
      'share.expiry': 'Expiry',
      'share.newProject': 'New upload',

      // New folder modal
      'dirModal.title': 'New folder',
      'dirModal.placeholder': 'Enter folder name',
      'dirModal.create': 'Create',
      'common.cancel': 'Cancel',

      // Confirm modal
      'confirm.deleteTitle': 'Are you sure you want to delete?',
      'confirm.delete': 'Delete',

      // Expiry
      'expiry.foreverValid': 'Never expires',
      'expiry.expired': 'Expired',
      'expiry.daysLeft': 'Expires in {n} days',
      'expiry.soonTag': '{n}d left',
      'expiry.daysTag': '{n}d',

      // Time
      'time.justNow': 'Just now',
      'time.minutesAgo': '{n} min ago',
      'time.hoursAgo': '{n} hr ago',
      'time.daysAgo': '{n} d ago',

      // Status badges
      'review.pending': 'In review',
      'review.blocked': 'Blocked',
      'vis.team.desc': 'Team only (login required)',
      'vis.public.desc': 'Public (no login)',
      'vis.private.desc': 'Only me',
      'fileMeta.fileCount': '{n} file | {n} files',

      // Breadcrumb / folders
      'breadcrumb.root': '🏠 Root',
      'breadcrumb.searchResults': '🔍 Search results (all folders)',
      'target.saveToPrefix': 'Uploads will be saved to: ',
      'target.rootName': 'Root',
      'action.edit': 'Edit',
      'action.delete': 'Delete',
      'action.deleteDir': 'Delete folder',

      // Bulk actions
      'batch.copyN': 'Copy links ({n})',
      'batch.deleteN': 'Delete ({n})',

      // Confirmations
      'confirm.deleteProject': 'Delete this project? This cannot be undone.',
      'confirm.deleteDir': 'Delete folder "{name}"? Its subfolders and projects will be deleted as well.',
      'confirm.batchDelete': 'Delete {n} selected projects?',

      // Toasts
      'toast.linkCopied': 'Link copied',
      'toast.setVis': 'Set to {label}',
      'toast.setExpireForever': 'Set to never expire',
      'toast.setExpireDays': 'Expires in {n} days',
      'toast.loadFailed': 'Failed to load',
      'toast.deleted': 'Deleted',
      'toast.dirDeleted': 'Deleted {dirs} folders and {projects} projects',
      'toast.copiedN': 'Copied {n} links',
      'toast.batchDeleted': 'Deleted {n} projects',
      'toast.dirNameRequired': 'Please enter a folder name',
      'toast.dirCreated': 'Folder created',
      'toast.skippedN': 'Skipped {n} unsupported files',
      'toast.noSupported': 'No supported file types',
      'toast.uploadBlocked': 'Uploaded, but blocked by the security review',
      'toast.uploadSuccess': 'Uploaded successfully',

      // api.js fallbacks
      'api.uploadFailed': 'Upload failed',
      'api.networkError': 'Network error',
      'api.listFailed': 'Failed to load the list',
      'api.dirsFailed': 'Failed to load folders',
      'api.createDirFailed': 'Failed to create the folder',
      'api.deleteDirFailed': 'Failed to delete the folder',
      'api.searchFailed': 'Search failed',
      'api.setTagsFailed': 'Failed to set tags',
      'api.setExpiresFailed': 'Failed to update expiry',
      'api.setVisibilityFailed': 'Failed to update visibility',
      'api.deleteFailed': 'Delete failed',
      'api.batchDeleteFailed': 'Batch delete failed',
    },
  };

  // 英文复数形式的简易处理：'{n} day | {n} days' 按 n 是否为 1 取左/右侧
  function pickPlural(text, params) {
    if (params && typeof params.n === 'number' && text.includes(' | ')) {
      const [one, other] = text.split(' | ');
      text = params.n === 1 ? one : other;
    }
    return text;
  }

  function getLang() {
    const m = document.cookie.match(/(?:^|;\s*)lang=(zh|en)(?:;|$)/);
    if (m) return m[1];
    const nav = (navigator.language || '').toLowerCase();
    return nav.startsWith('zh') ? 'zh' : (nav.startsWith('en') ? 'en' : DEFAULT_LANG);
  }

  function t(key, params) {
    let text = (MESSAGES[I18N.lang] && MESSAGES[I18N.lang][key]) || MESSAGES[DEFAULT_LANG][key] || key;
    text = pickPlural(text, params);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        text = text.split(`{${k}}`).join(String(v));
      }
    }
    return text;
  }

  /** 按属性把静态 HTML 文案替换为当前语言（默认中文内容仅 en 时被覆盖）。
   *  支持 data-i18n（textContent）、data-i18n-title、data-i18n-placeholder；
   *  可搭配 data-i18n-n 提供插值参数 {n}（如有效期档位「{n} 天」）。 */
  function applyStatic() {
    document.documentElement.lang = I18N.lang === 'en' ? 'en' : 'zh-CN';
    document.title = t('app.title');
    const paramsOf = (el) => el.dataset.i18nN !== undefined ? { n: Number(el.dataset.i18nN) } : undefined;
    document.querySelectorAll('[data-i18n]').forEach(el => {
      el.textContent = t(el.dataset.i18n, paramsOf(el));
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
      el.title = t(el.dataset.i18nTitle, paramsOf(el));
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      el.placeholder = t(el.dataset.i18nPlaceholder, paramsOf(el));
    });
  }

  /** 切换语言：写 cookie（前后端共享）后刷新页面 */
  function setLang(lang) {
    if (!SUPPORTED.includes(lang) || lang === I18N.lang) return;
    document.cookie = `lang=${lang}; path=/; max-age=31536000; samesite=lax`;
    window.location.reload();
  }

  const I18N = { lang: getLang(), t, applyStatic, setLang, SUPPORTED };
  window.I18N = I18N;

  // DOM 就绪后立即应用静态文案（脚本置于 body 尾部时 DOM 已可用）
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyStatic);
  } else {
    applyStatic();
  }
})();
