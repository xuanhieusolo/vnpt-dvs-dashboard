const { SOURCES_FILE } = require('../config');
const { readJson, writeJson } = require('./jsonFile');
const { extractSpreadsheetId, probeSpreadsheet } = require('../sheetsClient');
const { SHEETS } = require('../config');

function requiredSheetNames() {
  return [SHEETS.DVS, SHEETS.CQS, SHEETS.ATTT, SHEETS.YTS, SHEETS.GDS, SHEETS.QTDN, SHEETS.B2A, SHEETS.AM, SHEETS.D8901];
}

function listSources() {
  const rows = readJson(SOURCES_FILE, []);
  return rows.slice().sort((a, b) => String(b.month).localeCompare(String(a.month)));
}

function availableMonthsList() {
  const list = listSources().map(x => ({ month: x.month, label: x.label, ok: x.status === 'OK' }));
  if (!list.length) {
    const now = new Date();
    list.push({ month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`, label: 'Chưa cấu hình nguồn dữ liệu', ok: false, placeholder: true });
  }
  return list;
}

function resolveMonthSource(month) {
  const sources = listSources();
  let picked = month ? sources.find(x => x.month === month) : null;
  if (!picked) picked = sources[0];
  return picked || null; // null = chua cau hinh nguon nao
}

async function testConnection(url) {
  const sheetId = extractSpreadsheetId(url);
  if (!sheetId) return { ok: false, message: 'Không nhận diện được link Google Sheet.' };
  try {
    const probe = await probeSpreadsheet(sheetId, requiredSheetNames());
    return { ok: true, sheetId, missing: probe.missing };
  } catch (e) {
    return { ok: false, message: 'Không đọc được bảng tính: ' + e.message };
  }
}

async function upsertSource({ month, label, url }, username) {
  if (!/^\d{4}-\d{2}$/.test(String(month || ''))) return { ok: false, message: 'Tháng không hợp lệ (định dạng yyyy-MM).' };
  const sheetId = extractSpreadsheetId(url);
  if (!sheetId) return { ok: false, message: 'Không nhận diện được link Google Sheet.' };

  let status = 'OK';
  try {
    const probe = await probeSpreadsheet(sheetId, requiredSheetNames());
    status = probe.missing.length ? ('Thiếu/không đọc được sheet: ' + probe.missing.join(', ')) : 'OK';
  } catch (e) {
    status = 'Lỗi: ' + e.message;
  }

  const rows = readJson(SOURCES_FILE, []);
  const now = new Date().toISOString();
  const idx = rows.findIndex(x => x.month === month);
  const row = { month, label: label || month, url, sheetId, status, updatedBy: username, updatedAt: now };
  if (idx >= 0) rows[idx] = row; else rows.push(row);
  writeJson(SOURCES_FILE, rows);
  return { ok: true, status };
}

function deleteSource(month) {
  const rows = readJson(SOURCES_FILE, []);
  const idx = rows.findIndex(x => x.month === month);
  if (idx < 0) return { ok: false, message: 'Không tìm thấy tháng cần xóa.' };
  rows.splice(idx, 1);
  writeJson(SOURCES_FILE, rows);
  return { ok: true };
}

/**
 * Dong bo nguon du lieu theo thang tu bien moi truong SOURCES_JSON (mang JSON [{month,label,url}]),
 * GOI MOI LAN KHOI DONG SERVER. Day la co che "tu phuc hoi" bat buoc tren PaaS co he thong file tam
 * thoi (vd Render free) - moi lan redeploy, file data/sources.json se bi xoa sach vi nam tren dia
 * tam; chi nhung gi duoc luu lai duoi dang bien moi truong (SOURCES_JSON) moi song sot qua redeploy.
 * Khong xoa cac thang khac dang co san (vd admin moi them qua giao dien trong phien chay hien tai).
 */
async function reconcileSourcesFromEnv(username) {
  const raw = process.env.SOURCES_JSON;
  if (!raw || !raw.trim()) return { ok: true, skipped: true, message: 'Không có SOURCES_JSON.' };
  let list;
  try { list = JSON.parse(raw); } catch (e) { return { ok: false, message: 'SOURCES_JSON không phải JSON hợp lệ: ' + e.message }; }
  if (!Array.isArray(list)) return { ok: false, message: 'SOURCES_JSON phải là một mảng [{month,label,url}].' };
  const results = [];
  for (const item of list) {
    const res = await upsertSource({ month: item.month, label: item.label, url: item.url }, username || 'system-env');
    results.push({ month: item.month, ok: res.ok, status: res.status, message: res.message });
  }
  return { ok: true, count: results.length, results };
}

/** Xuat cau hinh nguon hien tai thanh JSON de admin copy dan vao bien moi truong SOURCES_JSON tren Render. */
function exportSourcesAsEnvJson() {
  return JSON.stringify(listSources().map(x => ({ month: x.month, label: x.label, url: x.url })));
}

module.exports = { listSources, availableMonthsList, resolveMonthSource, testConnection, upsertSource, deleteSource, requiredSheetNames, reconcileSourcesFromEnv, exportSourcesAsEnvJson };
