const { num, normalizeUnit, isKnownUnit, sumBy, sortUnits, monthElapsed, colIdx } = require('../util');
const { SHEETS } = require('../config');
const { readPlanSheet } = require('./overview');

function sumNestedMetric(rows, key) {
  rows = Array.isArray(rows) ? rows : [];
  const plan = rows.reduce((s, r) => s + (r && r[key] ? Number(r[key].plan || 0) : 0), 0);
  const actual = rows.reduce((s, r) => s + (r && r[key] ? Number(r[key].actual || 0) : 0), 0);
  return { plan, actual, achievement: plan ? actual / plan : 0 };
}

async function buildQTDN(reader, refDate) {
  const revenueRows = await readPlanSheet(reader, SHEETS.QTDN);
  const v = await reader.getRows(SHEETS.QTDN);
  // Block KPI QTDN tong hop: chi 1 dong tieu de, sau do la cac dong don vi roi den dong tong hop/KXD -
  // loc theo dung danh sach don vi hop le thay vi doan vi tri dong (dong tong hop co the ghi "KXĐ"
  // o cot don vi thay vi "Tổng"/"Toàn tỉnh" nen khong the chi loai theo tu khoa).
  const ops = [];
  if (v && v.length > 1) {
    const N = colIdx('N'), O = colIdx('O'), P = colIdx('P'), Q = colIdx('Q'), R = colIdx('R'),
      T = colIdx('T'), U = colIdx('U'), VV = colIdx('V'), W = colIdx('W'),
      Y = colIdx('Y'), Z = colIdx('Z'), AA = colIdx('AA'), AB = colIdx('AB'),
      AD = colIdx('AD'), AE = colIdx('AE'), AF = colIdx('AF'), AG = colIdx('AG');
    for (let i = 1; i < v.length; i++) {
      const row = v[i] || [];
      const unit = normalizeUnit(row[N]);
      if (!isKnownUnit(unit)) continue;
      const ghPlan = num(row[O]), ghRaw = num(row[P]), ghExclude = num(row[Q]), ghActual = num(row[R]);
      const ghScore = num(row[T]), ghRank = num(row[U]);
      const ptmPlan = num(row[VV]), ptmActual = num(row[W]), ptmScore = num(row[Y]), ptmRank = num(row[Z]);
      const hkdPlan = num(row[AA]), hkdActual = num(row[AB]), hkdScore = num(row[AD]), hkdRank = num(row[AE]);
      const dnPlan = num(row[AF]), dnActual = num(row[AG]);
      if (![ghPlan, ghActual, ptmPlan, ptmActual, hkdPlan, hkdActual, dnPlan, dnActual].some(Boolean)) continue;
      ops.push({
        unit,
        renewal: { plan: ghPlan, raw: ghRaw, exclude: ghExclude, actual: ghActual, achievement: ghPlan ? ghActual / ghPlan : 0, bscScore: ghScore, sourceRank: ghRank },
        ptm: { plan: ptmPlan, actual: ptmActual, achievement: ptmPlan ? ptmActual / ptmPlan : 0, bscScore: ptmScore, sourceRank: ptmRank },
        hkd: { plan: hkdPlan, actual: hkdActual, achievement: hkdPlan ? hkdActual / hkdPlan : 0, bscScore: hkdScore, sourceRank: hkdRank },
        newBiz: { plan: dnPlan, actual: dnActual, achievement: dnPlan ? dnActual / dnPlan : 0 }
      });
    }
  }

  const revPlan = sumBy(revenueRows, 'planMonth');
  const revActual = sumBy(revenueRows, 'actualMonth');
  const revPlanYtd = sumBy(revenueRows, 'planYtd');
  const revActualYtd = sumBy(revenueRows, 'actualYtd');

  const opsUnique = [];
  const seen = {};
  sortUnits(ops).forEach(r => {
    const k = String(r.unit || '').toUpperCase();
    if (!k || seen[k]) return;
    seen[k] = true;
    opsUnique.push(r);
  });

  const totalsUnique = {
    revenue: { plan: revPlan, actual: revActual, achievement: revPlan ? revActual / revPlan : 0 },
    revenueYtd: { plan: revPlanYtd, actual: revActualYtd, achievement: revPlanYtd ? revActualYtd / revPlanYtd : 0 },
    renewal: sumNestedMetric(opsUnique, 'renewal'),
    ptm: sumNestedMetric(opsUnique, 'ptm'),
    hkd: sumNestedMetric(opsUnique, 'hkd'),
    newBiz: sumNestedMetric(opsUnique, 'newBiz')
  };

  return {
    elapsed: monthElapsed(refDate),
    revenueRows: sortUnits(revenueRows),
    ops: opsUnique,
    totals: totalsUnique,
    productNarrative: extractNarrative(v)
  };
}

/**
 * Sheet QTDN co san 1 "Bao cao PTM theo dich vu" tu dong (van ban nhieu dong trong 1 o) voi nhan xet
 * va khuyen nghi da duoc kiem chung boi nghiep vu - chi trich xuat nguyen van de hien thi, KHONG tu
 * tinh toan lai tu cac bang so lieu san pham (vd VNPT CA/SmartCA/BHXH...) vi cau truc cac khoi so lap
 * lai nhieu lan va chua the xac dinh chac chan y nghia tung khoi neu khong co xac nhan nghiep vu.
 */
function extractNarrative(v) {
  if (!v) return '';
  for (const row of v) {
    for (const cell of row) {
      if (typeof cell === 'string' && cell.includes('BÁO CÁO PTM THEO DỊCH VỤ')) return cell.trim();
    }
  }
  return '';
}

module.exports = { buildQTDN, sumNestedMetric };
