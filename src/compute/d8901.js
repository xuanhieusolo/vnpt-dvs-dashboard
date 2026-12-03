const {
  clean, num, parseDate, normalizeUnit, normalizeSegment, isExcluded8901Service,
  groupBy, sumBy, uniqueCount, uniqueSorted, isoDate, monthElapsed, stripDate,
  addDays, countRange, colIdx
} = require('../util');
const { SHEETS, UNIT_ORDER, MAX_DETAILS } = require('../config');
const cache = require('../cache');

const COL = {
  type: colIdx('A'), date: colIdx('N'), service: colIdx('M'),
  employeeCodeA: colIdx('AH'), employeeCodeB: colIdx('R'),
  employeeA: colIdx('AI'), employeeB: colIdx('S'),
  revenue: colIdx('AE'), money: colIdx('AO'),
  customerA: colIdx('G'), customerB: colIdx('F'),
  taxIdA: colIdx('J'), taxIdB: colIdx('I'),
  orderType: colIdx('E'), pkg: colIdx('T'), transactionId: colIdx('AG'),
  unit: colIdx('AR'), segment: colIdx('AS')
};

/** Doc toan bo Chitiet_8901 va chuan hoa thanh danh sach giao dich - co cache CACHE_SECONDS theo spreadsheetId. */
async function get8901Base(reader, cacheSeconds) {
  const cacheKey = 'DVS_BASE_8901_' + reader.spreadsheetId;
  const cached = cache.get(cacheKey);
  if (cached) {
    return {
      rows: cached.rows.map(r => Object.assign({}, r, { date: new Date(r.date) })),
      maxDate: cached.maxDate ? new Date(cached.maxDate) : null,
      minDate: cached.minDate ? new Date(cached.minDate) : null
    };
  }

  const v = await reader.getRows(SHEETS.D8901);
  if (!v || v.length < 2) return { rows: [], maxDate: null, minDate: null };

  const rows = [];
  let maxDate = null, minDate = null;
  for (let i = 1; i < v.length; i++) {
    const a = v[i] || [];
    const type = clean(a[COL.type]).toUpperCase();
    if (type !== 'PTM' && type !== 'GIAHAN') continue;
    const date = parseDate(a[COL.date]);
    if (!date) continue;
    const unit = normalizeUnit(a[COL.unit]);
    const segment = normalizeSegment(a[COL.segment]);
    const service = clean(a[COL.service]) || 'Khác';
    if (isExcluded8901Service(service)) continue;
    const employeeCode = clean(a[COL.employeeCodeA]) || clean(a[COL.employeeCodeB]);
    const employee = clean(a[COL.employeeA]) || clean(a[COL.employeeB]);
    const revenue = num(a[COL.revenue]);
    const money = num(a[COL.money]);

    const row = {
      type, date, unit, segment, service, employeeCode, employee, revenue, money,
      customer: clean(a[COL.customerA]) || clean(a[COL.customerB]),
      taxId: clean(a[COL.taxIdA]) || clean(a[COL.taxIdB]),
      orderType: clean(a[COL.orderType]),
      package: clean(a[COL.pkg]),
      transactionId: clean(a[COL.transactionId])
    };
    rows.push(row);
    if (!maxDate || date > maxDate) maxDate = date;
    if (!minDate || date < minDate) minDate = date;
  }

  try {
    const serial = { rows: rows.map(r => Object.assign({}, r, { date: r.date.toISOString() })), maxDate: maxDate ? maxDate.toISOString() : null, minDate: minDate ? minDate.toISOString() : null };
    cache.put(cacheKey, serial, cacheSeconds);
  } catch (e) {}
  return { rows, maxDate, minDate };
}

function normalizeFilters(filters, maxDate) {
  const ref = maxDate || new Date();
  const start = new Date(ref.getFullYear(), ref.getMonth(), 1);
  return {
    fromDate: filters.fromDate || isoDate(start),
    toDate: filters.toDate || isoDate(ref),
    unit: filters.unit || 'ALL',
    segment: filters.segment || 'ALL',
    service: filters.service || 'ALL',
    type: filters.type || 'ALL',
    employee: filters.employee || 'ALL'
  };
}

function buildDaily(rows, fromDate, toDate) {
  const map = {};
  rows.forEach(r => {
    const k = isoDate(r.date);
    if (!map[k]) map[k] = { count: 0, ptm: 0, renewal: 0, revenue: 0, employees: {} };
    const x = map[k]; x.count++; x.revenue += r.revenue || 0;
    if (r.type === 'PTM') x.ptm++; else if (r.type === 'GIAHAN') x.renewal++;
    if (r.employee) x.employees[r.employee] = true;
  });
  const start = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  const finish = new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
  const arr = []; let cum = 0, cumPtm = 0, cumRenewal = 0, cumRev = 0;
  for (let d = new Date(start); d <= finish; d.setDate(d.getDate() + 1)) {
    const k = isoDate(d), x = map[k] || { count: 0, ptm: 0, renewal: 0, revenue: 0, employees: {} };
    cum += x.count; cumPtm += x.ptm; cumRenewal += x.renewal; cumRev += x.revenue;
    arr.push({ date: k, count: x.count, ptm: x.ptm, renewal: x.renewal, revenue: x.revenue, cumulative: cum, cumulativePtm: cumPtm, cumulativeRenewal: cumRenewal, cumulativeRevenue: cumRev, activeEmployees: Object.keys(x.employees).length });
  }
  return arr;
}

