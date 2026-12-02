const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, HeadingLevel,
  AlignmentType, WidthType, BorderStyle, ShadingType
} = require('docx');
const { getDashboardBundle } = require('../compute/bundle');
const { normalizeUnitFilter, safeFileName, pctText, dateVN } = require('../util');

const BLUE = '0066B3';
const NAVY = '1A1A2E';

function numText(v) { return Number(v || 0).toLocaleString('vi-VN', { maximumFractionDigits: 1 }); }
function moneyText(v) { return (Number(v || 0) / 1000000).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' tr.đ'; }
function simpleStatus(v, pace) { v = Number(v || 0); pace = Number(pace || 0); return v >= 1 ? 'Tốt/Đạt' : v >= pace ? 'Đúng nhịp' : 'Cần tập trung'; }
function metricLabel(key, label) {
  const m = { DVS: 'DVS', CQS: 'Chính quyền số', ATTT: 'An toàn thông tin', YTS: 'Y tế số', GDS: 'Giáo dục số', QTDN: 'QTDN' };
  return m[key] || label || key || '';
}
function nameKey(s) { return String(s || '').trim().toUpperCase().replace(/\s+/g, ' '); }

function p(text, opts = {}) {
  return new Paragraph({
    alignment: opts.align || AlignmentType.JUSTIFIED,
    spacing: { before: opts.before ?? 0, after: opts.after ?? 60 },
    children: [new TextRun({ text: text || '', bold: !!opts.bold, italics: !!opts.italics, color: opts.color || NAVY, size: opts.size || 26, font: 'Times New Roman' })]
  });
}
function heading(text) {
  return new Paragraph({
    spacing: { before: 220, after: 120 },
    children: [new TextRun({ text, bold: true, color: BLUE, size: 26, font: 'Times New Roman' })]
  });
}
function bullet(text) {
  return new Paragraph({
    bullet: { level: 0 },
    alignment: AlignmentType.JUSTIFIED,
    spacing: { after: 40 },
    children: [new TextRun({ text: text || '', size: 26, font: 'Times New Roman', color: NAVY })]
  });
}
function cell(text, opts = {}) {
  return new TableCell({
    width: opts.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
    shading: opts.header ? { type: ShadingType.CLEAR, fill: BLUE } : (opts.alt ? { type: ShadingType.CLEAR, fill: 'F4F8FC' } : undefined),
    children: [new Paragraph({
      alignment: opts.header ? AlignmentType.CENTER : (opts.right ? AlignmentType.RIGHT : AlignmentType.LEFT),
      children: [new TextRun({ text: String(text ?? ''), bold: !!opts.header, color: opts.header ? 'FFFFFF' : NAVY, size: 22, font: 'Times New Roman' })]
    })]
  });
}
function table(rows, rightCols = []) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map((r, ri) => new TableRow({
      children: r.map((v, ci) => cell(v, { header: ri === 0, right: ri > 0 && rightCols.includes(ci), alt: ri > 0 && ri % 2 === 0 }))
    }))
  });
}

function buildUnitActions(data, ut) {
  const out = []; const pace = Number((data.overview && data.overview.elapsed) || 0);
  const dvs = ((data.overview.metrics || []).find(x => x.key === 'DVS')) || {};
  if (Number(dvs.achievement || 0) < pace) out.push('Tập trung rà soát các đơn hàng đủ điều kiện hoàn công/ghi nhận doanh thu để cải thiện doanh thu DVS tháng.');
  const q = (data.qtdn && data.qtdn.totals) || {};
  if (Number((q.renewal || {}).achievement || 0) < pace) out.push('Gia hạn CNTT: phân rã tập thuê bao đến từng AM, tiếp cận trước hạn và cập nhật kết quả tư vấn hằng ngày.');
  if (Number((q.ptm || {}).achievement || 0) < pace) out.push('PTM QTDN: tổ chức bán hàng theo tập khách hàng mục tiêu, ưu tiên CKS, BHXH, HDDT và dịch vụ phù hợp từng nhóm khách hàng.');
  if (Number((q.hkd || {}).achievement || 0) < pace) out.push('Hộ kinh doanh: phối hợp cơ quan Thuế, tổ chức ra quân và bám tập HKD chuyển đổi để tăng sản lượng PTM.');
  if (Number((q.newBiz || {}).achievement || 0) < pace) out.push('Doanh nghiệp mới thành lập: tiếp cận và báo cáo 100% trường hợp được giao; tư vấn combo dịch vụ ngay từ lần tiếp cận đầu tiên.');
  const b = (data.b2a && data.b2a.totals) || {};
  if (Number(b.achievement || 0) < pace) out.push('B2A: rà soát khách hàng đã gán, giao kế hoạch tuần cho AM và cập nhật đầy đủ kết quả tiếp cận/bán thành công trên công cụ.');
  if (Number((data.am && data.am.totals && data.am.totals.noRevenueAM) || 0) > 0) out.push('Năng suất AM: giao mục tiêu cụ thể cho AM chưa có doanh thu/DT thấp và kiểm tra kết quả tối thiểu theo tuần.');
  if (Number((data.d8901 && data.d8901.kpis && data.d8901.kpis.todayTransactions) || 0) === 0) out.push('Nhịp bán hàng: tổ chức phát sinh giao dịch hằng ngày, tránh tình trạng nhiều ngày liên tiếp không có PTM/Gia hạn.');
  if (!out.length) out.push('Tiếp tục duy trì nhịp bán hàng, kiểm soát tiến độ từng KPI và hoàn thành cao nhất kế hoạch tháng/lũy kế.');
  return out;
}

