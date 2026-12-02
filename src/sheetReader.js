/**
 * "Tai doc" cho 1 spreadsheet: nho (memoize) ket qua doc tung tab trong pham vi 1 lan dung,
 * tranh goi lai Google nhieu lan cho cung 1 tab trong cung 1 request (vd QTDN dung 2 lan).
 */
const { fetchSheetRows } = require('./sheetsClient');

function createReader(spreadsheetId) {
  const memo = new Map();
  return {
    spreadsheetId,
    async getRows(sheetName) {
      if (!memo.has(sheetName)) {
        memo.set(sheetName, fetchSheetRows(spreadsheetId, sheetName));
      }
      return memo.get(sheetName);
    }
  };
}

module.exports = { createReader };
