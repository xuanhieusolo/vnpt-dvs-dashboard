const cache = require('../cache');
const { createReader } = require('../sheetReader');
const { CACHE_SECONDS } = require('../config');
const sources = require('../store/sources');
const { normalizeUnitFilter, isoDate, formatMonthLabel, sumBy } = require('../util');
const { buildOverview, readPlanSheet } = require('./overview');
const { SHEETS } = require('../config');
const { buildQTDN, sumNestedMetric } = require('./qtdn');
const { buildB2A } = require('./b2a');
const { buildAMProductivity } = require('./am');
const { get8901Base, build8901Dashboard } = require('./d8901');
const { buildExecutiveAlerts } = require('./alerts');
const { buildGdsServiceBreakdown } = require('./gds');

function qtdnTotalsFromFiltered(revenueRows, ops) {
  const pm = sumBy(revenueRows, 'planMonth'), am = sumBy(revenueRows, 'actualMonth');
  const py = sumBy(revenueRows, 'planYtd'), ay = sumBy(revenueRows, 'actualYtd');
  return {
    revenue: { plan: pm, actual: am, achievement: pm ? am / pm : 0 },
    revenueYtd: { plan: py, actual: ay, achievement: py ? ay / py : 0 },
    renewal: sumNestedMetric(ops, 'renewal'), ptm: sumNestedMetric(ops, 'ptm'), hkd: sumNestedMetric(ops, 'hkd'), newBiz: sumNestedMetric(ops, 'newBiz')
  };
}
function b2aTotalsFromUnits(units) {
  const t = { existingPlan: 0, existingActual: 0, existingSuccess: 0, potentialPlan: 0, potentialActual: 0, potentialSuccess: 0 };
  units.forEach(x => {
    t.existingPlan += x.existing.plan; t.existingActual += x.existing.actual; t.existingSuccess += x.existing.success;
    t.potentialPlan += x.potential.plan; t.potentialActual += x.potential.actual; t.potentialSuccess += x.potential.success;
  });
  t.totalPlan = t.existingPlan + t.potentialPlan; t.totalActual = t.existingActual + t.potentialActual; t.totalSuccess = t.existingSuccess + t.potentialSuccess;
  t.achievement = t.totalPlan ? t.totalActual / t.totalPlan : 0; t.successRate = t.totalActual ? t.totalSuccess / t.totalActual : 0;
  return t;
}
function amBandsFromRows(rows) {
  const b = { 'Chưa có DT': 0, '< 5 triệu': 0, '5–10 triệu': 0, '10–15 triệu': 0, '≥ 15 triệu': 0 };
  rows.forEach(a => b[a.band] = (b[a.band] || 0) + 1);
  return Object.keys(b).map(k => ({ band: k, count: b[k] }));
}
function amTotalsFromRows(rows) {
  return {
    amCount: rows.length, revenueTotal: sumBy(rows, 'revenueTotal'), revenuePTM: sumBy(rows, 'revenuePTM'),
    revenueRenewal: sumBy(rows, 'revenueRenewal'), revenueSelf: sumBy(rows, 'revenueSelf'), revenuePTMQTDN: sumBy(rows, 'revenuePTMQTDN'),
    transactions: sumBy(rows, 'transactions'), activeAM: rows.filter(a => a.revenueTotal > 0 || a.transactions > 0).length, noRevenueAM: rows.filter(a => a.revenueTotal <= 0).length
  };
}

function applyGlobalUnitFilter(base, unitFilter, base8901) {
  unitFilter = normalizeUnitFilter(unitFilter);
  if (unitFilter === 'ALL') {
    base.meta.selectedUnit = 'ALL';
    return base;
  }
  const out = JSON.parse(JSON.stringify(base));
  out.meta.selectedUnit = unitFilter;

  const ou = (base.overview.units || []).find(x => x.unit === unitFilter);
  out.overview.units = ou ? [ou] : [];
  out.overview.metrics = (base.overview.metrics || []).map(m => {
    const u = ou || {};
    const plan = Number(u[m.key + '_plan'] || 0), actual = Number(u[m.key + '_actual'] || 0);
    const planYtd = Number(u[m.key + '_planYtd'] || 0), actualYtd = Number(u[m.key + '_actualYtd'] || 0);
    return Object.assign({}, m, { plan, actual, achievement: plan ? actual / plan : 0, planYtd, actualYtd, achievementYtd: planYtd ? actualYtd / planYtd : 0, paceGap: (plan ? actual / plan : 0) - base.overview.elapsed });
  });

  out.qtdn.revenueRows = (base.qtdn.revenueRows || []).filter(x => x.unit === unitFilter);
  out.qtdn.ops = (base.qtdn.ops || []).filter(x => x.unit === unitFilter);
  out.qtdn.totals = qtdnTotalsFromFiltered(out.qtdn.revenueRows, out.qtdn.ops);

  out.b2a.units = (base.b2a.units || []).filter(x => x.unit === unitFilter);
  out.b2a.employees = (base.b2a.employees || []).filter(x => x.unit === unitFilter);
  out.b2a.totals = b2aTotalsFromUnits(out.b2a.units);

  out.am.rows = (base.am.rows || []).filter(x => x.unit === unitFilter);
  out.am.units = (base.am.units || []).filter(x => x.unit === unitFilter);
  out.am.bands = amBandsFromRows(out.am.rows);
  out.am.totals = amTotalsFromRows(out.am.rows);

  if (out.gds) out.gds.units = (base.gds.units || []).filter(x => x.unit === unitFilter);

  if (base8901) out.d8901 = build8901Dashboard(base8901.rows, base8901.maxDate || new Date(), { unit: unitFilter });
  else {
    out.d8901.units = (base.d8901.units || []).filter(x => x.unit === unitFilter);
    out.d8901.employees = (base.d8901.employees || []).filter(x => x.unit === unitFilter);
  }
  out.alerts = buildExecutiveAlerts(out.overview, out.qtdn, out.b2a, out.am, out.d8901, new Date(out.meta.maxDataDate + 'T12:00:00'));
  return out;
}

