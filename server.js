const path = require('path');
const express = require('express');
const { PORT } = require('./src/config');
const { dispatch } = require('./src/rpc');
const accounts = require('./src/store/accounts');
const sources = require('./src/store/sources');
const { getDashboardBundle } = require('./src/compute/bundle');

async function seedAdminIfNeeded() {
  // Dong bo (khong chi tao 1 lan) de tu phuc hoi duoc neu truoc do lo dat sai/thua khoang trang.
  const res = await accounts.reconcileAdminFromEnv(process.env.ADMIN_USERNAME, process.env.ADMIN_PASSWORD);
  if (res.skipped) { console.warn(`Bỏ qua đồng bộ tài khoản admin: ${res.message}`); return; }
  if (res.ok) console.log(`Đã đồng bộ tài khoản admin từ biến môi trường: ${String(process.env.ADMIN_USERNAME || '').trim()}`);
  else console.warn(`Không đồng bộ được tài khoản admin: ${res.message}`);
}

async function reconcileSourcesIfNeeded() {
  // Render free khong co o dia ben vung: data/sources.json se mat sau moi lan redeploy. Neu admin
  // da dat bien moi truong SOURCES_JSON, khoi phuc lai ngay khi khoi dong de khong phai khai bao lai.
  const res = await sources.reconcileSourcesFromEnv('system-env');
  if (res.skipped) { console.warn(`Bỏ qua đồng bộ nguồn dữ liệu: ${res.message}`); return; }
  if (!res.ok) { console.warn(`Không đồng bộ được nguồn dữ liệu từ SOURCES_JSON: ${res.message}`); return; }
  console.log(`Đã đồng bộ ${res.count} nguồn dữ liệu từ SOURCES_JSON: ${res.results.map(r => r.month + '=' + (r.ok ? r.status : r.message)).join(', ')}`);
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

// Chan doan khoi tao bao cao, KHONG tra ve du lieu that - chi tra ve trang thai/thoi gian/loi.
app.get('/api/diag/bundle', async (req, res) => {
  const sourceList = (() => { try { return sources.listSources(); } catch (e) { return []; } })();
  const started = Date.now();
  try {
    const timeoutMs = 25000;
    const result = await Promise.race([
      getDashboardBundle('ALL', req.query.month),
      new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT_' + timeoutMs + 'ms')), timeoutMs))
    ]);
    const base = {
      ok: true, tookMs: Date.now() - started,
      sourcesConfigured: sourceList.length,
      resolvedMonth: result.meta.dataMonth, dataMonthLabel: result.meta.dataMonthLabel,
      maxDataDate: result.meta.maxDataDate, sourceRows8901: result.meta.sourceRows8901
    };
    // ?detail=1: them so lieu TONG HOP (khong ten KH/NV/MST) de nghien cuu cau truc du lieu that.
    if (req.query.detail) {
      base.detail = {
        overviewMetrics: result.overview.metrics,
        overviewUnits: (result.overview.units || []).map(u => ({
          unit: u.unit, DVS: u.DVS, CQS: u.CQS, ATTT: u.ATTT, YTS: u.YTS, GDS: u.GDS, QTDN: u.QTDN,
          belowPaceCount: u.belowPaceCount, DVS_achievementYtd: u.DVS_achievementYtd
        })),
        qtdnTotals: result.qtdn.totals,
        qtdnOps: (result.qtdn.ops || []).map(o => ({ unit: o.unit, renewal: o.renewal.achievement, ptm: o.ptm.achievement, hkd: o.hkd.achievement, newBiz: o.newBiz.achievement })),
        b2aTotals: result.b2a.totals,
        b2aUnits: (result.b2a.units || []).map(u => ({ unit: u.unit, totalApproach: u.totalApproach, existingAch: u.existing.achievement, potentialAch: u.potential.achievement })),
        amTotals: result.am.totals,
        amBands: result.am.bands,
        amUnits: result.am.units,
        d8901Kpis: result.d8901.kpis,
        d8901Units: (result.d8901.units || []).map(u => ({ unit: u.unit, transactions: u.transactions, todayTransactions: u.todayTransactions, trend3d: u.trend3d })),
        alertsCategories: result.alerts.categories,
        alertsLevelCounts: { danger: result.alerts.items.filter(x => x.level === 'danger').length, warning: result.alerts.items.filter(x => x.level === 'warning').length },
        bottleneckTop5: (result.alerts.unitTable || []).slice(0, 5).map(x => ({ unit: x.unit, score: x.score, issues: x.issues }))
      };
    }
    res.json(base);
  } catch (e) {
    res.json({
      ok: false, tookMs: Date.now() - started,
      sourcesConfigured: sourceList.length,
      sourcesSummary: sourceList.map(s => ({ month: s.month, status: s.status })),
      error: e.message
    });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

Promise.allSettled([seedAdminIfNeeded(), reconcileSourcesIfNeeded()]).finally(() => {
  app.listen(PORT, () => {
    console.log(`Dashboard DVS dang chay tai http://localhost:${PORT}`);
  });
});
