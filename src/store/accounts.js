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
  username = String(username || '').trim();
  password = String(password || '').trim();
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

/**
 * Dong bo tai khoan admin tu bien moi truong MOI LAN server khoi dong (khong chi khi rong).
 * Muc dich: tren PaaS khong co shell (vd Render free), day la cach DUY NHAT nguoi dung tu phuc hoi
 * dang nhap neu lo nhap sai/dinh khoang trang luc dat ADMIN_USERNAME/ADMIN_PASSWORD - chi can sua
 * bien moi truong roi redeploy la tai khoan admin duoc ghi de lai dung gia tri moi, khong can vao
 * duoc giao dien de doi mat khau truoc do.
 * Luu y: neu ai do doi mat khau tai khoan nay qua giao dien Quan tri, mat khau se bi ghi de lai theo
 * bien moi truong trong lan khoi dong ke tiep - day la danh doi chap nhan duoc cho kha nang tu phuc hoi.
 */
async function reconcileAdminFromEnv(usernameRaw, passwordRaw) {
  const username = String(usernameRaw || '').trim();
  const password = String(passwordRaw || '').trim();
  if (!username || !password) return { ok: false, skipped: true, message: 'Thiếu ADMIN_USERNAME/ADMIN_PASSWORD.' };
  return upsertAccount({ username, password, role: 'admin', fullName: 'Quản trị viên', active: true }, 'system-env');
}

module.exports = { listAccounts, findAccount, publicAccounts, verifyPassword, upsertAccount, deleteAccount, ensureSeedAdmin, reconcileAdminFromEnv };
