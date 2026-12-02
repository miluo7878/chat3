'use strict';

(function () {
  const IDENTITY_KEY = 'schoolchat.identity.v1';
  const ROOM_KEY = 'schoolchat.room.v1';
  const ADMIN_TOKEN_KEY = 'schoolchat.admin.v1';
  const AVATAR_COLORS = ['#4f8ff7', '#f2994a', '#e5677a', '#9b6bd6', '#2fb1a8', '#38a169', '#d4a017', '#7a8ff0'];
  const API_BASE = (
    String(window.CHAT_API_BASE || '').trim() ||
    (/\.github\.io$/i.test(window.location.hostname) ? 'https://37n6y5qrrkkw1qf2slc.traesite.cn' : '')
  ).replace(/\/+$/, '');

  function apiUrl(path) {
    return API_BASE + path;
  }

  function networkError() {
    if (window.location.protocol === 'file:') {
      return new Error('当前是直接打开的本地文件，浏览器会拦截网络请求。请通过 GitHub Pages 或本地服务器访问。');
    }
    const host = API_BASE ? API_BASE.replace(/^https?:\/\//i, '') : window.location.host;
    return new Error('无法连接聊天服务器（' + host + '），请检查网络后重试');
  }

  function mediaUrl(url) {
    if (!url) return '';
    if (/^https?:\/\//i.test(url)) return url;
    if (API_BASE && url.charAt(0) === '/') return API_BASE + url;
    return url;
  }

  const state = {
    code: null,
    userId: null,
    token: null,
    name: '',
    avatar: '',
    isOwner: false,
    ownerId: '',
    joinNotice: { enabled: false, text: '' },
    appearance: {
      bubbleMine: '#cdf3d9',
      frameColor: '#e3ece6',
      bgColor: '#f4f7f5',
      groupAvatar: ''
    },
    messages: [],
    seen: new Set(),
    members: [],
    online: 0,
    unseen: 0,
    maxUploadMB: 60,
    es: null,
    joining: false,
    editingId: null,
    pendingAvatarFile: null,
    pendingAvatarPreview: '',
    adminToken: '',
    adminName: '',
    adminRoomCode: '',
    adminAppearance: null,
    adminMembers: [],
    adminOwnerId: ''
  };

  const els = {};
  const uploadQueue = [];
  let uploading = false;
  let lastDateKey = null;
  let toastTimer = null;
  let streamOpened = false;
  let streamErrors = 0;

  /* ------------------------------ 工具函数 ------------------------------ */

  function $(id) {
    return document.getElementById(id);
  }

  function cacheEls() {
    els.joinView = $('join-view');
    els.joinForm = $('join-form');
    els.nameInput = $('name-input');
    els.codeInput = $('code-input');
    els.joinBtn = $('join-btn');
    els.joinError = $('join-error');

    els.chatView = $('chat-view');
    els.roomCodeBtn = $('room-code-btn');
    els.groupAvatar = $('group-avatar');
    els.onlineBtn = $('online-btn');
    els.onlineCount = $('online-count');
    els.moreBtn = $('more-btn');
    els.meBtn = $('me-btn');
    els.meAvatar = $('me-avatar');
    els.messages = $('messages');
    els.newMsgBtn = $('new-msg-btn');
    els.input = $('msg-input');
    els.sendBtn = $('send-btn');

    els.fileBtn = $('file-btn');
    els.gifBtn = $('gif-btn');
    els.imageBtn = $('image-btn');
    els.videoBtn = $('video-btn');
    els.imageFile = $('image-file');
    els.videoFile = $('video-file');
    els.gifFile = $('gif-file');
    els.fileFile = $('file-file');
    els.avatarFile = $('avatar-file');

    els.joinAvatarBtn = $('join-avatar-btn');
    els.joinAvatarView = $('join-avatar-view');

    els.menuModal = $('menu-modal');
    els.menuCode = $('menu-code');
    els.menuOnline = $('menu-online');
    els.menuCopy = $('menu-copy');
    els.menuNotice = $('menu-notice');
    els.menuNoticeState = $('menu-notice-state');
    els.menuMembers = $('menu-members');
    els.menuAdmin = $('menu-admin');
    els.menuLeave = $('menu-leave');

    els.adminLink = $('admin-link');
    els.adminLoginModal = $('admin-login-modal');
    els.adminNameInput = $('admin-name');
    els.adminPasswordInput = $('admin-password');
    els.adminLoginError = $('admin-login-error');
    els.adminLoginBtn = $('admin-login-btn');
    els.adminPanelModal = $('admin-panel-modal');
    els.adminLogout = $('admin-logout');
    els.adminRoomCode = $('admin-room-code');
    els.adminLoadBtn = $('admin-load-btn');
    els.adminBubbleColor = $('admin-bubble-color');
    els.adminFrameColor = $('admin-frame-color');
    els.adminBgColor = $('admin-bg-color');
    els.adminGroupAvatar = $('admin-group-avatar');
    els.adminAvatarBtn = $('admin-avatar-btn');
    els.adminAvatarClear = $('admin-avatar-clear');
    els.adminAvatarFile = $('admin-avatar-file');
    els.adminSaveStyle = $('admin-save-style');
    els.adminMemberCount = $('admin-member-count');
    els.adminMemberList = $('admin-member-list');

    els.membersModal = $('members-modal');
    els.membersList = $('members-list');

    els.profileModal = $('profile-modal');
    els.profileAvatar = $('profile-avatar');
    els.profileName = $('profile-name');
    els.changeAvatarBtn = $('change-avatar-btn');

    els.noticeModal = $('notice-modal');
    els.noticeEnabled = $('notice-enabled');
    els.noticeText = $('notice-text');
    els.noticeSave = $('notice-save');

    els.welcomeModal = $('welcome-modal');
    els.welcomeTitle = $('welcome-title');
    els.welcomeText = $('welcome-text');
    els.welcomeOk = $('welcome-ok');

    els.gifModal = $('gif-modal');
    els.gifUploadBtn = $('gif-upload-btn');
    els.gifUrl = $('gif-url');
    els.gifSendBtn = $('gif-send-btn');

    els.lightbox = $('lightbox');
    els.lightboxBody = $('lightbox-body');
    els.lightboxClose = $('lightbox-close');

    els.toast = $('toast');
    els.toastText = $('toast-text');
    els.toastBar = $('toast-bar');
    els.toastFill = $('toast-fill');
  }

  function api(path, options) {
    return fetch(apiUrl(path), options)
      .catch(function (err) {
        if (err && err.name === 'TypeError') throw networkError();
        throw err;
      })
      .then(function (res) {
      return res
        .json()
        .catch(function () {
          return null;
        })
        .then(function (data) {
          if (!res.ok) {
            throw new Error((data && data.error) || '请求失败（' + res.status + '）');
          }
          return data || {};
        });
    });
  }

  function jsonPost(path, body, method) {
    return api(path, {
      method: method || 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  }

  function readIdentity() {
    try {
      const raw = localStorage.getItem(IDENTITY_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (data && data.userId && data.token) return data;
    } catch (e) {}
    return null;
  }

  function saveIdentity(identity) {
    try {
      localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
    } catch (e) {}
  }

  function initial(name) {
    const chars = Array.from(String(name || '?').trim());
    return chars.length ? chars[0] : '?';
  }

  function colorFor(seed) {
    let hash = 0;
    for (const ch of String(seed || '')) {
      hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
    }
    return AVATAR_COLORS[hash % AVATAR_COLORS.length];
  }

  function paintAvatar(el, name, seed) {
    el.style.background = colorFor(seed || name);
    el.textContent = initial(name);
  }

  function renderAvatarInto(el, name, avatar, seed) {
    if (!el) return;
    el.textContent = '';
    el.style.background = '';
    if (avatar) {
      const img = document.createElement('img');
      img.src = mediaUrl(avatar);
      img.alt = name || '';
      img.loading = 'lazy';
      img.addEventListener('error', function () {
        img.remove();
        paintAvatar(el, name, seed);
      });
      el.appendChild(img);
    } else {
      paintAvatar(el, name, seed);
    }
  }

  function avatarNode(name, avatar, seed, extraClass) {
    const el = document.createElement('div');
    el.className = 'avatar' + (extraClass ? ' ' + extraClass : '');
    renderAvatarInto(el, name, avatar, seed);
    return el;
  }

  function paintGroupFallback(el, text) {
    el.textContent = text || '群';
    el.style.background = 'linear-gradient(135deg, #34d27f, #06a94d)';
  }

  function renderGroupAvatarInto(el, avatar, fallbackText) {
    if (!el) return;
    el.textContent = '';
    el.style.background = '';
    if (avatar) {
      const img = document.createElement('img');
      img.src = mediaUrl(avatar);
      img.alt = '群头像';
      img.addEventListener('error', function () {
        img.remove();
        paintGroupFallback(el, fallbackText);
      });
      el.appendChild(img);
    } else {
      paintGroupFallback(el, fallbackText);
    }
  }

  function normalizeAppearance(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    function color(value, fallback) {
      return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toLowerCase() : fallback;
    }
    return {
      bubbleMine: color(source.bubbleMine, '#cdf3d9'),
      frameColor: color(source.frameColor, '#e3ece6'),
      bgColor: color(source.bgColor, '#f4f7f5'),
      groupAvatar: typeof source.groupAvatar === 'string' ? source.groupAvatar : ''
    };
  }

  function renderGroupAvatar() {
    renderGroupAvatarInto(els.groupAvatar, state.appearance.groupAvatar, '群');
  }

  function applyRoomAppearance(appearance) {
    state.appearance = normalizeAppearance(appearance || state.appearance);
    els.chatView.style.setProperty('--bubble-mine', state.appearance.bubbleMine);
    els.chatView.style.setProperty('--room-bg', state.appearance.bgColor);
    els.chatView.style.setProperty('--frame-color', state.appearance.frameColor);
    renderGroupAvatar();
  }

  function formatBytes(bytes) {
    const size = Number(bytes) || 0;
    if (!size) return '';
    const units = ['B', 'KB', 'MB', 'GB'];
    let value = size;
    let index = 0;
    while (value >= 1024 && index < units.length - 1) {
      value /= 1024;
      index += 1;
    }
    return (value >= 10 || index === 0 ? value.toFixed(0) : value.toFixed(1)) + ' ' + units[index];
  }

  function fileExt(name) {
    const match = /\.([a-z0-9]{1,6})$/i.exec(String(name || ''));
    return match ? match[1].toUpperCase() : 'FILE';
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatTime(ts) {
    const d = new Date(ts);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function dateKey(ts) {
    const d = new Date(ts);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  function dayLabel(ts) {
    const d = new Date(ts);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const target = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diff = Math.round((today - target) / 86400000);
    if (diff === 0) return '今天';
    if (diff === 1) return '昨天';
    if (d.getFullYear() === now.getFullYear()) return d.getMonth() + 1 + '月' + d.getDate() + '日';
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  function showToast(text, ms) {
    clearTimeout(toastTimer);
    els.toast.hidden = false;
    els.toastText.textContent = text;
    els.toastBar.hidden = true;
    els.toastFill.style.width = '0%';
    toastTimer = setTimeout(function () {
      els.toast.hidden = true;
    }, ms || 2400);
  }

  function showProgress(percent, label) {
    clearTimeout(toastTimer);
    const value = Math.max(0, Math.min(100, Math.round(percent * 100)));
    els.toast.hidden = false;
    els.toastText.textContent = label + ' ' + value + '%';
    els.toastBar.hidden = false;
    els.toastFill.style.width = value + '%';
  }

  function hideToast() {
    clearTimeout(toastTimer);
    els.toast.hidden = true;
    els.toastBar.hidden = true;
    els.toastFill.style.width = '0%';
  }

  function openModal(el) {
    el.hidden = false;
  }

  function closeModal(el) {
    if (!el) return;
    el.hidden = true;
  }

  function confirmDialog(message, confirmText) {
    return new Promise(function (resolve) {
      const overlay = document.createElement('div');
      overlay.className = 'modal';
      const card = document.createElement('div');
      card.className = 'modal-card confirm-card';

      const title = document.createElement('h3');
      title.textContent = '提示';
      const text = document.createElement('p');
      text.className = 'confirm-text';
      text.textContent = message;

      const actions = document.createElement('div');
      actions.className = 'modal-actions';
      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'ghost-btn';
      cancelBtn.textContent = '取消';
      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'primary-btn danger confirm-ok';
      okBtn.textContent = confirmText || '确定';
      actions.append(cancelBtn, okBtn);
      card.append(title, text, actions);
      overlay.appendChild(card);
      document.body.appendChild(overlay);

      function close(result) {
        overlay.remove();
        document.removeEventListener('keydown', onKey);
        resolve(result);
      }
      function onKey(e) {
        if (e.key === 'Escape') close(false);
      }
      cancelBtn.addEventListener('click', function () {
        close(false);
      });
      okBtn.addEventListener('click', function () {
        close(true);
      });
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) close(false);
      });
      document.addEventListener('keydown', onKey);
      okBtn.focus();
    });
  }

  /* ------------------------------ 加入 / 离开 ------------------------------ */

  function showJoinError(message) {
    els.joinError.textContent = message;
    els.joinError.hidden = !message;
  }

  function setJoinBusy(busy, text) {
    els.joinBtn.disabled = busy;
    els.joinBtn.textContent = busy ? text || '正在进入…' : '进入聊天室';
  }

  function showChat() {
    els.joinView.hidden = true;
    els.chatView.hidden = false;
    els.roomCodeBtn.textContent = state.code;
    els.menuCode.textContent = state.code;
    document.title = '房间 ' + state.code + ' · 校园聊';
  }

  async function enterRoom(code, name) {
    if (state.joining) return false;
    state.joining = true;
    setJoinBusy(true, '正在进入…');
    showJoinError('');

    try {
      const identity = readIdentity();
      const data = await api('/api/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code,
          name: name,
          userId: identity ? identity.userId : undefined,
          token: identity ? identity.token : undefined
        })
      });

      if (state.es) {
        state.es.close();
        state.es = null;
      }
      streamOpened = false;
      streamErrors = 0;

      state.code = data.code;
      state.userId = data.userId;
      state.token = data.token;
      state.name = data.name;
      state.avatar = data.avatar || '';
      state.isOwner = Boolean(data.isOwner);
      state.ownerId = data.ownerId || '';
      state.joinNotice = data.joinNotice && typeof data.joinNotice === 'object'
        ? { enabled: Boolean(data.joinNotice.enabled), text: String(data.joinNotice.text || '') }
        : { enabled: false, text: '' };
      state.appearance = normalizeAppearance(data.appearance);
      state.maxUploadMB = Number(data.maxUploadMB) || 60;
      state.messages = Array.isArray(data.messages) ? data.messages : [];
      state.seen = new Set(state.messages.map(function (m) {
        return m.id;
      }));
      state.members = [];
      state.online = 0;
      state.unseen = 0;
      state.editingId = null;

      saveIdentity({ userId: state.userId, token: state.token, name: state.name, avatar: state.avatar });
      try {
        localStorage.setItem(ROOM_KEY, state.code);
      } catch (e) {}

      showChat();
      applyAvatarToUI();
      applyNoticeToUI();
      applyRoomAppearance(state.appearance);
      applyPresence(0, []);
      renderAll();
      scrollToBottom(false);
      connectStream();
      setJoinBusy(false);
      showToast('已进入房间 ' + state.code + '，可以开始聊天了');

      if (state.pendingAvatarFile) {
        const file = state.pendingAvatarFile;
        state.pendingAvatarFile = null;
        changeAvatar(file);
      }
      return true;
    } catch (err) {
      showJoinError(err.message || '进入房间失败，请重试');
      setJoinBusy(false);
      return false;
    } finally {
      state.joining = false;
    }
  }

  async function leaveRoom() {
    const ok = await confirmDialog('退出后仍可通过房间码重新加入，确定退出吗？', '退出');
    if (!ok) return;
    closeModal(els.menuModal);
    toJoinView('');
  }

  function toJoinView(message) {
    if (state.es) {
      state.es.close();
      state.es = null;
    }
    try {
      localStorage.removeItem(ROOM_KEY);
    } catch (e) {}

    const savedName = state.name;
    state.code = null;
    state.messages = [];
    state.seen = new Set();
    state.members = [];
    state.online = 0;
    state.unseen = 0;
    state.editingId = null;
    state.isOwner = false;
    state.ownerId = '';
    state.joinNotice = { enabled: false, text: '' };
    lastDateKey = null;
    els.messages.textContent = '';
    els.newMsgBtn.hidden = true;
    els.input.value = '';
    autoGrow();

    ['membersModal', 'profileModal', 'noticeModal', 'gifModal', 'welcomeModal'].forEach(function (key) {
      closeModal(els[key]);
    });

    els.chatView.hidden = true;
    els.joinView.hidden = false;
    els.nameInput.value = savedName || els.nameInput.value;
    els.codeInput.value = '1111';
    els.joinBtn.textContent = '进入聊天室';
    els.menuNotice.hidden = true;
    applyAvatarToUI();
    applyRoomAppearance(null);
    document.title = '校园聊 · 班级聊天室';

    if (message) {
      showJoinError(message);
      showToast(message, 3600);
    } else {
      showJoinError('');
    }
  }

  /* ------------------------------ 头像 / 进群通知 ------------------------------ */

  function applyAvatarToUI() {
    renderAvatarInto(els.meAvatar, state.name, state.avatar, state.userId);
    renderAvatarInto(els.profileAvatar, state.name, state.avatar, state.userId);
    if (els.profileName) els.profileName.textContent = state.name || '';

    if (state.pendingAvatarPreview) {
      els.joinAvatarView.textContent = '';
      els.joinAvatarView.style.background = '';
      const img = document.createElement('img');
      img.src = state.pendingAvatarPreview;
      img.alt = '头像预览';
      els.joinAvatarView.appendChild(img);
    } else {
      renderAvatarInto(els.joinAvatarView, state.name, state.avatar, state.userId);
    }
  }

  function applyNoticeToUI() {
    if (!els.menuNotice) return;
    els.menuNotice.hidden = !state.isOwner;
    els.menuNoticeState.textContent = state.joinNotice.enabled ? '已开启' : '未开启';
  }

  function chooseAvatarFile(file) {
    if (!file) return;
    if (file.type.indexOf('image/') !== 0) {
      showToast('请选择图片文件');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('头像不能超过 5MB');
      return;
    }
    if (state.code) {
      changeAvatar(file);
      return;
    }
    state.pendingAvatarFile = file;
    if (state.pendingAvatarPreview) URL.revokeObjectURL(state.pendingAvatarPreview);
    state.pendingAvatarPreview = URL.createObjectURL(file);
    applyAvatarToUI();
    showToast('头像已选择，进入房间后生效');
  }

  async function changeAvatar(file) {
    if (!file) return;
    if (file.type.indexOf('image/') !== 0) {
      showToast('请选择图片文件');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('头像不能超过 5MB');
      return;
    }

    showProgress(0, '正在上传头像');
    try {
      const meta = await uploadFile(file, function (progress) {
        showProgress(progress, '正在上传头像');
      });
      const data = await jsonPost('/api/profile', {
        userId: state.userId,
        token: state.token,
        avatar: meta.url
      });
      state.avatar = data.avatar || meta.url;
      state.pendingAvatarFile = null;
      if (state.pendingAvatarPreview) {
        URL.revokeObjectURL(state.pendingAvatarPreview);
        state.pendingAvatarPreview = '';
      }
      saveIdentity({
        userId: state.userId,
        token: state.token,
        name: state.name,
        avatar: state.avatar
      });
      applyAvatarToUI();
      hideToast();
      showToast('头像已更新');
    } catch (err) {
      hideToast();
      showToast(err.message || '头像更新失败');
    }
  }

  function showWelcomeNotice(text) {
    const content = String(text || '').trim();
    if (!content) return;
    try {
      const key = 'schoolchat.notice.' + state.code;
      if (sessionStorage.getItem(key) === content) return;
      sessionStorage.setItem(key, content);
    } catch (e) {}
    els.welcomeTitle.textContent = '欢迎加入房间 ' + state.code;
    els.welcomeText.textContent = content;
    openModal(els.welcomeModal);
  }

  function openNoticeSettings() {
    if (!state.isOwner) return;
    els.noticeEnabled.checked = Boolean(state.joinNotice.enabled);
    els.noticeText.value = state.joinNotice.text || '';
    els.noticeText.disabled = !els.noticeEnabled.checked;
    openModal(els.noticeModal);
  }

  async function saveNoticeSettings() {
    if (!state.isOwner) return;
    const enabled = els.noticeEnabled.checked;
    const text = els.noticeText.value.trim();
    if (enabled && !text) {
      showToast('请填写通知内容');
      els.noticeText.focus();
      return;
    }
    els.noticeSave.disabled = true;
    try {
      const data = await jsonPost(
        '/api/rooms/' + state.code + '/settings',
        {
          userId: state.userId,
          token: state.token,
          joinNotice: { enabled: enabled, text: text }
        },
        'PUT'
      );
      state.joinNotice = {
        enabled: Boolean(data.joinNotice.enabled),
        text: String(data.joinNotice.text || '')
      };
      applyNoticeToUI();
      closeModal(els.noticeModal);
      showToast(enabled ? '进群通知已开启' : '进群通知已关闭');
    } catch (err) {
      showToast(err.message);
    } finally {
      els.noticeSave.disabled = false;
    }
  }

  /* ------------------------------ 房间码 / 成员 ------------------------------ */

  async function copyRoomCode() {
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(state.code);
        copied = true;
      }
    } catch (e) {}

    if (!copied) {
      const ta = document.createElement('textarea');
      ta.value = state.code;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        copied = document.execCommand('copy');
      } catch (e) {}
      ta.remove();
    }

    showToast(copied ? '房间码 ' + state.code + ' 已复制' : '房间码是 ' + state.code);
  }

  function applyPresence(online, members) {
    state.online = Number(online) || 0;
    state.members = Array.isArray(members) ? members : [];
    els.onlineCount.textContent = state.online + ' 人在线';
    els.menuOnline.textContent = state.online + ' 人';
    if (!els.membersModal.hidden) renderMembers();
  }

  function renderMembers() {
    els.membersList.textContent = '';
    if (!state.members.length) {
      const empty = document.createElement('div');
      empty.className = 'members-empty';
      empty.textContent = '暂无在线成员';
      els.membersList.appendChild(empty);
      return;
    }
    for (const member of state.members) {
      const row = document.createElement('div');
      row.className = 'member-row';

      const avatar = avatarNode(member.name, member.avatar, member.userId);

      const name = document.createElement('span');
      name.className = 'member-name';
      name.textContent = member.name;

      row.append(avatar, name);
      if (member.userId === state.ownerId) {
        const ownerTag = document.createElement('span');
        ownerTag.className = 'member-self';
        ownerTag.textContent = '房主';
        row.appendChild(ownerTag);
      }
      if (member.userId === state.userId) {
        const tag = document.createElement('span');
        tag.className = 'member-self';
        tag.textContent = '我';
        row.appendChild(tag);
      }
      els.membersList.appendChild(row);
    }
  }

  /* ------------------------------ 消息渲染 ------------------------------ */

  function makeDateSep(ts) {
    const el = document.createElement('div');
    el.className = 'date-sep';
    el.textContent = dayLabel(ts);
    return el;
  }

  function removeEmptyState() {
    const empty = els.messages.querySelector('.empty-state');
    if (empty) empty.remove();
  }

  function renderEmptyState() {
    const box = document.createElement('div');
    box.className = 'empty-state';
    const title = document.createElement('b');
    title.textContent = '这里还没有消息';
    const code = document.createElement('code');
    code.textContent = state.code || '1111';
    const text = document.createElement('div');
    text.textContent = '把房间码分享给同学，一起开始聊天吧';
    box.append(title, code, text);
    els.messages.appendChild(box);
  }

  function appendRow(msg) {
    const key = dateKey(msg.ts);
    if (key !== lastDateKey) {
      els.messages.appendChild(makeDateSep(msg.ts));
      lastDateKey = key;
    }
    els.messages.appendChild(buildMessage(msg));
  }

  function renderAll() {
    els.messages.textContent = '';
    lastDateKey = null;
    state.editingId = null;
    for (const msg of state.messages) appendRow(msg);
    if (!state.messages.length) renderEmptyState();
    els.newMsgBtn.hidden = true;
    state.unseen = 0;
  }

  function fillBubble(bubble, msg) {
    bubble.textContent = '';
    if (msg.type === 'text') {
      const text = document.createElement('div');
      text.className = 'bubble-text';
      text.textContent = msg.text;
      bubble.appendChild(text);
      if (msg.editedAt) {
        const edited = document.createElement('span');
        edited.className = 'edited';
        edited.textContent = '已编辑';
        bubble.appendChild(edited);
      }
      return;
    }

    const media = msg.media || {};
    if (msg.type === 'video') {
      const wrap = document.createElement('div');
      wrap.className = 'media-video';
      const video = document.createElement('video');
      video.src = mediaUrl(media.url);
      video.controls = true;
      video.playsInline = true;
      video.preload = 'metadata';
      wrap.appendChild(video);
      bubble.appendChild(wrap);
      return;
    }

    if (msg.type === 'file') {
      const card = document.createElement('a');
      card.className = 'file-card';
      card.href = mediaUrl(media.url);
      card.download = media.name || 'file';
      card.target = '_blank';
      card.rel = 'noopener';

      const icon = document.createElement('span');
      icon.className = 'file-ico';
      icon.textContent = fileExt(media.name);

      const info = document.createElement('span');
      info.className = 'file-meta';
      const nameEl = document.createElement('span');
      nameEl.className = 'file-name';
      nameEl.textContent = media.name || '文件';
      const sizeEl = document.createElement('span');
      sizeEl.className = 'file-size';
      sizeEl.textContent = formatBytes(media.size) || '点击下载';
      info.append(nameEl, sizeEl);

      const action = document.createElement('span');
      action.className = 'file-dl';
      action.textContent = '下载';

      card.append(icon, info, action);
      bubble.appendChild(card);
      return;
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'media-image';
    button.title = '点击查看大图';
    const img = document.createElement('img');
    img.src = mediaUrl(media.url);
    img.alt = media.name || '图片';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('load', function () {
      if (isNearBottom()) scrollToBottom(false);
    });
    button.appendChild(img);
    button.addEventListener('click', function () {
      openLightbox(mediaUrl(media.url));
    });
    bubble.appendChild(button);
  }

  function buildMessage(msg) {
    const mine = msg.userId === state.userId;

    const row = document.createElement('div');
    row.className = 'msg' + (mine ? ' mine' : '');
    row.dataset.id = msg.id;

    const avatar = avatarNode(msg.name, msg.avatar, msg.userId);

    const main = document.createElement('div');
    main.className = 'msg-main';

    const meta = document.createElement('div');
    meta.className = 'msg-meta';
    const nameEl = document.createElement('span');
    nameEl.className = 'msg-name';
    nameEl.textContent = msg.name + (mine ? '（我）' : '');
    const timeEl = document.createElement('span');
    timeEl.className = 'msg-time';
    timeEl.textContent = formatTime(msg.ts);
    meta.append(nameEl, timeEl);

    const bubble = document.createElement('div');
    bubble.className = 'bubble bubble-' + msg.type;
    fillBubble(bubble, msg);

    const tools = document.createElement('div');
    tools.className = 'msg-tools';
    if (mine) {
      if (msg.type === 'text') {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.dataset.act = 'edit';
        editBtn.textContent = '编辑';
        editBtn.addEventListener('click', function () {
          startEdit(msg);
        });
        tools.appendChild(editBtn);
      }
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.dataset.act = 'delete';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', function () {
        deleteMessage(msg);
      });
      tools.appendChild(delBtn);
    } else {
      tools.hidden = true;
    }

    main.append(meta, bubble, tools);
    if (!mine) tools.remove();
    row.append(avatar, main);
    return row;
  }

  function appendSystem(text) {
    const near = isNearBottom();
    const el = document.createElement('div');
    el.className = 'system-msg';
    el.textContent = text;
    els.messages.appendChild(el);
    if (near) scrollToBottom(true);
  }

  function addMessage(msg, animate) {
    if (!msg || !msg.id || state.seen.has(msg.id)) return;
    state.seen.add(msg.id);
    state.messages.push(msg);
    removeEmptyState();

    const near = isNearBottom();
    appendRow(msg);

    if (near || msg.userId === state.userId) {
      scrollToBottom(animate !== false);
    } else {
      showNewPill();
    }
  }

  function updateMessage(msg) {
    const index = state.messages.findIndex(function (item) {
      return item.id === msg.id;
    });
    if (index === -1) return;
    state.messages[index] = msg;
    if (state.editingId === msg.id) state.editingId = null;

    const row = els.messages.querySelector('.msg[data-id="' + msg.id + '"]');
    if (row) row.replaceWith(buildMessage(msg));
  }

  function removeMessageLocal(id) {
    state.seen.delete(id);
    state.messages = state.messages.filter(function (item) {
      return item.id !== id;
    });
    if (state.editingId === id) state.editingId = null;
    const row = els.messages.querySelector('.msg[data-id="' + id + '"]');
    if (row) row.remove();
  }

  function showNewPill() {
    state.unseen += 1;
    els.newMsgBtn.textContent = state.unseen + ' 条新消息';
    els.newMsgBtn.hidden = false;
  }

  function hideNewPill() {
    els.newMsgBtn.hidden = true;
    state.unseen = 0;
  }

  function isNearBottom() {
    const box = els.messages;
    return box.scrollHeight - box.scrollTop - box.clientHeight < 140;
  }

  function scrollToBottom(smooth) {
    els.messages.scrollTo({ top: els.messages.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }

  /* ------------------------------ 编辑 / 删除 ------------------------------ */

  function startEdit(msg) {
    if (state.editingId) return;
    const row = els.messages.querySelector('.msg[data-id="' + msg.id + '"]');
    if (!row) return;
    const bubble = row.querySelector('.bubble');
    if (!bubble) return;

    state.editingId = msg.id;
    bubble.classList.add('editing');
    bubble.textContent = '';

    const box = document.createElement('div');
    box.className = 'edit-box';
    const textarea = document.createElement('textarea');
    textarea.value = msg.text;
    textarea.maxLength = 2000;
    const actions = document.createElement('div');
    actions.className = 'edit-actions';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'mini-btn';
    cancelBtn.textContent = '取消';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'mini-btn primary';
    saveBtn.textContent = '保存';
    actions.append(cancelBtn, saveBtn);
    box.append(textarea, actions);
    bubble.appendChild(box);

    function cancel() {
      state.editingId = null;
      bubble.classList.remove('editing');
      fillBubble(bubble, msg);
    }

    async function save() {
      const text = textarea.value.trim();
      if (!text) {
        showToast('消息内容不能为空');
        return;
      }
      if (text === msg.text) {
        cancel();
        return;
      }
      saveBtn.disabled = true;
      cancelBtn.disabled = true;
      try {
        const data = await jsonPost(
          '/api/rooms/' + state.code + '/messages/' + msg.id,
          { userId: state.userId, token: state.token, text: text },
          'PATCH'
        );
        state.editingId = null;
        updateMessage(data.message);
      } catch (err) {
        saveBtn.disabled = false;
        cancelBtn.disabled = false;
        showToast(err.message);
      }
    }

    cancelBtn.addEventListener('click', cancel);
    saveBtn.addEventListener('click', save);
    textarea.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        save();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
      }
    });
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }

  async function deleteMessage(msg) {
    const ok = await confirmDialog('删除后无法恢复，确定删除这条消息吗？', '删除');
    if (!ok) return;
    try {
      await api('/api/rooms/' + state.code + '/messages/' + msg.id, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: state.userId, token: state.token })
      });
      removeMessageLocal(msg.id);
    } catch (err) {
      showToast(err.message);
    }
  }

  /* ------------------------------ 发送消息 ------------------------------ */

  async function sendText() {
    const text = els.input.value.trim();
    if (!text) return;

    els.input.value = '';
    autoGrow();

    try {
      const data = await jsonPost('/api/rooms/' + state.code + '/messages', {
        userId: state.userId,
        token: state.token,
        type: 'text',
        text: text
      });
      addMessage(data.message, true);
    } catch (err) {
      if (!els.input.value) {
        els.input.value = text;
        autoGrow();
      }
      showToast(err.message);
    }
  }

  function autoGrow() {
    const el = els.input;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  }

  /* ------------------------------ 上传文件 ------------------------------ */

  function enqueueFiles(list) {
    const maxBytes = state.maxUploadMB * 1024 * 1024;
    for (const file of list) {
      if (!file) continue;
      if (file.size > maxBytes) {
        showToast('文件不能超过 ' + state.maxUploadMB + 'MB');
        continue;
      }
      uploadQueue.push({ file: file });
    }
    pumpUploads();
  }

  function uploadFile(file, onProgress) {
    return new Promise(function (resolve, reject) {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', apiUrl('/api/upload'));
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'file'));
      xhr.setRequestHeader('X-User-Id', state.userId);
      xhr.setRequestHeader('X-Token', state.token);
      xhr.upload.onprogress = function (e) {
        if (e.lengthComputable) onProgress(e.loaded / e.total);
      };
      xhr.onload = function () {
        let data = null;
        try {
          data = JSON.parse(xhr.responseText);
        } catch (e) {}
        if (xhr.status >= 200 && xhr.status < 300 && data) {
          resolve(data);
        } else {
          reject(new Error((data && data.error) || '上传失败（' + xhr.status + '）'));
        }
      };
      xhr.onerror = function () {
        reject(networkError());
      };
      xhr.send(file);
    });
  }

  async function uploadAndSend(job) {
    const file = job.file;
    const isVideo = file.type.indexOf('video/') === 0;
    const isImage = file.type.indexOf('image/') === 0;
    const label = isVideo ? '视频' : isImage ? '图片' : '文件';

    showProgress(0, '正在上传' + label);
    const meta = await uploadFile(file, function (p) {
      showProgress(p, '正在上传' + label);
    });

    const type = !isImage && !isVideo
      ? 'file'
      : file.type === 'image/gif'
        ? 'gif'
        : isVideo
          ? 'video'
          : 'image';
    const data = await jsonPost('/api/rooms/' + state.code + '/messages', {
      userId: state.userId,
      token: state.token,
      type: type,
      media: meta
    });
    addMessage(data.message, true);
  }

  async function pumpUploads() {
    if (uploading || !uploadQueue.length) return;
    uploading = true;
    let hadError = false;
    while (uploadQueue.length) {
      const job = uploadQueue.shift();
      try {
        await uploadAndSend(job);
      } catch (err) {
        hadError = true;
        showToast(err.message || '上传失败', 3200);
      }
    }
    uploading = false;
    if (!hadError) hideToast();
  }

  function sendGifLink() {
    const url = els.gifUrl.value.trim();
    if (!/^https?:\/\//i.test(url)) {
      showToast('请输入以 http:// 或 https:// 开头的链接');
      return;
    }
    if (url.length > 2000) {
      showToast('链接太长了');
      return;
    }
    els.gifSendBtn.disabled = true;
    jsonPost('/api/rooms/' + state.code + '/messages', {
      userId: state.userId,
      token: state.token,
      type: 'gif',
      media: { url: url, mime: 'image/gif', name: 'GIF' }
    })
      .then(function (data) {
        addMessage(data.message, true);
        els.gifUrl.value = '';
        closeModal(els.gifModal);
      })
      .catch(function (err) {
        showToast(err.message);
      })
      .finally(function () {
        els.gifSendBtn.disabled = false;
      });
  }

  /* ------------------------------ 预览 ------------------------------ */

  function openLightbox(url) {
    els.lightboxBody.textContent = '';
    const img = document.createElement('img');
    img.src = url;
    img.alt = '图片预览';
    els.lightboxBody.appendChild(img);
    els.lightbox.hidden = false;
  }

  function closeLightbox() {
    els.lightbox.hidden = true;
    els.lightboxBody.textContent = '';
  }

  /* ------------------------------ 实时连接 ------------------------------ */

  function connectStream() {
    const url =
      '/api/stream?room=' +
      encodeURIComponent(state.code) +
      '&userId=' +
      encodeURIComponent(state.userId) +
      '&token=' +
      encodeURIComponent(state.token);

    const es = new EventSource(apiUrl(url));
    state.es = es;

    es.onopen = function () {
      streamErrors = 0;
      if (streamOpened) {
        reloadMessages();
      }
      streamOpened = true;
    };

    es.onmessage = function (event) {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch (e) {
        return;
      }
      handleEvent(data);
    };

    es.onerror = function () {
      streamErrors += 1;
      if (streamErrors === 6) showToast('与服务器的连接不稳定，正在重试…');
      if (streamErrors > 30) {
        es.close();
        showToast('连接已断开，请刷新页面重试', 5000);
      }
    };
  }

  async function reloadMessages() {
    try {
      const data = await api('/api/rooms/' + state.code + '/messages', {
        headers: { 'X-User-Id': state.userId, 'X-Token': state.token }
      });
      const wasNearBottom = isNearBottom();
      const previousTop = els.messages.scrollTop;
      state.messages = Array.isArray(data.messages) ? data.messages : [];
      state.seen = new Set(state.messages.map(function (m) {
        return m.id;
      }));
      renderAll();
      if (wasNearBottom) {
        scrollToBottom(false);
      } else {
        els.messages.scrollTop = previousTop;
      }
    } catch (e) {}
  }

  function handleEvent(data) {
    if (!data || !data.type) return;
    if (data.type === 'init') {
      if (data.ownerId) state.ownerId = data.ownerId;
      if (data.appearance) applyRoomAppearance(data.appearance);
      applyPresence(data.online, data.members);
      return;
    }
    if (data.type === 'presence') {
      applyPresence(data.online, data.members);
      return;
    }
    if (data.type === 'system') {
      appendSystem(data.text);
      return;
    }
    if (data.type === 'welcome') {
      showWelcomeNotice(data.text);
      return;
    }
    if (data.type === 'room-appearance') {
      applyRoomAppearance(data.appearance || state.appearance);
      showToast('管理员更新了群样式');
      return;
    }
    if (data.type === 'kicked') {
      toJoinView(data.text || '你已被管理员移出群聊，需管理员同意后才能再次进入');
      return;
    }
    if (data.type === 'room-settings') {
      if (data.joinNotice) {
        state.joinNotice = {
          enabled: Boolean(data.joinNotice.enabled),
          text: String(data.joinNotice.text || '')
        };
      }
      if (data.ownerId) state.ownerId = data.ownerId;
      applyNoticeToUI();
      return;
    }
    if (data.type === 'message') {
      addMessage(data.message, true);
      return;
    }
    if (data.type === 'message-updated') {
      updateMessage(data.message);
      return;
    }
    if (data.type === 'message-deleted') {
      removeMessageLocal(data.id);
    }
  }

  /* ------------------------------ 管理员 ------------------------------ */

  function adminError(message) {
    els.adminLoginError.textContent = message || '';
    els.adminLoginError.hidden = !message;
  }

  function adminApi(path, options) {
    const opts = options || {};
    const headers = Object.assign({}, opts.headers || {}, { 'X-Admin-Token': state.adminToken });
    return api(path, Object.assign({}, opts, { headers: headers })).catch(function (err) {
      if (err && err.message && err.message.indexOf('管理员登录已失效') >= 0) {
        clearAdminSession();
        openModal(els.adminLoginModal);
      }
      throw err;
    });
  }

  function clearAdminSession() {
    state.adminToken = '';
    state.adminName = '';
    try {
      sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    } catch (e) {}
    closeModal(els.adminPanelModal);
  }

  function openAdminEntry() {
    state.adminToken = state.adminToken || (function () {
      try {
        return sessionStorage.getItem(ADMIN_TOKEN_KEY) || '';
      } catch (e) {
        return '';
      }
    })();
    if (state.adminToken) {
      openAdminPanel();
      return;
    }
    adminError('');
    els.adminNameInput.value = '';
    els.adminPasswordInput.value = '';
    openModal(els.adminLoginModal);
    setTimeout(function () {
      els.adminNameInput.focus();
    }, 30);
  }

  async function adminLogin() {
    const name = els.adminNameInput.value.trim();
    const password = els.adminPasswordInput.value;
    if (!name || !password) {
      adminError('请输入管理员账号和密码');
      return;
    }
    adminError('');
    els.adminLoginBtn.disabled = true;
    els.adminLoginBtn.textContent = '正在登录…';
    try {
      const data = await jsonPost('/api/admin/login', { name: name, password: password });
      state.adminToken = data.token;
      state.adminName = data.name || name;
      try {
        sessionStorage.setItem(ADMIN_TOKEN_KEY, state.adminToken);
      } catch (e) {}
      closeModal(els.adminLoginModal);
      openAdminPanel();
    } catch (err) {
      adminError(err.message || '登录失败');
    } finally {
      els.adminLoginBtn.disabled = false;
      els.adminLoginBtn.textContent = '登录';
    }
  }

  async function adminLogout() {
    try {
      await adminApi('/api/admin/logout', { method: 'POST' });
    } catch (e) {}
    clearAdminSession();
    showToast('已退出管理员登录');
  }

  function openAdminPanel() {
    let code = state.code || '1111';
    if (!state.code) {
      try {
        code = localStorage.getItem(ROOM_KEY) || '1111';
      } catch (e) {}
    }
    els.adminRoomCode.value = code;
    openModal(els.adminPanelModal);
    adminLoadRoom();
  }

  function fillAdminStyle() {
    const appearance = normalizeAppearance(state.adminAppearance);
    state.adminAppearance = appearance;
    els.adminBubbleColor.value = appearance.bubbleMine;
    els.adminFrameColor.value = appearance.frameColor;
    els.adminBgColor.value = appearance.bgColor;
    renderGroupAvatarInto(els.adminGroupAvatar, appearance.groupAvatar, '群');
  }

  function updateAdminMemberCount() {
    els.adminMemberCount.textContent = state.adminMembers.length + ' 人';
  }

  function renderAdminMembers() {
    els.adminMemberList.textContent = '';
    if (!state.adminMembers.length) {
      const empty = document.createElement('div');
      empty.className = 'admin-empty';
      empty.textContent = '这个群还没有成员';
      els.adminMemberList.appendChild(empty);
      return;
    }

    state.adminMembers.forEach(function (member) {
      const row = document.createElement('div');
      row.className = 'admin-member';
      row.appendChild(avatarNode(member.name, member.avatar, member.userId));

      const info = document.createElement('div');
      info.className = 'admin-member-info';
      const name = document.createElement('div');
      name.className = 'admin-member-name';
      name.textContent = member.name;

      const sub = document.createElement('div');
      sub.className = 'admin-member-sub';
      const dot = document.createElement('span');
      dot.className = 'admin-dot' + (member.online ? ' online' : '');
      const status = document.createElement('span');
      status.textContent = member.online ? '在线' : '离线';
      sub.append(dot, status);
      if (member.userId === state.adminOwnerId) {
        const owner = document.createElement('span');
        owner.className = 'admin-badge owner';
        owner.textContent = '房主';
        sub.appendChild(owner);
      }
      if (member.status === 'banned') {
        const banned = document.createElement('span');
        banned.className = 'admin-badge banned';
        banned.textContent = '已移出';
        sub.appendChild(banned);
      }
      info.append(name, sub);

      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'admin-member-action' + (member.status === 'banned' ? '' : ' danger');
      action.textContent = member.status === 'banned' ? '解除限制' : '移出';
      action.addEventListener('click', function () {
        if (member.status === 'banned') adminUnban(member);
        else adminKick(member);
      });

      row.append(info, action);
      els.adminMemberList.appendChild(row);
    });
  }

  async function adminLoadRoom() {
    if (!state.adminToken) {
      openAdminEntry();
      return;
    }
    const code = els.adminRoomCode.value.trim();
    if (!/^\d{4}$/.test(code)) {
      showToast('房间码必须是 4 位数字');
      return;
    }
    els.adminLoadBtn.disabled = true;
    try {
      const data = await adminApi('/api/admin/rooms/' + code);
      state.adminRoomCode = code;
      state.adminAppearance = normalizeAppearance(data.appearance);
      state.adminMembers = Array.isArray(data.members) ? data.members : [];
      state.adminOwnerId = data.ownerId || '';
      fillAdminStyle();
      renderAdminMembers();
      updateAdminMemberCount();
    } catch (err) {
      showToast(err.message);
    } finally {
      els.adminLoadBtn.disabled = false;
    }
  }

  async function saveAdminStyle() {
    if (!state.adminToken) return;
    const code = els.adminRoomCode.value.trim();
    if (!/^\d{4}$/.test(code)) {
      showToast('请输入 4 位房间码');
      return;
    }
    const appearance = {
      bubbleMine: els.adminBubbleColor.value,
      frameColor: els.adminFrameColor.value,
      bgColor: els.adminBgColor.value,
      groupAvatar: (state.adminAppearance && state.adminAppearance.groupAvatar) || ''
    };
    els.adminSaveStyle.disabled = true;
    try {
      const data = await adminApi('/api/admin/rooms/' + code + '/appearance', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appearance: appearance })
      });
      state.adminAppearance = normalizeAppearance(data.appearance);
      fillAdminStyle();
      if (state.code === code) applyRoomAppearance(state.adminAppearance);
      showToast('群样式已保存');
    } catch (err) {
      showToast(err.message);
    } finally {
      els.adminSaveStyle.disabled = false;
    }
  }

  function uploadAdminFile(file) {
    return new Promise(function (resolve, reject) {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', apiUrl('/api/admin/upload'));
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'group-avatar'));
      xhr.setRequestHeader('X-Admin-Token', state.adminToken);
      xhr.upload.onprogress = function (event) {
        if (event.lengthComputable) showProgress(event.loaded / event.total, '正在上传群头像');
      };
      xhr.onload = function () {
        let data = null;
        try {
          data = JSON.parse(xhr.responseText);
        } catch (e) {}
        if (xhr.status >= 200 && xhr.status < 300 && data) {
          resolve(data);
        } else {
          reject(new Error((data && data.error) || '上传失败（' + xhr.status + '）'));
        }
      };
      xhr.onerror = function () {
        reject(networkError());
      };
      xhr.send(file);
    });
  }

  function uploadAdminAvatarFile(file) {
    if (!file) return;
    if (file.type.indexOf('image/') !== 0) {
      showToast('请选择图片文件');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('群头像不能超过 5MB');
      return;
    }
    showProgress(0, '正在上传群头像');
    uploadAdminFile(file)
      .then(function (meta) {
        state.adminAppearance = state.adminAppearance || normalizeAppearance(null);
        state.adminAppearance.groupAvatar = meta.url;
        renderGroupAvatarInto(els.adminGroupAvatar, meta.url, '群');
        hideToast();
        showToast('群头像已上传，点击下方保存群样式');
      })
      .catch(function (err) {
        hideToast();
        showToast(err.message || '群头像上传失败');
      });
  }

  async function adminKick(member) {
    const ok = await confirmDialog('确定将「' + member.name + '」移出本群？对方将无法再次进入。', '移出');
    if (!ok) return;
    try {
      const data = await adminApi(
        '/api/admin/rooms/' + state.adminRoomCode + '/members/' + member.userId + '/kick',
        { method: 'POST' }
      );
      state.adminMembers = data.members || [];
      state.adminOwnerId = data.ownerId || '';
      renderAdminMembers();
      updateAdminMemberCount();
      showToast('已移出 ' + member.name);
    } catch (err) {
      showToast(err.message);
    }
  }

  async function adminUnban(member) {
    try {
      const data = await adminApi(
        '/api/admin/rooms/' + state.adminRoomCode + '/members/' + member.userId + '/unban',
        { method: 'POST' }
      );
      state.adminMembers = data.members || [];
      state.adminOwnerId = data.ownerId || '';
      renderAdminMembers();
      updateAdminMemberCount();
      showToast('已允许 ' + member.name + ' 重新加入');
    } catch (err) {
      showToast(err.message);
    }
  }

  /* ------------------------------ 事件绑定 ------------------------------ */

  function bindEvents() {
    els.joinForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const name = els.nameInput.value.trim().slice(0, 12);
      const code = els.codeInput.value.trim();
      if (!name) {
        showJoinError('请输入昵称');
        els.nameInput.focus();
        return;
      }
      if (!/^\d{4}$/.test(code)) {
        showJoinError('房间码必须是 4 位数字');
        els.codeInput.focus();
        return;
      }
      enterRoom(code, name);
    });

    els.codeInput.addEventListener('input', function () {
      els.codeInput.value = els.codeInput.value.replace(/\D/g, '').slice(0, 4);
    });

    els.sendBtn.addEventListener('click', sendText);

    els.input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        sendText();
      }
    });

    els.input.addEventListener('input', autoGrow);
    els.input.addEventListener('paste', function (e) {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      const files = [];
      for (const item of items) {
        if (item.type && item.type.indexOf('image/') === 0) {
          const file = item.getAsFile();
          if (file) files.push(file);
        }
      }
      if (files.length) {
        e.preventDefault();
        enqueueFiles(files);
      }
    });

    els.imageBtn.addEventListener('click', function () {
      els.imageFile.click();
    });
    els.videoBtn.addEventListener('click', function () {
      els.videoFile.click();
    });
    els.gifBtn.addEventListener('click', function () {
      els.gifUrl.value = '';
      openModal(els.gifModal);
      setTimeout(function () {
        els.gifUrl.focus();
      }, 30);
    });

    els.imageFile.addEventListener('change', function () {
      if (els.imageFile.files && els.imageFile.files.length) enqueueFiles(Array.from(els.imageFile.files));
      els.imageFile.value = '';
    });
    els.videoFile.addEventListener('change', function () {
      if (els.videoFile.files && els.videoFile.files.length) enqueueFiles(Array.from(els.videoFile.files));
      els.videoFile.value = '';
    });
    els.gifFile.addEventListener('change', function () {
      if (els.gifFile.files && els.gifFile.files.length) enqueueFiles(Array.from(els.gifFile.files));
      els.gifFile.value = '';
    });
    els.gifUploadBtn.addEventListener('click', function () {
      els.gifFile.click();
    });
    els.gifSendBtn.addEventListener('click', sendGifLink);
    els.gifUrl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendGifLink();
      }
    });

    els.fileBtn.addEventListener('click', function () {
      els.fileFile.click();
    });
    els.fileFile.addEventListener('change', function () {
      if (els.fileFile.files && els.fileFile.files.length) enqueueFiles(Array.from(els.fileFile.files));
      els.fileFile.value = '';
    });

    els.joinAvatarBtn.addEventListener('click', function () {
      els.avatarFile.click();
    });
    els.meBtn.addEventListener('click', function () {
      applyAvatarToUI();
      openModal(els.profileModal);
    });
    els.changeAvatarBtn.addEventListener('click', function () {
      els.avatarFile.click();
    });
    els.avatarFile.addEventListener('change', function () {
      const file = els.avatarFile.files && els.avatarFile.files[0];
      if (file) chooseAvatarFile(file);
      els.avatarFile.value = '';
    });

    els.menuNotice.addEventListener('click', function () {
      closeModal(els.menuModal);
      openNoticeSettings();
    });
    els.noticeEnabled.addEventListener('change', function () {
      els.noticeText.disabled = !els.noticeEnabled.checked;
      if (els.noticeEnabled.checked) els.noticeText.focus();
    });
    els.noticeSave.addEventListener('click', saveNoticeSettings);
    els.welcomeOk.addEventListener('click', function () {
      closeModal(els.welcomeModal);
    });

    els.adminLink.addEventListener('click', openAdminEntry);
    els.menuAdmin.addEventListener('click', function () {
      closeModal(els.menuModal);
      openAdminEntry();
    });
    els.adminLoginBtn.addEventListener('click', adminLogin);
    els.adminPasswordInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        adminLogin();
      }
    });
    els.adminLogout.addEventListener('click', adminLogout);
    els.adminLoadBtn.addEventListener('click', adminLoadRoom);
    els.adminRoomCode.addEventListener('input', function () {
      els.adminRoomCode.value = els.adminRoomCode.value.replace(/\D/g, '').slice(0, 4);
    });
    els.adminSaveStyle.addEventListener('click', saveAdminStyle);
    els.adminAvatarBtn.addEventListener('click', function () {
      els.adminAvatarFile.click();
    });
    els.adminAvatarFile.addEventListener('change', function () {
      const file = els.adminAvatarFile.files && els.adminAvatarFile.files[0];
      if (file) uploadAdminAvatarFile(file);
      els.adminAvatarFile.value = '';
    });
    els.adminAvatarClear.addEventListener('click', function () {
      state.adminAppearance = state.adminAppearance || normalizeAppearance(null);
      state.adminAppearance.groupAvatar = '';
      renderGroupAvatarInto(els.adminGroupAvatar, '', '群');
      showToast('群头像已清除，记得保存群样式');
    });

    els.roomCodeBtn.addEventListener('click', copyRoomCode);
    els.moreBtn.addEventListener('click', function () {
      openModal(els.menuModal);
    });
    els.onlineBtn.addEventListener('click', function () {
      renderMembers();
      openModal(els.membersModal);
    });
    els.menuCopy.addEventListener('click', function () {
      closeModal(els.menuModal);
      copyRoomCode();
    });
    els.menuMembers.addEventListener('click', function () {
      closeModal(els.menuModal);
      renderMembers();
      openModal(els.membersModal);
    });
    els.menuLeave.addEventListener('click', leaveRoom);

    els.newMsgBtn.addEventListener('click', function () {
      scrollToBottom(true);
      hideNewPill();
    });

    els.messages.addEventListener('scroll', function () {
      if (isNearBottom()) hideNewPill();
    });

    els.lightboxClose.addEventListener('click', closeLightbox);
    els.lightbox.addEventListener('click', function (e) {
      if (e.target === els.lightbox) closeLightbox();
    });

    document.querySelectorAll('[data-close]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        closeModal(btn.closest('.modal'));
      });
    });

    document.querySelectorAll('.modal').forEach(function (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target === modal) closeModal(modal);
      });
    });

    els.chatView.addEventListener('dragover', function (e) {
      e.preventDefault();
    });
    els.chatView.addEventListener('drop', function (e) {
      e.preventDefault();
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        enqueueFiles(Array.from(e.dataTransfer.files));
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!els.lightbox.hidden) {
        closeLightbox();
        return;
      }
      const openModals = [
        els.gifModal,
        els.membersModal,
        els.menuModal,
        els.profileModal,
        els.noticeModal,
        els.welcomeModal,
        els.adminLoginModal,
        els.adminPanelModal
      ];
      for (const modal of openModals) {
        if (!modal.hidden) {
          closeModal(modal);
          return;
        }
      }
    });
  }

  /* ------------------------------ 启动 ------------------------------ */

  function init() {
    cacheEls();
    bindEvents();

    const identity = readIdentity();
    const lastRoom = (function () {
      try {
        return localStorage.getItem(ROOM_KEY);
      } catch (e) {
        return null;
      }
    })();

    if (identity) {
      const name = identity.name || '同学';
      state.name = name;
      state.avatar = identity.avatar || '';
      els.nameInput.value = name;
      els.codeInput.value = lastRoom || '1111';
      applyAvatarToUI();
      if (lastRoom) {
        enterRoom(lastRoom, name);
        return;
      }
    } else {
      els.codeInput.value = '1111';
      els.nameInput.focus();
      applyAvatarToUI();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
