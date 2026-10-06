// js/supabase.js
// API 操作封装。所有数据库访问都通过 Cloudflare Pages Functions 代理，
// service key 只存在于服务端。

const DB = (() => {

  // ── 访客相关 ──────────────────────────────────────────────

  async function ensureVisitor(visitorId = '') {
    const res = await fetch(`/api/visitor?action=ensure`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(visitorId ? { visitorId } : {}),
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      const err = new Error(data.error ?? 'visitor call failed');
      err.status = res.status;
      throw err;
    }
    return data.data;
  }

  async function createVisitor() {
    return ensureVisitor();
  }

  async function getVisitor(id) {
    return ensureVisitor(id);
  }

  async function updateCard(visitorId, { nickname, avatarUrl, bio }) {
    const res = await fetch(`/api/visitor?action=updateCard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId, nickname, avatarUrl, bio }),
    });
    const data = await res.json();
    if (!res.ok || data.error) {
      const err = new Error(data.error ?? 'visitor card update failed');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // ── 消息相关 ──────────────────────────────────────────────

  async function sendMessage({ visitorId, content, imageUrl, contact, honeypot }) {
    const res = await fetch('/api/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        visitorId,
        content,
        imageUrl: imageUrl || null,
        contact: contact || null,
        _hp: honeypot || '',   // Honeypot 字段
      }),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error ?? '发送失败');
    return data;
  }

  async function getMyMessages(visitorId) {
    const res = await fetch(`/api/history?visitorId=${encodeURIComponent(visitorId)}`);
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error ?? 'history fetch failed');
    return data;
  }

  // ── 管理员操作（通过 /api/admin 代理，不需要 secret key）──

  async function _adminCall(action, payload = {}) {
    const password = sessionStorage.getItem('mssk_admin_pw');
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, action, payload }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error ?? 'admin call failed');
    return data.data;
  }

  async function adminGetAllMessages({ unreadOnly = false, showBlocked = false, showWordBlocked = false } = {}) {
    return _adminCall('getMessages', { unreadOnly, showBlocked, showWordBlocked });
  }

  async function adminGetStats() {
    return _adminCall('getStats');
  }

  async function adminMarkRead(messageId) {
    return _adminCall('markRead', { messageId });
  }

  async function adminBlockVisitor(visitorId, block = true, syncMessages = false) {
    return _adminCall('blockVisitor', { visitorId, block, blockMessages: syncMessages ? block : undefined });
  }

  async function adminBlockMessage(messageId, block = true) {
    return _adminCall('blockMessage', { messageId, block });
  }

  async function adminSaveNote(visitorId, note) {
    return _adminCall('saveNote', { visitorId, note });
  }

  async function adminGetReplies(messageId) {
    return _adminCall('getReplies', { messageId });
  }

  async function adminAddReply(messageId, content, contact, originalContent, sendEmail = false) {
    return _adminCall('addReply', { messageId, content, contact, originalContent, sendEmail });
  }

  async function adminEditReply(replyId, content) {
    return _adminCall('editReply', { replyId, content });
  }

  async function adminDeleteReply(replyId) {
    return _adminCall('deleteReply', { replyId });
  }

  // 用户端：获取某条消息的回复（通过 /api/history 净化返回）
  async function getReplies(visitorId, messageId) {
    const params = new URLSearchParams({ visitorId, messageId });
    const res = await fetch(`/api/history?${params}`);
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error ?? 'replies fetch failed');
    return data;
  }

  async function adminGetBlockedWords() {
    return _adminCall('getBlockedWords');
  }

  async function adminAddBlockedWord(word) {
    return _adminCall('addBlockedWord', { word });
  }

  async function adminDeleteBlockedWord(wordId) {
    return _adminCall('deleteBlockedWord', { wordId });
  }

  async function adminReleaseWordBlocked(messageId) {
    return _adminCall('releaseWordBlocked', { messageId });
  }

  async function adminSetPublic(messageId, isPublic) {
    return _adminCall('setPublic', { messageId, isPublic });
  }

  async function adminSetPinned(messageId, pinned) {
    return _adminCall('setPinned', { messageId, pinned });
  }

  async function adminSetFeatured(messageId, featured) {
    return _adminCall('setFeatured', { messageId, featured });
  }

  async function adminGetFeaturedMessages() {
    return _adminCall('getFeaturedMessages');
  }

  async function adminGetVisitorStats() {
    return _adminCall('getVisitorStats');
  }

  async function adminGetSettings() {
    return _adminCall('getSettings');
  }

  async function adminSaveSetting(key, value) {
    return _adminCall('saveSetting', { key, value });
  }

  return {
    createVisitor, getVisitor, updateCard,
    sendMessage, getMyMessages, getReplies,
    adminGetAllMessages, adminGetStats, adminGetVisitorStats,
    adminMarkRead, adminBlockVisitor, adminBlockMessage, adminSaveNote,
    adminGetReplies, adminAddReply, adminEditReply, adminDeleteReply,
    adminSetPublic, adminSetPinned, adminSetFeatured, adminGetFeaturedMessages,
    adminGetBlockedWords, adminAddBlockedWord, adminDeleteBlockedWord, adminReleaseWordBlocked,
    adminGetSettings, adminSaveSetting,
  };
})();
