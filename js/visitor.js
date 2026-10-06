// ============================================================
// visitor.js — 用户身份管理
// 用 localStorage 持久化 UUID，用户无感知但 ID 稳定
// ============================================================

const Visitor = (() => {
  let _id = null;

  async function init() {
    const stored = localStorage.getItem(CONFIG.storage.visitorId);
    if (stored) {
      try {
        const visitor = await DB.getVisitor(stored);
        if (visitor?.id) {
          _id = visitor.id;
          if (_id !== stored) localStorage.setItem(CONFIG.storage.visitorId, _id);
          return _id;
        }
      } catch (err) {
        if (err?.status && err.status >= 500) {
          _id = stored;
          return _id;
        }
      }
      localStorage.removeItem(CONFIG.storage.visitorId);
    }

    let visitor = null;
    try {
      visitor = await DB.createVisitor();
    } catch {
      localStorage.removeItem(CONFIG.storage.visitorId);
    }
    if (!visitor?.id) throw new Error('ensureVisitor returned empty');
    _id = visitor.id;
    localStorage.setItem(CONFIG.storage.visitorId, _id);
    return _id;
  }

  function getId() { return _id; }

  return { init, getId };
})();