// Tang truong hang ngay theo mang (LOAIDHKD) - noi bat QTDN va GDS theo yeu cau, gop phan con lai vao "Khac".
const DAILY_SEGMENT_HIGHLIGHT = ['QTDN', 'GDS', 'CQS', 'YTS'];
function buildDailyBySegment(rows, fromDate, toDate) {
  const start = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  const finish = new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
  const dayKeys = [];
  for (let d = new Date(start); d <= finish; d.setDate(d.getDate() + 1)) dayKeys.push(isoDate(d));

  const segLabel = (seg) => DAILY_SEGMENT_HIGHLIGHT.includes(seg) ? seg : 'Khác';
  const byDaySeg = {};
  rows.forEach(r => {
    const k = isoDate(r.date);
    const seg = segLabel(r.segment || 'Khác');
    byDaySeg[k] = byDaySeg[k] || {};
    byDaySeg[k][seg] = (byDaySeg[k][seg] || 0) + 1;
  });

  const segments = DAILY_SEGMENT_HIGHLIGHT.concat(['Khác']);
  const series = {};
  segments.forEach(seg => { series[seg] = dayKeys.map(k => (byDaySeg[k] || {})[seg] || 0); });

  // Tang truong ngay gan nhat so voi ngay lien truoc (tren tong tat ca mang).
  const totalPerDay = dayKeys.map(k => segments.reduce((s, seg) => s + ((byDaySeg[k] || {})[seg] || 0), 0));
  const lastIdx = totalPerDay.length - 1;
  const today = totalPerDay[lastIdx] || 0;
  const yesterday = lastIdx > 0 ? totalPerDay[lastIdx - 1] : null;
  const dayGrowth = (yesterday !== null && yesterday > 0) ? (today - yesterday) / yesterday : null;

  return { days: dayKeys, segments, series, dayGrowth, todayTotal: today, yesterdayTotal: yesterday };
}

function buildUnits(rows, refDate, unitFilter) {
  const g = groupBy(rows, r => r.unit || 'Khác'), today = isoDate(refDate);
  const out = [];
  const unitList = (unitFilter && unitFilter !== 'ALL') ? [unitFilter] : UNIT_ORDER;
  unitList.forEach(unit => {
    const a = g[unit] || [];
    const tr = a.filter(r => isoDate(r.date) === today);
    const last = a.length ? new Date(Math.max.apply(null, a.map(r => r.date.getTime()))) : null;
    const recent3 = countRange(a, addDays(refDate, -2), refDate);
    const prev3 = countRange(a, addDays(refDate, -5), addDays(refDate, -3));
    out.push({
      unit, transactions: a.length, ptm: a.filter(r => r.type === 'PTM').length, renewal: a.filter(r => r.type === 'GIAHAN').length,
      revenue: sumBy(a, 'revenue'), todayTransactions: tr.length, todayRevenue: sumBy(tr, 'revenue'),
      activeEmployees: uniqueCount(a.map(r => r.employee).filter(Boolean)),
      lastSaleDate: last ? isoDate(last) : '',
      trend3d: prev3 > 0 ? (recent3 - prev3) / prev3 : (recent3 > 0 ? 1 : null)
    });
  });
  return out.sort((a, b) => b.transactions - a.transactions || b.revenue - a.revenue);
}
function buildSegments(rows) {
  const g = groupBy(rows, r => r.segment || 'Khác');
  return Object.keys(g).map(k => {
    const a = g[k];
    return { segment: k, transactions: a.length, ptm: a.filter(r => r.type === 'PTM').length, renewal: a.filter(r => r.type === 'GIAHAN').length, revenue: sumBy(a, 'revenue'), units: uniqueCount(a.map(r => r.unit).filter(Boolean)) };
  }).sort((a, b) => b.transactions - a.transactions);
}
function buildServices(rows) {
  const g = groupBy(rows, r => r.service || 'Khác');
  return Object.keys(g).map(k => {
    const a = g[k];
    return { service: k, transactions: a.length, ptm: a.filter(r => r.type === 'PTM').length, renewal: a.filter(r => r.type === 'GIAHAN').length, revenue: sumBy(a, 'revenue'), units: uniqueCount(a.map(r => r.unit).filter(Boolean)), employees: uniqueCount(a.map(r => r.employee).filter(Boolean)) };
  }).sort((a, b) => b.transactions - a.transactions || b.revenue - a.revenue);
}
function buildEmployees(rows) {
  const named = rows.filter(r => clean(r.employee));
  const g = groupBy(named, r => (r.employee || '') + '||' + (r.unit || ''));
  return Object.keys(g).filter(k => k && !k.startsWith('||')).map(k => {
    const a = g[k], first = a[0];
    return { employee: first.employee || first.employeeCode, employeeCode: first.employeeCode, unit: first.unit, transactions: a.length, ptm: a.filter(r => r.type === 'PTM').length, renewal: a.filter(r => r.type === 'GIAHAN').length, revenue: sumBy(a, 'revenue'), customers: uniqueCount(a.map(r => r.taxId || r.customer).filter(Boolean)) };
  }).sort((a, b) => b.transactions - a.transactions || b.revenue - a.revenue).slice(0, 60);
}
function buildHeatmap(rows, refDate, unitFilter) {
  const days = refDate.getDate(), matrix = {};
  const unitList = (unitFilter && unitFilter !== 'ALL') ? [unitFilter] : UNIT_ORDER;
  unitList.forEach(u => matrix[u] = Array(days).fill(0));
  rows.forEach(r => {
    if (!matrix[r.unit]) return;
    if (r.date.getFullYear() !== refDate.getFullYear() || r.date.getMonth() !== refDate.getMonth()) return;
    matrix[r.unit][r.date.getDate() - 1]++;
  });
  return { days: Array.from({ length: days }, (_, i) => i + 1), units: unitList, matrix };
}
function detailPublic(r) {
  return { date: isoDate(r.date), unit: r.unit, segment: r.segment, type: r.type, service: r.service, employee: r.employee, customer: r.customer, taxId: r.taxId, revenue: r.revenue, money: r.money, transactionId: r.transactionId, orderType: r.orderType };
}

