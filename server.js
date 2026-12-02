const path = require('path');
const express = require('express');
const { PORT } = require('./src/config');
const { dispatch } = require('./src/rpc');
const accounts = require('./src/store/accounts');

async function seedAdminIfNeeded() {
  const res = await accounts.ensureSeedAdmin(process.env.ADMIN_USERNAME, process.env.ADMIN_PASSWORD);
  if (res.skipped) return;
  if (res.ok) console.log(`Đã tạo tài khoản admin đầu tiên: ${process.env.ADMIN_USERNAME}`);
  else console.warn(`Không tạo được tài khoản admin đầu tiên: ${res.message} (đặt ADMIN_USERNAME/ADMIN_PASSWORD trong biến môi trường)`);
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

// Chan doan tu xa, KHONG lo mat khau/username - chi tra ve so luong + co/khong co.
app.get('/api/diag', (req, res) => {
  let accountCount = -1, error = null;
  try { accountCount = accounts.listAccounts().length; } catch (e) { error = e.message; }
  res.json({
    accountCount,
    hasAdminUsernameEnv: !!process.env.ADMIN_USERNAME,
    hasAdminPasswordEnv: !!process.env.ADMIN_PASSWORD,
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
