/**
 * Cache bo nho tam thoi (thay the CacheService cua Apps Script).
 * Song theo tien trinh Node - mat khi restart server, tuong tu cache co TTL ben GAS.
 */
const store = new Map();

function get(key) {
  const row = store.get(key);
  if (!row) return null;
  if (row.exp && row.exp < Date.now()) { store.delete(key); return null; }
  return row.value;
}

function put(key, value, ttlSeconds) {
  store.set(key, { value, exp: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null });
}

function remove(key) { store.delete(key); }
function removeAll(keys) { (keys || []).forEach(remove); }

module.exports = { get, put, remove, removeAll };
