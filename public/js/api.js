const { t } = I18N;

const api = {
  async getMe() {
    const res = await fetch('/auth/me');
    if (!res.ok) throw new Error('Unauthorized');
    return res.json();
  },

  async logout() {
    const res = await fetch('/auth/logout', { method: 'POST' });
    return res.json();
  },

  async uploadFiles(formData, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/projects');
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText));
        else {
          try { reject(new Error(JSON.parse(xhr.responseText).error || t('api.uploadFailed'))); }
          catch { reject(new Error(t('api.uploadFailed'))); }
        }
      };
      xhr.onerror = () => reject(new Error(t('api.networkError')));
      xhr.send(formData);
    });
  },

  async listProjects(dirId = null) {
    const params = new URLSearchParams();
    if (dirId !== null && dirId !== undefined) params.set('dirId', dirId);
    const res = await fetch(`/api/projects?${params}`);
    if (!res.ok) throw new Error(t('api.listFailed'));
    return res.json();
  },

  async listDirs(parentId = null) {
    const params = new URLSearchParams();
    params.set('parentId', parentId === null || parentId === undefined ? '' : parentId);
    const res = await fetch(`/api/dirs?${params}`);
    if (!res.ok) throw new Error(t('api.dirsFailed'));
    return res.json();
  },

  async getDirPath(dirId = null) {
    const params = new URLSearchParams();
    params.set('id', dirId === null || dirId === undefined ? '' : dirId);
    const res = await fetch(`/api/dirs/path?${params}`);
    if (!res.ok) return { path: [] };
    return res.json();
  },

  async createDir(name, parentId = null) {
    const res = await fetch('/api/dirs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, parentId }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || t('api.createDirFailed'));
    }
    return res.json();
  },

  async deleteDir(id) {
    const res = await fetch(`/api/dirs/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(t('api.deleteDirFailed'));
    return res.json();
  },

  async searchProjects(q, tag) {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (tag) params.set('tag', tag);
    const res = await fetch(`/api/projects/search?${params}`);
    if (!res.ok) throw new Error(t('api.searchFailed'));
    return res.json();
  },

  async getTags() {
    const res = await fetch('/api/projects/tags');
    if (!res.ok) return { tags: [] };
    return res.json();
  },

  async setTags(projectId, tags) {
    const res = await fetch(`/api/projects/${projectId}/tags`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tags }),
    });
    if (!res.ok) throw new Error(t('api.setTagsFailed'));
    return res.json();
  },

  async setExpires(projectId, expiresIn) {
    const res = await fetch(`/api/projects/${projectId}/expires`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn }),
    });
    if (!res.ok) throw new Error(t('api.setExpiresFailed'));
    return res.json();
  },

  async setVisibility(projectId, visibility) {
    const res = await fetch(`/api/projects/${projectId}/visibility`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visibility }),
    });
    if (!res.ok) throw new Error(t('api.setVisibilityFailed'));
    return res.json();
  },

  async deleteProject(id) {
    const res = await fetch(`/api/projects/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(t('api.deleteFailed'));
    return res.json();
  },

  async batchDelete(ids) {
    const res = await fetch('/api/projects', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    if (!res.ok) throw new Error(t('api.batchDeleteFailed'));
    return res.json();
  },
};
