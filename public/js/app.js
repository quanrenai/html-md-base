(function () {
  const { t } = I18N;
  const $ = (sel) => document.querySelector(sel);
  const dropZone = $('#dropZone');
  const fileInput = $('#fileInput');
  const selectBtn = $('#selectBtn');
  const expireSelect = $('#expireSelect');
  const visibilitySelect = $('#visibilitySelect');
  const uploadProgress = $('#uploadProgress');
  const progressFill = $('#progressFill');
  const progressText = $('#progressText');
  const fileListBody = $('#fileListBody');
  const emptyState = $('#emptyState');
  const checkAll = $('#checkAll');
  const batchDeleteBtn = $('#batchDeleteBtn');
  const batchDeleteLabel = $('#batchDeleteLabel');
  const copyAllBtn = $('#copyAllBtn');
  const copyAllLabel = $('#copyAllLabel');
  const newDirBtn = $('#newDirBtn');
  const projectCount = $('#projectCount');
  const usernameEl = $('#username');
  const logoutBtn = $('#logoutBtn');
  const toast = $('#toast');
  const searchInput = $('#searchInput');
  const tagFilters = $('#tagFilters');
  const breadcrumb = $('#breadcrumb');
  const targetDirPath = $('#targetDirPath');
  const langSwitch = $('#langSwitch');

  // 分享面板
  const urlModal = $('#urlModal');
  const urlInput = $('#urlInput');
  const urlCopyBtn = $('#urlCopyBtn');
  const urlModalClose = $('#urlModalClose');
  const shareTitle = $('#shareTitle');
  const shareStatus = $('#shareStatus');
  const visSegmented = $('#visSegmented');
  const expireSegmented = $('#expireSegmented');

  // 新建目录弹窗
  const dirModal = $('#dirModal');
  const dirNameInput = $('#dirNameInput');
  const dirCancel = $('#dirCancel');
  const dirCreate = $('#dirCreate');

  // 确认弹窗
  const confirmModal = $('#confirmModal');
  const confirmText = $('#confirmText');
  const confirmCancel = $('#confirmCancel');
  const confirmOk = $('#confirmOk');

  let confirmResolve = null;
  let activeTag = '';
  let searchTimer = null;

  // 目录状态
  let currentDirId = null;   // null = 根目录
  let currentPath = [];      // [{id,name}]
  let currentDirs = [];      // 当前目录的子目录
  let currentProjects = [];  // 当前视图的项目
  let shareProject = null;

  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2500);
  }
  function showConfirm(msg) {
    return new Promise((resolve) => {
      confirmResolve = resolve;
      confirmText.textContent = msg;
      confirmModal.hidden = false;
    });
  }
  confirmCancel.onclick = () => { confirmModal.hidden = true; confirmResolve?.(false); };
  confirmOk.onclick = () => { confirmModal.hidden = true; confirmResolve?.(true); };
  confirmModal.onclick = (e) => { if (e.target === confirmModal) { confirmModal.hidden = true; confirmResolve?.(false); } };

  // ===== 分享面板 =====
  function expiryText(expiresAt) {
    if (!expiresAt) return t('expiry.foreverValid');
    const days = Math.ceil((new Date(expiresAt) - Date.now()) / 86400000);
    if (days <= 0) return t('expiry.expired');
    return t('expiry.daysLeft', { n: days });
  }
  // 将过期时间反查为预设档位（1/7/30/90），用于分段控件回显选中态
  function expiryPreset(expiresAt) {
    if (!expiresAt) return '';
    const days = Math.ceil((new Date(expiresAt) - Date.now()) / 86400000);
    return [1, 7, 30, 90].includes(days) ? String(days) : '__none__';
  }
  function refreshShareStatus() {
    if (!shareProject) return;
    const vis = visLabel(shareProject.visibility);
    shareStatus.textContent = `${vis} · ${expiryText(shareProject.expires_at)}`;
  }
  function markSeg(container, key, value) {
    [...container.children].forEach(btn => {
      btn.classList.toggle('active', String(btn.dataset[key]) === String(value));
    });
  }
  function openSharePanel(project) {
    shareProject = project;
    shareTitle.textContent = t('share.titleWithName', { name: displayName(project) });
    urlInput.value = projectUrl(project.short_id);
    markSeg(visSegmented, 'vis', project.visibility);
    markSeg(expireSegmented, 'exp', expiryPreset(project.expires_at));
    refreshShareStatus();
    urlModal.hidden = false;
    urlInput.focus();
    urlInput.select();
  }
  function closeSharePanel() { urlModal.hidden = true; shareProject = null; }
  urlModalClose.onclick = closeSharePanel;
  urlModal.onclick = (e) => { if (e.target === urlModal) closeSharePanel(); };
  urlCopyBtn.onclick = async () => { await navigator.clipboard.writeText(urlInput.value); showToast(t('toast.linkCopied')); };

  visSegmented.addEventListener('click', async (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn || !shareProject || btn.dataset.vis === shareProject.visibility) return;
    const vis = btn.dataset.vis;
    try {
      await api.setVisibility(shareProject.id, vis);
      shareProject.visibility = vis;
      markSeg(visSegmented, 'vis', vis);
      refreshShareStatus();
      showToast(t('toast.setVis', { label: visLabel(vis) }));
      loadView();
    } catch (err) { showToast(err.message); }
  });
  expireSegmented.addEventListener('click', async (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn || !shareProject) return;
    const exp = btn.dataset.exp;
    try {
      const result = await api.setExpires(shareProject.id, exp === '' ? null : exp);
      shareProject.expires_at = result.expiresAt;
      markSeg(expireSegmented, 'exp', exp);
      refreshShareStatus();
      showToast(exp === '' ? t('toast.setExpireForever') : t('toast.setExpireDays', { n: Number(exp) }));
      loadView();
    } catch (err) { showToast(err.message); }
  });

  // ===== 格式化 =====
  function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
  }
  function formatTime(dateStr) {
    const diff = Date.now() - new Date(dateStr).getTime();
    const min = Math.floor(diff / 60000);
    if (min < 1) return t('time.justNow');
    if (min < 60) return t('time.minutesAgo', { n: min });
    const hr = Math.floor(min / 60);
    if (hr < 24) return t('time.hoursAgo', { n: hr });
    const day = Math.floor(hr / 24);
    if (day < 30) return t('time.daysAgo', { n: day });
    return new Date(dateStr).toLocaleDateString(I18N.lang === 'en' ? 'en-US' : 'zh-CN');
  }
  function formatExpiry(expiresAt) {
    if (!expiresAt) return '';
    const days = Math.ceil((new Date(expiresAt) - Date.now()) / 86400000);
    if (days <= 0) return `<span class="expire-tag expired">${t('expiry.expired')}</span>`;
    if (days <= 3) return `<span class="expire-tag soon">${t('expiry.soonTag', { n: days })}</span>`;
    return `<span class="expire-tag">${t('expiry.daysTag', { n: days })}</span>`;
  }
  function reviewBadge(status) {
    if (status === 'passed') return '';  // 已通过不显示，节省空间
    const m = { pending: ['status-pending', t('review.pending')], blocked: ['status-blocked', t('review.blocked')] };
    const [cls, label] = m[status] || m.pending;
    return `<span class="status-badge ${cls}"><span class="status-dot"></span>${label}</span>`;
  }
  // 可见性徽标：文案从词典取（cls 仅作样式类名），未知值回退 team
  const VIS_CLS = { team: 'vis-team', public: 'vis-public', private: 'vis-private' };
  function visKey(v) { return VIS_CLS[v] ? v : 'team'; }
  function visLabel(v) { return t('vis.' + visKey(v)); }
  function visibilityBadge(v) {
    return `<span class="vis-badge ${VIS_CLS[visKey(v)]}" title="${t('vis.' + visKey(v) + '.desc')}">${visLabel(v)}</span>`;
  }

  // ===== 文件类型图标（OS 风格大图标）=====
  function isFolder(p) {
    return p.file_count > 1 || (p.first_file || '').includes('/');
  }
  function projectExt(p) {
    const src = p.first_file || p.entry_file || '';
    const i = src.lastIndexOf('.');
    return i >= 0 ? src.slice(i + 1).toLowerCase() : '';
  }
  // 单文件显示带扩展名的完整文件名；文件夹显示目录名
  function displayName(p) {
    if (isFolder(p)) return p.name;
    const src = p.first_file || p.entry_file || '';
    return src ? src.split('/').pop() : p.name;
  }
  const EXT_ICON = {
    html: { label: 'HTML', light: '#fbe3d0', corner: '#e8864a', dark: '#b3541e' },
    htm:  { label: 'HTML', light: '#fbe3d0', corner: '#e8864a', dark: '#b3541e' },
    md:   { label: 'MD',   light: '#dbe7fb', corner: '#5b8def', dark: '#2f5fc4' },
    txt:  { label: 'TXT',  light: '#ece5d8', corner: '#a89a86', dark: '#6e6152' },
    css:  { label: 'CSS',  light: '#d8e8f9', corner: '#4a90d9', dark: '#2c6cab' },
    js:   { label: 'JS',   light: '#faeec6', corner: '#e8b83c', dark: '#a37416' },
    mjs:  { label: 'JS',   light: '#faeec6', corner: '#e8b83c', dark: '#a37416' },
    json: { label: 'JSON', light: '#d9f0e2', corner: '#5cb98a', dark: '#2e8e63' },
    svg:  { label: 'SVG',  light: '#d9f0e2', corner: '#5cb98a', dark: '#2e8e63' },
    png:  { label: 'PNG',  light: '#d9f0e2', corner: '#5cb98a', dark: '#2e8e63' },
    jpg:  { label: 'JPG',  light: '#d9f0e2', corner: '#5cb98a', dark: '#2e8e63' },
    jpeg: { label: 'JPEG', light: '#d9f0e2', corner: '#5cb98a', dark: '#2e8e63' },
    gif:  { label: 'GIF',  light: '#d9f0e2', corner: '#5cb98a', dark: '#2e8e63' },
    webp: { label: 'WEBP', light: '#d9f0e2', corner: '#5cb98a', dark: '#2e8e63' },
    ico:  { label: 'ICO',  light: '#d9f0e2', corner: '#5cb98a', dark: '#2e8e63' },
    avif: { label: 'AVIF', light: '#d9f0e2', corner: '#5cb98a', dark: '#2e8e63' },
    woff: { label: 'FONT', light: '#e8def5', corner: '#9a7fd1', dark: '#6a4fb3' },
    woff2:{ label: 'FONT', light: '#e8def5', corner: '#9a7fd1', dark: '#6a4fb3' },
    ttf:  { label: 'FONT', light: '#e8def5', corner: '#9a7fd1', dark: '#6a4fb3' },
    eot:  { label: 'FONT', light: '#e8def5', corner: '#9a7fd1', dark: '#6a4fb3' },
    otf:  { label: 'FONT', light: '#e8def5', corner: '#9a7fd1', dark: '#6a4fb3' },
    _default: { label: 'FILE', light: '#ece5d8', corner: '#a89a86', dark: '#6e6152' },
  };
  function docIcon(label, light, corner, dark) {
    const fs = label.length > 3 ? 6.5 : 8;
    return `<svg class="file-doc" width="32" height="38" viewBox="0 0 32 38" aria-hidden="true">
      <path d="M4 5.5 Q4 3 6.5 3 H20 L28 11.5 V32.5 Q28 35 25.5 35 H6.5 Q4 35 4 32.5 Z" fill="${light}"/>
      <path d="M20 3 L28 11.5 H22 Q20 11.5 20 9.5 Z" fill="${corner}"/>
      <text x="16" y="26.5" text-anchor="middle" font-size="${fs}" font-weight="900" fill="${dark}">${label}</text>
    </svg>`;
  }
  function folderIcon() {
    return `<svg class="file-folder" width="38" height="33" viewBox="0 0 38 33" aria-hidden="true">
      <path d="M3 8 Q3 5 6 5 H14 L17.5 9 H32 Q35 9 35 12 V27 Q35 30 32 30 H6 Q3 30 3 27 Z" fill="#d9a52e"/>
      <path d="M3 13.5 Q3 11.5 5 11.5 H33 Q35 11.5 35 13.5 V27 Q35 30 32 30 H6 Q3 30 3 27 Z" fill="#f3cd6b"/>
    </svg>`;
  }
  function fileIcon(p) {
    if (isFolder(p)) return folderIcon();
    const ext = projectExt(p);
    const t = EXT_ICON[ext] || EXT_ICON._default;
    return docIcon(t.label, t.light, t.corner, t.dark);
  }
  function versionBadge(ver) { return ver > 1 ? `<span class="version-badge">v${ver}</span>` : ''; }
  function tagsHtml(tags) {
    if (!tags || !tags.length) return '';
    return tags.map(t => `<span class="tag-chip">${escapeHtml(t)}</span>`).join('');
  }
  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }
  function projectUrl(shortId) { return `${location.origin}/s/${shortId}`; }

  // ===== 数据加载 =====
  async function initUser() {
    try {
      const data = await api.getMe();
      usernameEl.textContent = data.user.username;
    } catch { window.location.href = '/auth/login'; }
  }
  async function loadTags() {
    const { tags } = await api.getTags();
    tagFilters.innerHTML = tags.map(t =>
      `<button class="tag-filter-btn ${activeTag === t.name ? 'active' : ''}" data-tag="${escapeHtml(t.name)}">${escapeHtml(t.name)} (${t.count})</button>`
    ).join('');
  }

  function isSearching() {
    return !!(searchInput.value.trim() || activeTag);
  }

  async function loadView() {
    try {
      if (isSearching()) {
        const projects = (await api.searchProjects(searchInput.value.trim(), activeTag)).projects;
        currentProjects = projects;
        currentDirs = [];
        renderBreadcrumb(true);
        renderList(projects, []);
      } else {
        const [dirsRes, projRes, pathRes] = await Promise.all([
          api.listDirs(currentDirId),
          api.listProjects(currentDirId),
          api.getDirPath(currentDirId),
        ]);
        currentDirs = dirsRes.dirs;
        currentProjects = projRes.projects;
        currentPath = pathRes.path;
        renderBreadcrumb(false);
        renderList(currentProjects, currentDirs);
      }
      updateTargetDir();
    } catch { showToast(t('toast.loadFailed')); }
  }

  function updateTargetDir() {
    const pathText = currentPath.length
      ? currentPath.map(p => p.name).join(' / ')
      : t('target.rootName');
    targetDirPath.textContent = currentPath.length ? '📂 ' + pathText : t('upload.rootDir');
    targetDirPath.title = t('target.saveToPrefix') + pathText;
  }

  function renderBreadcrumb(searching) {
    if (searching) {
      breadcrumb.innerHTML = `<span class="crumb current">${t('breadcrumb.searchResults')}</span>`;
      return;
    }
    let html = `<button class="crumb ${currentPath.length === 0 ? 'current' : ''}" data-dir-id="">${t('breadcrumb.root')}</button>`;
    currentPath.forEach((seg, i) => {
      const isCurrent = i === currentPath.length - 1;
      html += `<span class="crumb-sep">/</span>`;
      html += `<button class="crumb ${isCurrent ? 'current' : ''}" data-dir-id="${seg.id}">${escapeHtml(seg.name)}</button>`;
    });
    breadcrumb.innerHTML = html;
  }

  breadcrumb.addEventListener('click', (e) => {
    const btn = e.target.closest('.crumb');
    if (!btn || btn.classList.contains('current')) return;
    currentDirId = btn.dataset.dirId === '' ? null : +btn.dataset.dirId;
    searchInput.value = '';
    activeTag = '';
    loadTags();
    loadView();
  });

  function dirRowHtml(dir, i) {
    return `
      <tr class="dir-row" style="animation-delay:${Math.min(i, 12) * 35}ms">
        <td class="col-check"></td>
        <td class="col-name">
          <div class="name-cell">
            <div class="file-icon">${folderIcon()}</div>
            <div class="name-text">
              <div class="name-row">
                <a class="file-name dir-link" data-dir-id="${dir.id}">${escapeHtml(dir.name)}</a>
              </div>
            </div>
          </div>
        </td>
        <td class="col-size">—</td>
        <td class="col-views"></td>
        <td class="col-time">${formatTime(dir.created_at)}</td>
        <td class="col-actions">
          <div class="actions-cell">
            <button class="btn-icon danger" title="${t('action.deleteDir')}" data-action="deldir" data-id="${dir.id}" data-name="${escapeHtml(dir.name)}">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </td>
      </tr>`;
  }

  function projectRowHtml(p, i) {
    const blocked = p.review_status === 'blocked';
    const url = projectUrl(p.short_id);
    const countHtml = isFolder(p) ? `<span>${t('fileMeta.fileCount', { n: p.file_count })}</span>` : '';
    return `
      <tr style="animation-delay:${Math.min(i, 12) * 35}ms">
        <td class="col-check"><input type="checkbox" class="row-check" data-id="${p.id}" data-short-id="${p.short_id}"></td>
        <td class="col-name">
          <div class="name-cell">
            <div class="file-icon">${fileIcon(p)}</div>
            <div class="name-text">
              <div class="name-row">
                <a class="file-name" href="${blocked ? 'javascript:void(0)' : url}" ${blocked ? '' : 'target="_blank"'}>${escapeHtml(displayName(p))}</a>
                ${visibilityBadge(p.visibility)}
                ${formatExpiry(p.expires_at)}
                ${versionBadge(p.current_version)}
              </div>
              <div class="file-meta">
                ${countHtml}
                ${reviewBadge(p.review_status)}
                ${tagsHtml(p.tags)}
              </div>
            </div>
          </div>
        </td>
        <td class="col-size">${formatSize(p.total_size)}</td>
        <td class="col-views"><span class="views-count">${p.access_count || 0}</span></td>
        <td class="col-time">${formatTime(p.created_at)}</td>
        <td class="col-actions">
          <div class="actions-cell">
            <button class="btn-link" data-action="url" data-short-id="${p.short_id}" data-vis="${p.visibility}">${t('action.edit')}</button>
            <button class="btn-icon danger" title="${t('action.delete')}" data-action="delete" data-id="${p.id}">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </td>
      </tr>`;
  }

  function renderList(projects, dirs) {
    fileListBody.innerHTML = '';
    projectCount.textContent = projects.length;
    const hasContent = projects.length > 0 || dirs.length > 0;
    emptyState.hidden = hasContent;
    document.querySelector('.table-wrap').style.display = hasContent ? '' : 'none';

    let html = '';
    dirs.forEach((d, i) => { html += dirRowHtml(d, i); });
    projects.forEach((p, i) => { html += projectRowHtml(p, i + dirs.length); });
    fileListBody.innerHTML = html;

    checkAll.checked = false;
    updateBatchUI();
  }

  // ===== 多选 =====
  function getChecked() {
    return [...document.querySelectorAll('.row-check:checked')].map(el => ({ id: +el.dataset.id, shortId: el.dataset.shortId }));
  }
  function updateBatchUI() {
    const n = getChecked().length;
    copyAllBtn.hidden = n === 0;
    batchDeleteBtn.hidden = n === 0;
    if (n > 0) {
      copyAllLabel.textContent = t('batch.copyN', { n });
      batchDeleteLabel.textContent = t('batch.deleteN', { n });
    }
  }
  fileListBody.addEventListener('change', (e) => {
    if (e.target.classList.contains('row-check')) {
      updateBatchUI();
      const all = document.querySelectorAll('.row-check');
      checkAll.checked = all.length > 0 && [...all].every(c => c.checked);
    }
  });
  checkAll.addEventListener('change', () => {
    document.querySelectorAll('.row-check').forEach(c => c.checked = checkAll.checked);
    updateBatchUI();
  });

  // ===== 行操作 =====
  fileListBody.addEventListener('click', async (e) => {
    // 进入子目录
    const dirLink = e.target.closest('.dir-link');
    if (dirLink) {
      currentDirId = +dirLink.dataset.dirId;
      loadView();
      return;
    }

    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === 'url') {
      const proj = currentProjects.find(p => p.short_id === btn.dataset.shortId);
      if (proj) openSharePanel(proj);
    }
    if (action === 'delete') {
      if (!await showConfirm(t('confirm.deleteProject'))) return;
      try {
        await api.deleteProject(+btn.dataset.id);
        showToast(t('toast.deleted'));
        loadView();
      } catch (err) { showToast(err.message); }
    }
    if (action === 'deldir') {
      if (!await showConfirm(t('confirm.deleteDir', { name: btn.dataset.name }))) return;
      try {
        const result = await api.deleteDir(+btn.dataset.id);
        showToast(t('toast.dirDeleted', { dirs: result.deletedDirs, projects: result.deletedProjects }));
        loadView();
        loadTags();
      } catch (err) { showToast(err.message); }
    }
  });

  copyAllBtn.addEventListener('click', async () => {
    const checked = getChecked();
    if (!checked.length) return;
    const urls = checked.map(c => projectUrl(c.shortId)).join('\n');
    await navigator.clipboard.writeText(urls);
    showToast(t('toast.copiedN', { n: checked.length }));
  });
  batchDeleteBtn.addEventListener('click', async () => {
    const ids = getChecked().map(c => c.id);
    if (!ids.length) return;
    if (!await showConfirm(t('confirm.batchDelete', { n: ids.length }))) return;
    try {
      await api.batchDelete(ids);
      showToast(t('toast.batchDeleted', { n: ids.length }));
      checkAll.checked = false;
      loadView();
    } catch (err) { showToast(err.message); }
  });

  // ===== 搜索 + 标签 =====
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadView, 300);
  });
  tagFilters.addEventListener('click', (e) => {
    const btn = e.target.closest('.tag-filter-btn');
    if (!btn) return;
    activeTag = activeTag === btn.dataset.tag ? '' : btn.dataset.tag;
    loadTags();
    loadView();
  });

  // ===== 新建目录 =====
  function openDirModal() {
    dirNameInput.value = '';
    dirModal.hidden = false;
    setTimeout(() => dirNameInput.focus(), 50);
  }
  function closeDirModal() { dirModal.hidden = true; }
  newDirBtn.onclick = openDirModal;
  dirCancel.onclick = closeDirModal;
  dirModal.onclick = (e) => { if (e.target === dirModal) closeDirModal(); };
  async function submitNewDir() {
    const name = dirNameInput.value.trim();
    if (!name) { showToast(t('toast.dirNameRequired')); return; }
    try {
      await api.createDir(name, currentDirId);
      closeDirModal();
      showToast(t('toast.dirCreated'));
      loadView();
    } catch (err) { showToast(err.message); }
  }
  dirCreate.onclick = submitNewDir;
  dirNameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitNewDir(); });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!urlModal.hidden) closeSharePanel();
    else if (!dirModal.hidden) closeDirModal();
  });

  // ===== 上传 =====
  async function handleUpload(rawFiles) {
    if (!rawFiles.length) return;

    // 文件类型过滤
    const { kept, skipped } = uploadManager.filterAllowed(rawFiles);
    if (skipped > 0) showToast(t('toast.skippedN', { n: skipped }));
    if (!kept.length) { showToast(t('toast.noSupported')); return; }

    uploadProgress.hidden = false;
    progressFill.style.width = '0%';
    progressText.textContent = t('upload.uploading');

    const formData = uploadManager.buildFormData(kept);
    if (expireSelect.value) formData.append('expiresIn', expireSelect.value);
    formData.append('visibility', visibilitySelect.value);
    if (currentDirId !== null) formData.append('dirId', currentDirId);

    try {
      const result = await api.uploadFiles(formData, (pct) => {
        progressFill.style.width = pct + '%';
        progressText.textContent = pct + '%';
      });
      progressText.textContent = t('upload.done');
      setTimeout(() => { uploadProgress.hidden = true; }, 600);

      if (result.reviewStatus === 'blocked') {
        showToast(t('toast.uploadBlocked'));
      } else {
        showToast(t('toast.uploadSuccess'));
        openSharePanel({
          id: result.projectId,
          short_id: result.shortId,
          name: t('share.newProject'),
          visibility: visibilitySelect.value,
          expires_at: result.expiresAt || null,
        });
      }
      loadView();
      loadTags();
    } catch (err) {
      uploadProgress.hidden = true;
      showToast(err.message);
    }
  }

  dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('drag-over'); });
  dropZone.addEventListener('dragleave', (e) => { e.preventDefault(); dropZone.classList.remove('drag-over'); });
  dropZone.addEventListener('drop', async (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    if (!e.dataTransfer.items?.length) return;
    handleUpload(await uploadManager.readEntries(e.dataTransfer.items));
  });
  dropZone.addEventListener('click', () => fileInput.click());
  selectBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    handleUpload([...fileInput.files].map(f => ({ file: f, relPath: f.name })));
    fileInput.value = '';
  });

  logoutBtn.addEventListener('click', async () => {
    const data = await api.logout();
    window.location.href = data.logoutUrl || '/auth/login';
  });

  // ===== 语言切换 =====
  [...langSwitch.querySelectorAll('.lang-btn')].forEach(btn => {
    btn.classList.toggle('active', btn.dataset.lang === I18N.lang);
    btn.addEventListener('click', () => I18N.setLang(btn.dataset.lang));
  });

  initUser();
  loadView();
  loadTags();
})();
