const { monthElapsed, pctText } = require('../util');

function pushAlert(arr, level, category, title, detail, score) {
  arr.push({ level, category, title, detail, score: Math.round(score) });
}

function buildUnitBottleneckTable(overview, qtdn, b2a, am, d8901, elapsed) {
  const units = (overview.units || []).map(x => x.unit);
  const qRev = {}; (qtdn.revenueRows || []).forEach(x => qRev[x.unit] = x);
  const qOps = {}; (qtdn.ops || []).forEach(x => qOps[x.unit] = x);
  const bMap = {}; (b2a.units || []).forEach(x => bMap[x.unit] = x);
  const aMap = {}; (am.rows || []).forEach(x => (aMap[x.unit] || (aMap[x.unit] = [])).push(x));
  const sMap = {}; (d8901.units || []).forEach(x => sMap[x.unit] = x);
  return units.map(unit => {
    const o = (overview.units || []).find(x => x.unit === unit) || {}; const q = qOps[unit] || {}; const r = qRev[unit] || {}; const b = bMap[unit] || {};
    const aa = aMap[unit] || [], ss = sMap[unit] || {}; const issues = [];
    const dvs = Number(o.DVS || 0), dvsYtd = Number(o.DVS_achievementYtd || 0);
    if (dvs < elapsed) issues.push('DT DVS tháng ' + pctText(dvs));
    if (dvsYtd < 1) issues.push('DT DVS lũy kế ' + pctText(dvsYtd));
    [['GH', q.renewal], ['PTM', q.ptm], ['HKD', q.hkd], ['DN MTL', q.newBiz]].forEach(z => { if (z[1] && z[1].achievement < elapsed) issues.push(z[0] + ' ' + pctText(z[1].achievement)); });
    const b2aApproach = Number(b.totalApproach || 0); const b2aExistingAch = Number((b.existing && b.existing.achievement) || 0);
    if (b2aApproach === 0) issues.push('B2A chưa tiếp cận'); else if (b2aExistingAch < elapsed * .6) issues.push('B2A HH ' + pctText(b2aExistingAch));
    const lowAM = aa.filter(x => x.revenueTotal < 10000000).sort((x, y) => x.revenueTotal - y.revenueTotal);
    if (lowAM.length) issues.push(lowAM.length + ' AM DT <10tr');
    if ((ss.todayTransactions || 0) === 0) issues.push('Hôm nay chưa phát sinh');
    let score = issues.length * 10 + (dvs < elapsed ? 15 : 0) + (dvsYtd < 1 ? 8 : 0) + (lowAM.length ? Math.min(lowAM.length, 5) * 2 : 0);
    return {
      unit, score, issues, dvsMonth: dvs, dvsYtd: dvsYtd, qtdnMonth: r.achievementMonth || 0,
      renewal: (q.renewal && q.renewal.achievement) || 0, ptm: (q.ptm && q.ptm.achievement) || 0,
      hkd: (q.hkd && q.hkd.achievement) || 0, newBiz: (q.newBiz && q.newBiz.achievement) || 0,
      b2aApproach: b.totalApproach || 0, b2aAchievement: b.totalPlan ? b.totalActual / b.totalPlan : 0,
      transactions: ss.transactions || 0, todayTransactions: ss.todayTransactions || 0, trend3d: ss.trend3d,
      lowAM: lowAM.slice(0, 8).map(x => ({ name: x.name, revenue: x.revenueTotal, status: x.status }))
    };
  }).sort((a, b) => b.score - a.score);
}

function buildExecutiveAlerts(overview, qtdn, b2a, am, d8901, refDate) {
  const elapsed = monthElapsed(refDate), alerts = [];

  overview.metrics.forEach(m => {
    if (m.achievement < elapsed - 0.10) pushAlert(alerts, 'danger', 'Kế hoạch DT', m.label + ' chậm tiến độ', 'TLHT ' + pctText(m.achievement) + '; nhịp thời gian ' + pctText(elapsed) + '.', 100 + (elapsed - m.achievement) * 100);
    else if (m.achievement < elapsed) pushAlert(alerts, 'warning', 'Kế hoạch DT', m.label + ' dưới nhịp tháng', 'TLHT ' + pctText(m.achievement) + '; nhịp thời gian ' + pctText(elapsed) + '.', 70 + (elapsed - m.achievement) * 100);
  });

  overview.units.forEach(u => {
    if (u.belowPaceCount >= 4) pushAlert(alerts, 'danger', 'Địa bàn', u.unit + ' chậm nhiều nhóm DT', u.belowPaceCount + '/6 nhóm đang dưới nhịp thời gian tháng.', 90 + u.belowPaceCount);
  });

  qtdn.ops.forEach(u => {
    const metrics = [['Gia hạn CNTT', u.renewal ? u.renewal.achievement : 0], ['PTM QTDN', u.ptm ? u.ptm.achievement : 0], ['HKD', u.hkd ? u.hkd.achievement : 0], ['DN MTL', u.newBiz ? u.newBiz.achievement : 0]];
    const low = metrics.filter(x => x[1] < elapsed);
    if (low.length >= 3) pushAlert(alerts, 'danger', 'QTDN', u.unit + ' yếu nhiều KPI QTDN', low.map(x => x[0] + ' ' + pctText(x[1])).join(' • '), 95 + low.length);
  });

  b2a.units.forEach(u => {
    if (u.totalApproach === 0) pushAlert(alerts, 'danger', 'B2A', u.unit + ' chưa tiếp cận B2A', 'Chưa ghi nhận khách hàng hiện hữu/tiềm năng trong tháng.', 96);
    else if ((((u.existing && u.existing.achievement) || 0) + ((u.potential && u.potential.achievement) || 0)) / 2 < elapsed * 0.5)
      pushAlert(alerts, 'warning', 'B2A', u.unit + ' B2A rất thấp', 'Tiếp cận ' + u.totalApproach + ' KH; tiến độ thấp so với thời gian tháng.', 75);
  });

  am.rows.forEach(a => {
    if (a.revenueTotal <= 0) pushAlert(alerts, 'warning', 'AM', a.name + ' chưa có doanh thu', (a.unit || '') + ' • Chưa có DT theo KQ_AM.', 65);
    else if (a.daysSinceSale !== null && a.daysSinceSale >= 3) pushAlert(alerts, 'warning', 'AM', a.name + ' giảm nhịp bán hàng', (a.unit || '') + ' • ' + a.daysSinceSale + ' ngày chưa phát sinh trên 8901.', 60 + a.daysSinceSale);
  });

  d8901.units.forEach(u => {
    if (u.todayTransactions === 0) pushAlert(alerts, 'warning', '8901', u.unit + ' chưa phát sinh hôm nay', 'Không có PTM/GIAHAN tại ngày dữ liệu mới nhất.', 72);
    if (u.trend3d !== null && u.trend3d <= -0.4) pushAlert(alerts, 'warning', '8901', u.unit + ' giảm >40% nhịp 3 ngày', 'Xu hướng 3 ngày gần nhất: ' + pctText(u.trend3d) + '.', 68 + Math.abs(u.trend3d) * 10);
  });

  alerts.sort((a, b) => b.score - a.score);
  const categories = {};
  alerts.forEach(a => categories[a.category] = (categories[a.category] || 0) + 1);
  const unitTable = buildUnitBottleneckTable(overview, qtdn, b2a, am, d8901, elapsed);
  return { items: alerts.slice(0, 100), categories: Object.keys(categories).map(k => ({ category: k, count: categories[k] })), unitTable };
}

module.exports = { buildExecutiveAlerts, buildUnitBottleneckTable };