async function exportUnitEvaluationWord(session, unitFilter, month) {
  const unit = normalizeUnitFilter(unitFilter);
  if (unit === 'ALL') return { ok: false, message: 'Vui lòng chọn một đơn vị trước khi xuất báo cáo.' };

  const data = await getDashboardBundle(unit, month);
  const refDate = data.meta.maxDataDate;
  const monthParts = String(data.meta.monthLabel || '').split('/');
  const monthText = monthParts.length === 2 ? ('tháng ' + monthParts[0] + ' năm ' + monthParts[1]) : ('tháng ' + (data.meta.monthLabel || ''));

  const children = [];
  children.push(p('BÁO CÁO ĐÁNH GIÁ DỊCH VỤ SỐ ĐỊA BÀN', { align: AlignmentType.CENTER, bold: true, size: 32, after: 20 }));
  children.push(p(unit.toUpperCase(), { align: AlignmentType.CENTER, bold: true, size: 28, after: 20 }));
  children.push(p(monthText.charAt(0).toUpperCase() + monthText.slice(1), { align: AlignmentType.CENTER, size: 26, after: 60 }));
  children.push(p(`(Số liệu cập nhật đến ngày ${dateVN(refDate)} • Nguồn: ${data.meta.dataMonthLabel || ''})`, { align: AlignmentType.CENTER, size: 22, after: 160 }));

  // I. Doanh thu
  children.push(heading('I. KẾT QUẢ DOANH THU DỊCH VỤ SỐ'));
  const metrics = (data.overview.metrics || []).filter(Boolean);
  const metricRows = [['Mảng', 'KH tháng', 'TH tháng', 'TLHT', 'KH lũy kế', 'TH lũy kế', 'TLHT LK']];
  metrics.forEach(m => metricRows.push([metricLabel(m.key, m.label), numText(m.plan), numText(m.actual), pctText(m.achievement), numText(m.planYtd), numText(m.actualYtd), pctText(m.achievementYtd)]));
  children.push(table(metricRows, [1, 2, 3, 4, 5, 6]));
  const weak = metrics.filter(m => Number(m.achievement || 0) < Number(data.overview.elapsed || 0));
  children.push(bullet(weak.length ? 'Các mảng doanh thu dưới nhịp tháng: ' + weak.map(m => metricLabel(m.key, m.label) + ' ' + pctText(m.achievement)).join('; ') + '.' : 'Các mảng doanh thu cơ bản đảm bảo nhịp thực hiện tháng theo ngưỡng đánh giá hiện tại.'));

  // II. BSC
  children.push(heading('II. TỔNG HỢP CÁC CHỈ TIÊU BSC'));
  const unitOverview = ((data.overview.units || []).find(x => String(x.unit || '').toUpperCase() === unit.toUpperCase())) || {};
  const unitOps = ((data.qtdn.ops || []).find(x => String(x.unit || '').toUpperCase() === unit.toUpperCase())) || {};
  const bscItems = [
    ['DVS (lũy kế)', { plan: Number(unitOverview.DVS_bscPlan || unitOverview.DVS_planYtd || 0), actual: Number(unitOverview.DVS_bscActual || unitOverview.DVS_actualYtd || 0), achievement: Number(unitOverview.DVS_bscAchievement || unitOverview.DVS_achievementYtd || 0), bscScore: Number(unitOverview.DVS_bscScore || 0) }],
    ['Gia hạn CNTT', unitOps.renewal || {}],
    ['PTM QTDN', unitOps.ptm || {}],
    ['PTM Hộ kinh doanh', unitOps.hkd || {}]
  ];
  const allBscUnits = (data.overview.units || []).map(u => {
    const op = (data.qtdn.ops || []).find(x => String(x.unit || '').toUpperCase() === String(u.unit || '').toUpperCase()) || {};
    const scores = [Number(u.DVS_bscScore || 0), Number((op.renewal || {}).bscScore || 0), Number((op.ptm || {}).bscScore || 0), Number((op.hkd || {}).bscScore || 0)];
    return { unit: u.unit, total: scores.reduce((a, b) => a + b, 0) };
  }).sort((a, b) => b.total - a.total);
  const bscRank = {}; allBscUnits.forEach((x, i) => bscRank[String(x.unit || '').toUpperCase()] = i + 1);
  const bscRows = [['Chỉ tiêu', 'Kế hoạch', 'Thực hiện', 'TLHT', 'Điểm BSC']];
  let totalBsc = 0;
  bscItems.forEach(x => { const z = x[1] || {}; totalBsc += Number(z.bscScore || 0); bscRows.push([x[0], numText(z.plan), numText(z.actual), pctText(z.achievement), numText(z.bscScore)]); });
  bscRows.push(['TỔNG ĐIỂM BSC', '—', '—', '—', numText(totalBsc)]);
  children.push(table(bscRows, [1, 2, 3, 4]));
  children.push(bullet(`Tổng điểm BSC 4 chỉ tiêu: ${numText(totalBsc)}; xếp hạng tổng điểm BSC: #${numText(bscRank[unit.toUpperCase()] || 0)}.`));

  // III. QTDN
  children.push(heading('III. KẾT QUẢ QUẢN TRỊ DOANH NGHIỆP (QTDN)'));
  const q = data.qtdn.totals || {};
  const qRows = [['Chỉ tiêu', 'Kế hoạch', 'Thực hiện', 'TLHT', 'Đánh giá']];
  [['Doanh thu QTDN tháng', q.revenue, data.overview.elapsed], ['Doanh thu QTDN lũy kế', q.revenueYtd, 1], ['Gia hạn CNTT', q.renewal, data.overview.elapsed], ['PTM QTDN', q.ptm, data.overview.elapsed], ['PTM Hộ kinh doanh', q.hkd, data.overview.elapsed], ['DN mới thành lập', q.newBiz, data.overview.elapsed]]
    .forEach(x => { const z = x[1] || {}; qRows.push([x[0], numText(z.plan), numText(z.actual), pctText(z.achievement), simpleStatus(z.achievement, x[2])]); });
  children.push(table(qRows, [1, 2, 3]));

  // IV. B2A
  children.push(heading('IV. KẾT QUẢ B2A KHÁCH HÀNG DOANH NGHIỆP'));
  const b = data.b2a.totals || {};
  children.push(table([
    ['Chỉ tiêu', 'Kế hoạch', 'Thực hiện', 'TLHT/Kết quả'],
    ['Tổng tiếp cận', numText(b.totalPlan), numText(b.totalActual), pctText(b.achievement)],
    ['Khách hàng hiện hữu', numText(b.existingPlan), numText(b.existingActual), pctText(b.existingPlan ? b.existingActual / b.existingPlan : 0)],
    ['Khách hàng tiềm năng', numText(b.potentialPlan), numText(b.potentialActual), pctText(b.potentialPlan ? b.potentialActual / b.potentialPlan : 0)],
    ['Bán thành công', '—', numText(b.totalSuccess), pctText(b.successRate)]
  ], [1, 2, 3]));

  // V. Nhan vien
  children.push(heading('V. KẾT QUẢ THỰC HIỆN CỦA NHÂN VIÊN'));
  const b2aByName = {};
  (data.b2a.employees || []).forEach(x => { const k = nameKey(x.name); if (k) b2aByName[k] = x; });
  const allAM = (data.am.rows || []).slice().sort((a, b) => Number(b.revenueTotal || 0) - Number(a.revenueTotal || 0) || String(a.name || '').localeCompare(String(b.name || ''), 'vi'));
  const amRows = [['STT', 'Nhân viên', 'DT PTM', 'DT Gia hạn', 'DT HĐ tự quản', 'Tổng DT', 'DT PTM QTDN', 'XH PTM', 'Kết quả / Đánh giá']];
  allAM.forEach((a, i) => {
    const bx = b2aByName[nameKey(a.name)] || {};
    const activity = `GD: ${numText(a.transactions)}; PTM: ${numText(a.ptmCount)}; GH: ${numText(a.renewalCount)}; B2A: ${numText(bx.totalApproach || 0)} tiếp cận/${numText(bx.totalSuccess || 0)} thành công; ${a.status || ''}`;
    amRows.push([String(i + 1), a.name || '', moneyText(a.revenuePTM), moneyText(a.revenueRenewal), moneyText(a.revenueSelf), moneyText(a.revenueTotal), moneyText(a.revenuePTMQTDN), a.rankPTM ? ('#' + numText(a.rankPTM)) : '—', activity]);
  });
  if (allAM.length) children.push(table(amRows, [2, 3, 4, 5, 6, 7]));
  else children.push(bullet('Chưa có dữ liệu nhân viên AM của đơn vị trong nguồn KQ_AM.'));
  const at = data.am.totals || {};
  children.push(bullet(`Tổng số AM: ${numText(at.amCount)}; AM có hoạt động: ${numText(at.activeAM)}; AM chưa có doanh thu: ${numText(at.noRevenueAM)}; tổng doanh thu AM: ${moneyText(at.revenueTotal)}.`));

  // VI. Nhip ban hang
  children.push(heading('VI. NHỊP BÁN HÀNG DỊCH VỤ SỐ'));
  const k = (data.d8901 && data.d8901.kpis) || {};
  children.push(table([
    ['Nội dung', 'Kết quả'],
    ['Tổng giao dịch', `${numText(k.transactions)} (PTM ${numText(k.ptm)}; Gia hạn ${numText(k.renewal)})`],
    ['Doanh thu ghi nhận', moneyText(k.revenue)],
    ['Khách hàng', numText(k.uniqueCustomers)],
    ['Nhân viên có hoạt động', numText(k.activeEmployees)],
    ['Ngày dữ liệu gần nhất', `${numText(k.todayTransactions)} giao dịch; ${moneyText(k.todayRevenue)}`]
  ], [1]));

  // VII. Diem nghen
  children.push(heading('VII. ĐIỂM NGHẼN CẦN TẬP TRUNG'));
  const ut = ((data.alerts && data.alerts.unitTable) || [])[0] || {};
  const issues = ut.issues || [];
  if (issues.length) issues.forEach(x => children.push(bullet(x)));
  else children.push(bullet('Chưa ghi nhận điểm nghẽn nổi bật theo ngưỡng đánh giá hiện tại.'));
  const lowAM = allAM.filter(x => Number(x.revenueTotal || 0) < 10000000).sort((a, b) => Number(a.revenueTotal || 0) - Number(b.revenueTotal || 0));
  if (lowAM.length) {
    children.push(p('Nhân viên cần ưu tiên điều hành', { bold: true, before: 120, after: 60 }));
    lowAM.forEach(a => children.push(bullet(`${a.name || ''} – ${moneyText(a.revenueTotal)} – ${a.status || ''}`)));
  }

  // VIII. Hanh dong
  children.push(heading('VIII. NỘI DUNG ĐỀ NGHỊ ĐƠN VỊ TẬP TRUNG THỰC HIỆN'));
  buildUnitActions(data, ut).forEach(x => children.push(bullet(x)));

  children.push(p('Phòng Điều hành Kinh doanh đề nghị đơn vị rà soát các chỉ tiêu, phân công trách nhiệm đến từng nhân viên và cập nhật kết quả thực hiện theo tiến độ điều hành.', { before: 160, after: 160 }));
  children.push(p(`Người xuất báo cáo: ${session.user}  |  Thời gian: ${new Date().toLocaleString('vi-VN')}`, { align: AlignmentType.RIGHT }));

  const doc = new Document({
    sections: [{
      properties: { page: { margin: { top: 1000, bottom: 1000, left: 1500, right: 1000 } } },
      children
    }]
  });

  const buffer = await Packer.toBuffer(doc);
  return {
    ok: true,
    fileName: `Bao_cao_danh_gia_DVS_${safeFileName(unit)}_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.docx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    base64: buffer.toString('base64')
  };
}

module.exports = { exportUnitEvaluationWord };
