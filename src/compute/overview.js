const { num, clean, normalizeUnit, isKnownUnit, sumBy, sortUnits, monthElapsed } = require('../util');
const { OVERVIEW_METRICS } = require('../config');

/**
 * Doc 1 sheet ke hoach doanh thu (DTDVS/CQS/ATTT/YTS/GDS/QTDN) - cau truc giong v2_readPlanSheet_.
 * CHI co 1 dong tieu de (khong phai 2 nhu gia dinh ban dau) - loc theo dung danh sach don vi hop le
 * thay vi doan vi tri dong, de khong bi lech/rot don vi khi bo cuc sheet thay doi.
 */
async function readPlanSheet(reader, sheetName) {
  const v = await reader.getRows(sheetName);
  if (!v || v.length < 2) return [];
  const last = Math.min(v.length, 100);
  const out = [];
  for (let i = 1; i < last; i++) {
    const row = v[i] || [];
    const unit = normalizeUnit(row[0]);
    if (!isKnownUnit(unit)) continue;
    const planMonth = num(row[2]);
    const planYtd = num(row[3]);
    const planYear = num(row[4]);
    const actualMonth = num(row[5]);
    const actualYtd = num(row[6]);
    const achMonth = planMonth ? actualMonth / planMonth : 0;
    const achYtd = planYtd ? actualYtd / planYtd : 0;
    const rank = num(row[10]);
    const bscScore = num(row[11]);
    if (!planMonth && !actualMonth && !planYtd && !actualYtd) continue;
    out.push({ unit, planMonth, actualMonth, achievementMonth: achMonth, planYtd, actualYtd, achievementYtd: achYtd, planYear, rank, bscScore });
  }
  return out;
}

async function buildOverview(reader, refDate) {
  const metrics = [];
  const unitMap = {};
  const elapsed = monthElapsed(refDate);

  for (const cfg of OVERVIEW_METRICS) {
    const rows = await readPlanSheet(reader, cfg.sheet);
    const totalPlan = sumBy(rows, 'planMonth');
    const totalActual = sumBy(rows, 'actualMonth');
    const totalPlanYtd = sumBy(rows, 'planYtd');
    const totalActualYtd = sumBy(rows, 'actualYtd');

    metrics.push({
      key: cfg.key, label: cfg.label,
      plan: totalPlan, actual: totalActual,
      achievement: totalPlan ? totalActual / totalPlan : 0,
      planYtd: totalPlanYtd, actualYtd: totalActualYtd,
      achievementYtd: totalPlanYtd ? totalActualYtd / totalPlanYtd : 0,
      paceGap: (totalPlan ? totalActual / totalPlan : 0) - elapsed
    });

    rows.forEach(r => {
      if (!unitMap[r.unit]) unitMap[r.unit] = { unit: r.unit };
      unitMap[r.unit][cfg.key] = r.achievementMonth;
      unitMap[r.unit][cfg.key + '_plan'] = r.planMonth;
      unitMap[r.unit][cfg.key + '_actual'] = r.actualMonth;
      unitMap[r.unit][cfg.key + '_planYtd'] = r.planYtd;
      unitMap[r.unit][cfg.key + '_actualYtd'] = r.actualYtd;
      unitMap[r.unit][cfg.key + '_achievementYtd'] = r.achievementYtd;
      unitMap[r.unit][cfg.key + '_bscScore'] = r.bscScore;
      if (cfg.key === 'DVS') {
        unitMap[r.unit].DVS_bscPlan = r.planYtd;
        unitMap[r.unit].DVS_bscActual = r.actualYtd;
        unitMap[r.unit].DVS_bscAchievement = r.achievementYtd;
      }
    });
  }

  const units = sortUnits(Object.keys(unitMap).map(k => unitMap[k]));
  units.forEach(u => {
    const vals = OVERVIEW_METRICS.map(m => u[m.key]).filter(v => v !== null && v !== undefined && isFinite(v));
    u.avgAchievement = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    u.belowPaceCount = OVERVIEW_METRICS.filter(m => (u[m.key] || 0) < elapsed).length;
    // Dung LUY KE (khong phu thuoc nhip thang) de xep hang/canh bao - tranh truong hop cuoi thang
    // (elapsed=100%) khien moi don vi deu hien "duoi nhip" o ca 6 mang mot cach gia tao.
    u.notAchievedYtdCount = OVERVIEW_METRICS.filter(m => (u[m.key + '_achievementYtd'] || 0) < 1).length;
  });

  return { elapsed, metrics, units };
}

module.exports = { buildOverview, readPlanSheet };
