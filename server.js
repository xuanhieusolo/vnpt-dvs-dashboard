const path = require('path');
const express = require('express');
const { PORT } = require('./src/config');
const { dispatch } = require('./src/rpc');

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

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Dashboard DVS dang chay tai http://localhost:${PORT}`);
});
