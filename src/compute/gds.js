const { num, clean, normalizeUnit, isKnownUnit } = require('../util');
const { SHEETS } = require('../config');

/**
 * Doc khoi "PTM GDS THEO DOANH THU DICH VU" nam ben phai bang ke hoach GDS (vuot ngoai 12 cot dau).
 * Dinh vi theo NOI DUNG header (tim marker "PTM GDS"/"DOANH THU DICH VU" roi tim cot "Đơn vị" ke tiep),
 * khong doan vi tri cot co dinh - de khong vo neu sheet chen/xoa cot trong tuong lai.
 */
async function buildGdsServiceBreakdown(reader) {
  const v = await reader.getRows(SHEETS.GDS);
  if (!v || v.length < 2) return { units: [], serviceTotals: [] };
  const header = v[0] || [];

  let markerCol = -1;
  for (let c = 0; c < header.length; c++) {
    if (/PTM GDS|DOANH THU D.CH V.|DOANH THU DỊCH VỤ/i.test(clean(header[c]))) { markerCol = c; break; }
  }
  if (markerCol < 0) return { units: [], serviceTotals: [] };

  let unitCol = -1;
  for (let c = markerCol; c < header.length; c++) {
    if (clean(header[c]) === 'Đơn vị') { unitCol = c; break; }
  }
  if (unitCol < 0) return { units: [], serviceTotals: [] };

  const serviceCols = [];
  for (let c = unitCol + 1; c < header.length; c++) {
    const label = clean(header[c]);
    if (!label) break;
    serviceCols.push({ col: c, label });
  }
  if (!serviceCols.length) return { units: [], serviceTotals: [] };
  const totalCol = serviceCols[serviceCols.length - 1];
  const services = serviceCols.slice(0, -1);

  const units = [];
  for (let i = 1; i < v.length; i++) {
    const row = v[i] || [];
    const unit = normalizeUnit(row[unitCol]);
    if (!isKnownUnit(unit)) continue;
    const byService = {};
    services.forEach(s => { byService[s.label] = num(row[s.col]); });
    const total = num(row[totalCol.col]);
    if (!total && !Object.values(byService).some(Boolean)) continue;
    units.push({ unit, byService, total });
  }

  const serviceTotals = services
    .map(s => ({ service: s.label, total: units.reduce((sum, u) => sum + (u.byService[s.label] || 0), 0) }))
    .filter(s => s.total > 0)
    .sort((a, b) => b.total - a.total);

  return { units: units.sort((a, b) => b.total - a.total), serviceTotals };
}

module.exports = { buildGdsServiceBreakdown };
