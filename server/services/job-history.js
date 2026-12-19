'use strict';

const { readDB, writeDB } = require('../data/db');

function clean(value, max = 180) {
  return String(value == null ? '' : value).replace(/[\r\n\t]/g, ' ').trim().slice(0, max);
}
function ensure(db) {
  if (!db.jobHistoryHidden || typeof db.jobHistoryHidden !== 'object' || Array.isArray(db.jobHistoryHidden)) db.jobHistoryHidden = {};
  return db;
}
function list(userId) {
  const uid = clean(userId, 120);
  if (!uid) return [];
  const db = ensure(readDB());
  const rows = Array.isArray(db.jobHistoryHidden[uid]) ? db.jobHistoryHidden[uid] : [];
  return rows.slice(0, 2000);
}
function hide(userId, keys = []) {
  const uid = clean(userId, 120);
  if (!uid) return [];
  const db = ensure(readDB());
  const existing = Array.isArray(db.jobHistoryHidden[uid]) ? db.jobHistoryHidden[uid] : [];
  const map = new Map(existing.map(row => [row.key, row]));
  const at = new Date().toISOString();
  for (const raw of Array.isArray(keys) ? keys.slice(0, 250) : []) {
    const key = clean(raw, 220);
    if (!/^[a-z0-9_-]+:[a-z0-9_-]+$/i.test(key)) continue;
    map.set(key, { key, hiddenAt: at });
  }
  db.jobHistoryHidden[uid] = [...map.values()].sort((a,b) => String(b.hiddenAt).localeCompare(String(a.hiddenAt))).slice(0, 2000);
  writeDB(db);
  return db.jobHistoryHidden[uid];
}
function restoreAll(userId) {
  const uid = clean(userId, 120);
  if (!uid) return [];
  const db = ensure(readDB());
  db.jobHistoryHidden[uid] = [];
  writeDB(db);
  return [];
}

module.exports = { list, hide, restoreAll };
