/**
 * QTB.AI — session store dạng JSON cho một tiến trình Node.
 * Dữ liệu nằm trong DATA_DIR để phiên Google không mất ngay khi server restart.
 * Khi cần scale nhiều instance, nên thay bằng Redis/database session store.
 */
const fs = require("fs");
const path = require("path");
const session = require("express-session");

class FileSessionStore extends session.Store {
  constructor(options = {}) {
    super();
    this.file = options.file;
    this.defaultTtlMs = Number(options.defaultTtlMs) || 7 * 24 * 60 * 60 * 1000;
    if (!this.file) throw new Error("FileSessionStore cần đường dẫn file.");
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    if (!fs.existsSync(this.file)) this._write({});
  }

  _read() {
    try {
      const data = JSON.parse(fs.readFileSync(this.file, "utf8") || "{}");
      return data && typeof data === "object" && !Array.isArray(data) ? data : {};
    } catch (_) {
      return {};
    }
  }

  _write(data) {
    const tmp = `${this.file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    try { fs.chmodSync(this.file, 0o600); } catch (_) { /* Windows/hosting may ignore */ }
  }

  _expiresAt(sess) {
    const cookie = (sess && sess.cookie) || {};
    const explicit = cookie.expires ? new Date(cookie.expires).getTime() : 0;
    if (Number.isFinite(explicit) && explicit > Date.now()) return explicit;
    const maxAge = Number(cookie.originalMaxAge || cookie.maxAge || this.defaultTtlMs);
    return Date.now() + (Number.isFinite(maxAge) && maxAge > 0 ? maxAge : this.defaultTtlMs);
  }

  _cleanup(data) {
    const now = Date.now();
    let changed = false;
    for (const [sid, item] of Object.entries(data)) {
      if (!item || Number(item.expiresAt || 0) <= now) {
        delete data[sid];
        changed = true;
      }
    }
    return changed;
  }

  get(sid, callback) {
    try {
      const data = this._read();
      const changed = this._cleanup(data);
      const item = data[sid];
      if (changed) this._write(data);
      callback(null, item ? item.session : null);
    } catch (err) {
      callback(err);
    }
  }

  set(sid, sess, callback = () => {}) {
    try {
      const data = this._read();
      this._cleanup(data);
      data[sid] = { expiresAt: this._expiresAt(sess), session: sess };
      this._write(data);
      callback(null);
    } catch (err) {
      callback(err);
    }
  }

  touch(sid, sess, callback = () => {}) {
    try {
      const data = this._read();
      this._cleanup(data);
      if (data[sid]) {
        data[sid] = { expiresAt: this._expiresAt(sess), session: sess };
        this._write(data);
      }
      callback(null);
    } catch (err) {
      callback(err);
    }
  }

  destroy(sid, callback = () => {}) {
    try {
      const data = this._read();
      delete data[sid];
      this._write(data);
      callback(null);
    } catch (err) {
      callback(err);
    }
  }

  all(callback = () => {}) {
    try {
      const data = this._read();
      const changed = this._cleanup(data);
      if (changed) this._write(data);
      const sessions = Object.entries(data).map(([sid, item]) => ({ sid, expiresAt: item.expiresAt, session: item.session }));
      callback(null, sessions);
    } catch (err) {
      callback(err);
    }
  }

  clear(callback = () => {}) {
    try {
      this._write({});
      callback(null);
    } catch (err) {
      callback(err);
    }
  }
}

module.exports = FileSessionStore;