function build8901Dashboard(allRows, maxDate, filters) {
  const f = normalizeFilters(filters, maxDate);
  const from = f.fromDate ? new Date(f.fromDate + 'T00:00:00') : null;
  const to = f.toDate ? new Date(f.toDate + 'T23:59:59') : null;

  const rows = allRows.filter(r => {
    if (from && r.date < from) return false;
    if (to && r.date > to) return false;
    if (f.unit !== 'ALL' && r.unit !== f.unit) return false;
    if (f.segment !== 'ALL' && r.segment !== f.segment) return false;
    if (f.service !== 'ALL' && r.service !== f.service) return false;
    if (f.type !== 'ALL' && r.type !== f.type) return false;
    if (f.employee !== 'ALL' && r.employee !== f.employee) return false;
    return true;
  });
  const refDate = to || maxDate || new Date();
  const todayKey = isoDate(refDate);
  const elapsed = monthElapsed(refDate);

  const daily = buildDaily(rows, from || new Date(refDate.getFullYear(), refDate.getMonth(), 1), to || refDate);
  // Tang truong theo mang: chi loc theo don vi/ngay, KHONG loc theo mang/dich vu/loai, de thay duoc
  // tat ca cac mang canh nhau du dang chon bo loc Mang/Dich vu nao o giao dien.
  const rowsForSegmentTrend = allRows.filter(r => {
    if (from && r.date < from) return false;
    if (to && r.date > to) return false;
    if (f.unit !== 'ALL' && r.unit !== f.unit) return false;
    return true;
  });
  const dailyBySegment = buildDailyBySegment(rowsForSegmentTrend, from || new Date(refDate.getFullYear(), refDate.getMonth(), 1), to || refDate);
  const units = buildUnits(rows, refDate, f.unit);
  const segments = buildSegments(rows);
  const services = buildServices(rows);
  const employees = buildEmployees(rows);
  const heatmap = buildHeatmap(rows, refDate, f.unit);
  const details = rows.slice().sort((a, b) => b.date - a.date).slice(0, MAX_DETAILS).map(detailPublic);

  const todayRows = rows.filter(r => isoDate(r.date) === todayKey);
  return {
    selected: f,
    filters: {
      units: uniqueSorted(allRows.map(r => r.unit).filter(Boolean), UNIT_ORDER),
      segments: uniqueSorted(allRows.map(r => r.segment).filter(Boolean)),
      services: uniqueSorted(allRows.map(r => r.service).filter(Boolean)),
      types: ['PTM', 'GIAHAN'],
      employees: uniqueSorted(allRows.map(r => r.employee).filter(Boolean))
    },
    refDate: isoDate(refDate),
    elapsed,
    kpis: {
      transactions: rows.length,
      ptm: rows.filter(r => r.type === 'PTM').length,
      renewal: rows.filter(r => r.type === 'GIAHAN').length,
      revenue: sumBy(rows, 'revenue'),
      money: sumBy(rows, 'money'),
      todayTransactions: todayRows.length,
      todayRevenue: sumBy(todayRows, 'revenue'),
      uniqueCustomers: uniqueCount(rows.map(r => r.taxId || r.customer).filter(Boolean)),
      activeUnits: uniqueCount(rows.map(r => r.unit).filter(Boolean)),
      activeEmployees: uniqueCount(rows.map(r => r.employee).filter(Boolean))
    },
    daily, dailyBySegment, units, segments, services, employees, heatmap, details
  };
}

module.exports = { get8901Base, build8901Dashboard, buildUnits, buildHeatmap };
