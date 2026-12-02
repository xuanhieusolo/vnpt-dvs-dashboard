/**
 * Doc du lieu Google Sheet CONG KHAI (Anyone with the link - Viewer) qua endpoint gviz CSV.
 * Khong can Service Account / OAuth - don gian, phu hop PaaS, nhung yeu cau Sheet phai
 * duoc chia se o che do "Bat ky ai co duong lien ket" (Viewer) hoac "Xuat ban len web".
 */
const Papa = require('papaparse');

function extractSpreadsheetId(urlOrId) {
  const s = String(urlOrId || '').trim();
  const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (m) return m[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(s)) return s;
  return '';
}

function csvUrl(spreadsheetId, sheetName) {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;
}

/** Tai 1 tab va tra ve ma tran chuoi 2 chieu (giong getValues() cua Apps Script, chi khac la toan chuoi). */
async function fetchSheetRows(spreadsheetId, sheetName) {
  const url = csvUrl(spreadsheetId, sheetName);
  let resp;
  try {
    resp = await fetch(url, { redirect: 'follow' });
  } catch (e) {
    throw new Error(`Không gọi được Google Sheets (lỗi mạng): ${e.message}`);
  }
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`Không đọc được sheet "${sheetName}" (HTTP ${resp.status}). Kiểm tra Sheet đã chia sẻ "Anyone with the link - Viewer" và tên tab đúng chính tả.`);
  }
  const trimmed = text.trim();
  if (trimmed.startsWith('<') || /<html/i.test(trimmed.slice(0, 200))) {
    throw new Error(`Sheet "${sheetName}" chưa công khai hoặc không tồn tại (Google trả về trang HTML thay vì CSV). Hãy chia sẻ Sheet ở chế độ "Anyone with the link - Viewer".`);
  }
  const parsed = Papa.parse(text, { skipEmptyLines: false });
  return parsed.data || [];
}

/** Kiem tra 1 spreadsheet co the doc duoc va liet ke cac tab yeu cau con thieu. */
async function probeSpreadsheet(spreadsheetId, requiredSheetNames) {
  const missing = [];
  for (const name of requiredSheetNames) {
    try {
      const rows = await fetchSheetRows(spreadsheetId, name);
      if (!rows || !rows.length) missing.push(name);
    } catch (e) {
      missing.push(name);
    }
  }
  return { ok: missing.length === 0, missing };
}

module.exports = { extractSpreadsheetId, fetchSheetRows, probeSpreadsheet, csvUrl };
