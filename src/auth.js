const jwt = require('jsonwebtoken');
const { JWT_SECRET, SESSION_SECONDS } = require('./config');
const accounts = require('./store/accounts');

async function authenticateDashboard(username, password) {
  username = String(username || '').trim();
  password = String(password == null ? '' : password);
  if (!username || !password) return { ok: false, message: 'Vui lòng nhập tài khoản và mật khẩu.' };
  const acc = await accounts.verifyPassword(username, password);
  if (!acc) {
    await new Promise(r => setTimeout(r, 250));
    return { ok: false, message: 'Tài khoản hoặc mật khẩu không đúng.' };
  }
  if (acc.active === false) return { ok: false, message: 'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.' };
  const token = jwt.sign({ user: acc.username, role: acc.role }, JWT_SECRET, { expiresIn: SESSION_SECONDS });
  return { ok: true, token, user: acc.username, role: acc.role, expiresIn: SESSION_SECONDS };
}

function verifyToken(token) {
  try {
    const payload = jwt.verify(String(token || ''), JWT_SECRET);
    return { user: payload.user, role: payload.role || 'user' };
  } catch (e) {
    return null;
  }
}

function validateDashboardSession(token) {
  const s = verifyToken(token);
  return s ? { ok: true, user: s.user, role: s.role } : { ok: false };
}

function logoutDashboard() {
  // JWT la stateless - client tu xoa token; khong co gi can lam phia server.
  return { ok: true };
}

function requireAuth(token) {
  const s = verifyToken(token);
  if (!s) throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
  return s;
}

function requireAdmin(token) {
  const s = requireAuth(token);
  if (s.role !== 'admin') throw new Error('Chức năng này chỉ dành cho quản trị viên.');
  return s;
}

module.exports = { authenticateDashboard, validateDashboardSession, logoutDashboard, verifyToken, requireAuth, requireAdmin };
