const path = require('path');
const express = require('express');
const { PORT } = require('./src/config');
const { dispatch } = require('./src/rpc');
const accounts = require('./src/store/accounts');

async function seedAdminIfNeeded() {
  // Dong bo (khong chi tao 1 lan) de tu phuc hoi duoc neu truoc do lo dat sai/thua khoang trang.
  const res = await accounts.reconcileAdminFromEnv(process.env.ADMIN_USERNAME, process.env.ADMIN_PASSWORD);
  if (res.skipped) { console.warn(`Bỏ qua đồng bộ tài khoản admin: ${res.message}`); return; }
  if (res.ok) console.log(`Đã đồng bộ tài khoản admin từ biến môi trường: ${String(process.env.ADMIN_USERNAME || '').trim()}`);
  else console.warn(`Không đồng bộ được tài khoản admin: ${res.message}`);
}

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/rpc/:method', async (req, res) => {
  try {
    const result = await dispatch(req.params.method, req.body && req.body.args);
    res.json({ result });
  } catch (e) {
    const status = e.status || (/phiên đăng nhập|chỉ dành cho quản trị/i.test(e.message || '') ? 401 : 400);
    res.status(status).json({ error: e.message || String(e) });
  }
});

app.get('/healthz', (req, res) => res.json({ ok: true }));

// Chan doan tu xa, KHONG lo mat khau/username - chi tra ve so luong, do dai, co/khong co khoang trang thua.
app.get('/api/diag', (req, res) => {
  let accountCount = -1, error = null, adminUsernamesFromEnvFound = null;
  const rawUser = process.env.ADMIN_USERNAME || '';
  const rawPass = process.env.ADMIN_PASSWORD || '';
  try {
    const rows = accounts.listAccounts();
    accountCount = rows.length;
    adminUsernamesFromEnvFound = !!rows.find(x => x.username === rawUser.trim());
  } catch (e) { error = e.message; }
  res.json({
    accountCount,
    hasAdminUsernameEnv: !!rawUser,
    hasAdminPasswordEnv: !!rawPass,
    adminUsernameEnvLength: rawUser.length,
    adminUsernameEnvHasWhitespace: rawUser !== rawUser.trim(),
    adminPasswordEnvLength: rawPass.length,
    adminPasswordEnvHasWhitespace: rawPass !== rawPass.trim(),
    adminAccountMatchesEnvUsername: adminUsernamesFromEnvFound,
    dataDir: process.env.DATA_DIR || './data',
    deployedCommit: process.env.RENDER_GIT_COMMIT || null,
    error
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

seedAdminIfNeeded().finally(() => {
  app.listen(PORT, () => {
    console.log(`Dashboard DVS dang chay tai http://localhost:${PORT}`);
  });
});
