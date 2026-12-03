/**
 * Dispatcher RPC - gan 1:1 voi cac ham "google.script.run.<ten_ham>(...)" ma frontend goi.
 * Giu dung ten + thu tu tham so nhu ban Apps Script de tai su dung frontend hau nhu khong doi.
 */
const auth = require('./auth');
const accounts = require('./store/accounts');
const sources = require('./store/sources');
const bundle = require('./compute/bundle');
const { exportUnitEvaluationWord: exportWord } = require('./export/word');

const methods = {
  authenticateDashboard: ([username, password]) => auth.authenticateDashboard(username, password),

  validateDashboardSession: ([token]) => auth.validateDashboardSession(token),

  logoutDashboard: () => auth.logoutDashboard(),

  getDashboardBundleV2: async ([token, unitFilter, month]) => {
    auth.requireAuth(token);
    return bundle.getDashboardBundle(unitFilter, month);
  },

  get8901DashboardV2: async ([token, filters]) => {
    auth.requireAuth(token);
    return bundle.get8901DashboardOnly(filters || {});
  },

  getAvailableMonths: async ([token]) => {
    auth.requireAuth(token);
    return sources.availableMonthsList();
  },

  getMonthlyTrendSummary: async ([token]) => {
    auth.requireAuth(token);
    return bundle.getMonthlyTrendSummary();
  },

  getMonthlySourcesAdmin: async ([token]) => {
    auth.requireAdmin(token);
    return sources.listSources();
  },

  upsertMonthlySourceAdmin: async ([token, payload]) => {
    const session = auth.requireAdmin(token);
    const res = await sources.upsertSource(payload || {}, session.user);
    if (res.ok && payload && payload.month) bundle.invalidateMonth(payload.month);
    return res;
  },

  deleteMonthlySourceAdmin: async ([token, month]) => {
    auth.requireAdmin(token);
    const res = sources.deleteSource(month);
    if (res.ok) bundle.invalidateMonth(month);
    return res;
  },

  testMonthlySourceConnection: async ([token, url]) => {
    auth.requireAdmin(token);
    return sources.testConnection(url);
  },

  exportSourcesEnvJson: async ([token]) => {
    auth.requireAdmin(token);
    return { ok: true, json: sources.exportSourcesAsEnvJson() };
  },

  listAccountsAdmin: async ([token]) => {
    auth.requireAdmin(token);
    return accounts.publicAccounts();
  },

  upsertAccountAdmin: async ([token, payload]) => {
    const session = auth.requireAdmin(token);
    return accounts.upsertAccount(payload || {}, session.user);
  },

  deleteAccountAdmin: async ([token, username]) => {
    const session = auth.requireAdmin(token);
    return accounts.deleteAccount(username, session.user);
  },

  exportUnitEvaluationWord: async ([token, unitFilter, month]) => {
    const session = auth.requireAuth(token);
    return exportWord(session, unitFilter, month);
  }
};

async function dispatch(methodName, args) {
  const fn = methods[methodName];
  if (!fn) {
    const err = new Error('Không tìm thấy phương thức: ' + methodName);
    err.status = 404;
    throw err;
  }
  return fn(args || []);
}

module.exports = { dispatch };
