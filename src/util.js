/**
 * Ham tien ich dung chung - port tu Code.gs (Apps Script) sang JS thuan.
 * Giu nguyen logic/tu duy xu ly so, ngay, chuoi de dam bao ket qua tinh toan khop ban goc.
 */
const { UNIT_ORDER } = require('./config');

function clean(v) {
  if (v === null || v === undefined) return '';
  const s = String(v).trim();
  return ['#N/A', '#REF!', '#VALUE!', '#NAME?'].indexOf(s) >= 0 ? '' : s;
}

function num(v) {
  if (typeof v === 'number' && isFinite(v)) return v;
  if (v === null || v === undefined || v === '') return 0;
  let s = String(v).trim().replace(/\s/g, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const n = Number(s);
  return isFinite(n) ? n : 0;
}

// Ngay xuat ra tu CSV cua Google Sheet thuong la chuoi hien thi (dd/mm/yyyy theo locale vi-VN),
// nhung mot so truong hop co the la so serial tho (vd khi cell dinh dang General) - xu ly ca hai.
function parseDate(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !isNaN(v)) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
  if (typeof v === 'number' && isFinite(v)) {
    const epoch = Date.UTC(1899, 11, 30);
    const d = new Date(epoch + v * 86400000);
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }
  const s = String(v).trim();
  if (!s) return null;
  let m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  if (/^\d{1,2}\/\d{1,2}\/\d{2}$/.test(s)) {
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/);
    return new Date(2000 + (+m[3]), +m[2] - 1, +m[1]);
  }
  // Du lieu thuc te tu Chitiet_8901 (cot NGAY_CN) xuat ra dang yyyy-mm-dd - parse thu cong tung so
  // (khong dung new Date(chuoi)) de tranh lech ngay do quy doi UTC/gio dia phuong tren server.
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  if (/^\d{4,6}$/.test(s)) {
    const epoch = Date.UTC(1899, 11, 30);
    const d = new Date(epoch + Number(s) * 86400000);
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }
  const d = new Date(s);
  return isNaN(d) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function normalizeUnit(v) {
  let s = clean(v).replace(/^VNPT\s+/i, '').trim();
  const map = { 'Lệ Thuỷ': 'Lệ Thủy', 'TTGP': 'TT GP' };
  return map[s] || s;
}

function normalizeUnitCodeOrName(v) {
  const s = clean(v);
  const map = {
    MHA: 'Minh Hóa', THA: 'Tuyên Hóa', QTH: 'Quảng Trạch', BTH: 'Bố Trạch', DHI: 'Đồng Hới',
    QNH: 'Quảng Ninh', LTY: 'Lệ Thủy', DHA: 'Đông Hà', VLH: 'Vĩnh Linh', GLH: 'Gio Linh',
    TPG: 'Triệu Phong', HLG: 'Hải Lăng', HLA: 'Hải Lăng', HHA: 'Hướng Hóa', TTGP: 'TT GP'
  };
  return map[s] || normalizeUnit(s);
}

function normalizeSegment(v) {
  const s = clean(v).toUpperCase();
  if (!s || s === 'K TÍNH') return 'Khác';
  if (s === 'GOV') return 'CQS';
  return s;
}

function isExcluded8901Service(service) {
  const s = clean(service).toUpperCase().replace(/\s+/g, ' ').trim();
  return s === 'SMARTCA PS';
}

// Dung de loc dong du lieu theo DUNG danh sach don vi hop le, thay vi doan theo vi tri dong co dinh
// (so dong tieu de/dong gop thuc te co the lech so voi gia dinh ban dau khi sheet thay doi bo cuc).
function isKnownUnit(name) {
  return UNIT_ORDER.indexOf(name) >= 0;
}

function normalizeUnitFilter(u) {
  const s = clean(u);
  if (!s || s.toUpperCase() === 'ALL' || s.toUpperCase() === 'TOÀN TỈNH') return 'ALL';
  return normalizeUnitCodeOrName(s);
}

function groupBy(arr, fn) {
  const o = {};
  arr.forEach(x => { const k = fn(x) || 'Khác'; (o[k] || (o[k] = [])).push(x); });
  return o;
}
function sumBy(arr, key) { return arr.reduce((s, x) => s + (Number(x[key]) || 0), 0); }
function uniqueCount(a) { return new Set(a).size; }
function uniqueSorted(a, order) {
  const u = Array.from(new Set(a));
  if (order) {
    const rank = {}; order.forEach((x, i) => rank[x] = i);
    return u.sort((a, b) => (rank[a] ?? 999) - (rank[b] ?? 999) || String(a).localeCompare(String(b), 'vi'));
  }
  return u.sort((a, b) => String(a).localeCompare(String(b), 'vi'));
}
function sortUnits(a) {
  const rank = {}; UNIT_ORDER.forEach((x, i) => rank[x] = i);
  return a.sort((x, y) => (rank[x.unit] ?? 999) - (rank[y.unit] ?? 999) || String(x.unit).localeCompare(String(y.unit), 'vi'));
}
function monthElapsed(d) { return d.getDate() / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); }

function pad2(n) { return String(n).padStart(2, '0'); }
function isoDate(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
function isoDateTime(d) { return `${isoDate(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; }
function stripDate(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
function endOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59); }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function countRange(arr, from, to) {
  const a = stripDate(from), b = stripDate(to);
  return arr.filter(r => { const t = stripDate(r.date); return t >= a && t <= b; }).length;
}
function pctText(v) { return (Number(v || 0) * 100).toFixed(1) + '%'; }
function dateVN(iso) { const p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(iso || ''); }
function formatMonthLabel(d) { return `${pad2(d.getMonth() + 1)}/${d.getFullYear()}`; }
function nowVN() { return new Date(); }

// Chuyen ky tu cot kieu Excel (A, N, AR, AS...) sang chi so 0-based.
function colIdx(letters) {
  let n = 0;
  for (const ch of String(letters).toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function safeFileName(s) {
  return String(s || 'don_vi')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
}

module.exports = {
  clean, num, parseDate, normalizeUnit, normalizeUnitCodeOrName, normalizeSegment,
  isExcluded8901Service, normalizeUnitFilter, isKnownUnit, groupBy, sumBy, uniqueCount, uniqueSorted,
  sortUnits, monthElapsed, isoDate, isoDateTime, stripDate, endOfDay, addDays, countRange,
  pctText, dateVN, formatMonthLabel, nowVN, colIdx, safeFileName
};
