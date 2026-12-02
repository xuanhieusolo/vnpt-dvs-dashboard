const bcrypt = require('bcryptjs');
const { ACCOUNTS_FILE } = require('../config');
const { readJson, writeJson } = require('./jsonFile');

function listAccounts() {
  return readJson(ACCOUNTS_FILE, []);
}

function findAccount(username) {
  return listAccounts().find(x => x.username === username) || null;
}

function publicAccounts() {
  return listAccounts().map(a => ({
    username: a.username, role: a.role, fullName: a.fullName || '', active: a.active !== false, updatedAt: a.updatedAt || ''
  }));
}

async function verifyPassword(username, password) {
  const acc = findAccount(username);
  if (!acc) return null;
  const ok = await bcrypt.compare(password, acc.passwordHash || '');
  if (!ok) return null;
  return acc;
}

async function upsertAccount({ username, password, role, fullName, active }, actingUsername) {
  if (!username) return { ok: false, message: 'Vui lòng nhập tài khoản.' };
  const rows = listAccounts();
  const idx = rows.findIndex(x => x.username === username);
  const now = new Date().toISOString();
  const normalizedRole = role === 'admin' ? 'admin' : 'user';
  const isActive = active === false ? false : true;

  if (idx >= 0) {
    if (password) rows[idx].passwordHash = await bcrypt.hash(password, 10);
    rows[idx].role = normalizedRole;
    rows[idx].fullName = fullName || '';
    rows[idx].active = isActive;
    rows[idx].updatedAt = now;
    rows[idx].updatedBy = actingUsername;
  } else {
    if (!password) return { ok: false, message: 'Vui lòng đặt mật khẩu cho tài khoản mới.' };
    rows.push({
      username, passwordHash: await bcrypt.hash(password, 10), role: normalizedRole,
      fullName: fullName || '', active: isActive, createdAt: now, updatedAt: now, updatedBy: actingUsername
    });
  }
  writeJson(ACCOUNTS_FILE, rows);
  return { ok: true };
}

function deleteAccount(username, actingUsername) {
  if (username === actingUsername) return { ok: false, message: 'Không thể tự xóa tài khoản đang đăng nhập.' };
  const rows = listAccounts();
  const idx = rows.findIndex(x => x.username === username);
  if (idx < 0) return { ok: false, message: 'Không tìm thấy tài khoản.' };
  rows.splice(idx, 1);
  writeJson(ACCOUNTS_FILE, rows);
  return { ok: true };
}

async function ensureSeedAdmin(username, password) {
  const rows = listAccounts();
  if (rows.length) return { ok: true, skipped: true };
  if (!username || !password) return { ok: false, message: 'Thiếu ADMIN_USERNAME/ADMIN_PASSWORD.' };
  rows.push({
    username, passwordHash: await bcrypt.hash(password, 10), role: 'admin',
    fullName: 'Quản trị viên', active: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  });
  writeJson(ACCOUNTS_FILE, rows);
  return { ok: true };
}

module.exports = { listAccounts, findAccount, publicAccounts, verifyPassword, upsertAccount, deleteAccount, ensureSeedAdmin };