async function getDashboardBundle(unitFilter, month) {
  unitFilter = normalizeUnitFilter(unitFilter);
  const src = sources.resolveMonthSource(month);
  if (!src) {
    const err = new Error('Chưa có nguồn dữ liệu nào được cấu hình. Vào tab Quản trị hệ thống để khai báo link Google Sheet SL theo tháng.');
    err.code = 'NO_SOURCE';
    throw err;
  }
  const sid = src.sheetId;
  const cacheKey = 'DVS_BUNDLE_' + src.month;
  const cached = cache.get(cacheKey);
  if (cached) {
    if (unitFilter === 'ALL') return applyGlobalUnitFilter(cached, unitFilter);
    const reader = createReader(sid);
    const base8901 = await get8901Base(reader, CACHE_SECONDS);
    return applyGlobalUnitFilter(cached, unitFilter, base8901);
  }

  const reader = createReader(sid);
  const base8901 = await get8901Base(reader, CACHE_SECONDS);
  const refDate = base8901.maxDate || new Date();

  const overview = await buildOverview(reader, refDate);
  const qtdn = await buildQTDN(reader, refDate);
  const b2a = await buildB2A(reader, refDate);
  const am = await buildAMProductivity(reader, base8901, refDate);
  const d8901 = build8901Dashboard(base8901.rows, refDate, {});
  const alerts = buildExecutiveAlerts(overview, qtdn, b2a, am, d8901, refDate);
  const gds = await buildGdsServiceBreakdown(reader);

  const result = {
    meta: {
      generatedAt: new Date().toISOString(),
      maxDataDate: isoDate(refDate),
      monthLabel: formatMonthLabel(refDate),
      sourceRows8901: base8901.rows.length,
      units: require('../config').UNIT_ORDER.slice(),
      selectedUnit: 'ALL',
      dataMonth: src.month,
      dataMonthLabel: src.label,
      dataSourceOk: src.status === 'OK',
      availableMonths: sources.availableMonthsList()
    },
    overview, qtdn, b2a, am, d8901, alerts, gds
  };

  cache.put(cacheKey, result, CACHE_SECONDS);
  return applyGlobalUnitFilter(result, unitFilter, base8901);
}

async function get8901DashboardOnly(filters) {
  filters = filters || {};
  const src = sources.resolveMonthSource(filters.month);
  if (!src) {
    const err = new Error('Chưa có nguồn dữ liệu nào được cấu hình.');
    err.code = 'NO_SOURCE';
    throw err;
  }
  const reader = createReader(src.sheetId);
  const base = await get8901Base(reader, CACHE_SECONDS);
  return build8901Dashboard(base.rows, base.maxDate || new Date(), filters);
}

function invalidateMonth(month) {
  cache.remove('DVS_BUNDLE_' + month);
}

/**
 * Tong hop xu huong DVS qua cac thang da cau hinh (de phuc vu "phan tich ket qua theo tung thang").
 * Chi doc sheet DTDVS cua tung thang (nhe, khong tai toan bo bundle) - du lieu that 100%, khong suy dien.
 */
async function getMonthlyTrendSummary() {
  const list = sources.listSources();
  const results = [];
  for (const src of list) {
    try {
      const reader = createReader(src.sheetId);
      const rows = await readPlanSheet(reader, SHEETS.DVS);
      const plan = sumBy(rows, 'planMonth'), actual = sumBy(rows, 'actualMonth');
      const planYtd = sumBy(rows, 'planYtd'), actualYtd = sumBy(rows, 'actualYtd');
      results.push({
        month: src.month, label: src.label, ok: true,
        plan, actual, achievement: plan ? actual / plan : 0,
        planYtd, actualYtd, achievementYtd: planYtd ? actualYtd / planYtd : 0
      });
    } catch (e) {
      results.push({ month: src.month, label: src.label, ok: false, error: e.message });
    }
  }
  return results.sort((a, b) => String(a.month).localeCompare(String(b.month)));
}

module.exports = { getDashboardBundle, get8901DashboardOnly, invalidateMonth, getMonthlyTrendSummary };
