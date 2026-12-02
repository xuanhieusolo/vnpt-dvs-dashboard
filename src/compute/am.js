const { clean, num, normalizeUnitCodeOrName, groupBy, sumBy, sortUnits, stripDate, endOfDay } = require('../util');
const { SHEETS } = require('../config');

function revenueBand(v) {
  if (v <= 0) return 'Chưa có DT';
  if (v < 5000000) return '< 5 triệu';
  if (v < 10000000) return '5–10 triệu';
  if (v < 15000000) return '10–15 triệu';
  return '≥ 15 triệu';
}
function amStatus(a) {
  if (a.revenueTotal <= 0 && a.transactions <= 0) return 'Chưa có sản lượng';
  if (a.daysSinceSale !== null && a.daysSinceSale >= 3) return 'Không có sản lượng ≥3 ngày';
  if (a.revenueTotal < 5000000) return 'DT dưới 5 triệu';
  if (a.revenueTotal >= 15000000) return 'Tốt';
  return 'Đang thực hiện';
}

async function buildAMProductivity(reader, base8901, refDate) {
  const v = await reader.getRows(SHEETS.AM);
  const amRows = [];
  if (v && v.length) {
    const last = Math.min(v.length, 500);
    for (let i = 1; i < last; i++) {
      const row = v[i] || [];
      const code = clean(row[1]);
      const name = clean(row[2]);
      const unitRaw = clean(row[3]);
      const channel = clean(row[4]);
      if (!name || (channel && channel.toUpperCase() !== 'AM')) continue;
      const unit = normalizeUnitCodeOrName(unitRaw);
      amRows.push({
        code, name, unit,
        revenuePTM: num(row[5]), revenueRenewal: num(row[6]), revenueSelf: num(row[7]),
        revenueTotal: num(row[8]), rank: num(row[9]), revenuePTMQTDN: num(row[10]),
        rankPTM: num(row[11]), evaluation: clean(row[12])
      });
    }
  }

  const start = new Date(refDate.getFullYear(), refDate.getMonth(), 1);
  const rows8901 = base8901.rows.filter(r => r.date >= start && r.date <= endOfDay(refDate));
  const byCode = groupBy(rows8901, r => r.employeeCode || '');
  const byName = groupBy(rows8901, r => r.employee || '');

  amRows.forEach(a => {
    let tx = (a.code && byCode[a.code]) ? byCode[a.code] : (byName[a.name] || []);
    const daySet = {}; tx.forEach(r => daySet[r.date.toISOString().slice(0, 10)] = true);
    const last = tx.length ? new Date(Math.max.apply(null, tx.map(r => r.date.getTime()))) : null;
    a.transactions = tx.length;
    a.ptmCount = tx.filter(r => r.type === 'PTM').length;
    a.renewalCount = tx.filter(r => r.type === 'GIAHAN').length;
    a.activeDays = Object.keys(daySet).length;
    a.txPerActiveDay = a.activeDays ? a.transactions / a.activeDays : 0;
    a.txPerCalendarDay = refDate.getDate() ? a.transactions / refDate.getDate() : 0;
    a.revenue8901 = sumBy(tx, 'revenue');
    a.lastSaleDate = last ? last.toISOString().slice(0, 10) : '';
    a.daysSinceSale = last ? Math.floor((stripDate(refDate) - stripDate(last)) / 86400000) : null;
    a.band = revenueBand(a.revenueTotal);
    a.status = amStatus(a);
  });

  const bands = { 'Chưa có DT': 0, '< 5 triệu': 0, '5–10 triệu': 0, '10–15 triệu': 0, '≥ 15 triệu': 0 };
  amRows.forEach(a => bands[a.band] = (bands[a.band] || 0) + 1);

  const units = {};
  amRows.forEach(a => {
    if (!units[a.unit]) units[a.unit] = { unit: a.unit, amCount: 0, revenueTotal: 0, transactions: 0, noRevenue: 0 };
    units[a.unit].amCount++;
    units[a.unit].revenueTotal += a.revenueTotal;
    units[a.unit].transactions += a.transactions;
    if (a.revenueTotal <= 0) units[a.unit].noRevenue++;
  });
  Object.values(units).forEach(x => {
    x.avgRevenue = x.amCount ? x.revenueTotal / x.amCount : 0;
    x.avgTransactions = x.amCount ? x.transactions / x.amCount : 0;
    x.noRevenueRate = x.amCount ? x.noRevenue / x.amCount : 0;
  });

  return {
    totals: {
      amCount: amRows.length,
      revenueTotal: sumBy(amRows, 'revenueTotal'),
      revenuePTM: sumBy(amRows, 'revenuePTM'),
      revenueRenewal: sumBy(amRows, 'revenueRenewal'),
      revenueSelf: sumBy(amRows, 'revenueSelf'),
      revenuePTMQTDN: sumBy(amRows, 'revenuePTMQTDN'),
      transactions: sumBy(amRows, 'transactions'),
      activeAM: amRows.filter(a => a.revenueTotal > 0 || a.transactions > 0).length,
      noRevenueAM: amRows.filter(a => a.revenueTotal <= 0).length
    },
    bands: Object.keys(bands).map(k => ({ band: k, count: bands[k] })),
    units: sortUnits(Object.values(units)),
    rows: amRows.sort((a, b) => b.revenueTotal - a.revenueTotal || b.transactions - a.transactions)
  };
}

module.exports = { buildAMProductivity };
