require('dotenv').config();
const path = require('path');

const DATA_DIR = path.resolve(process.cwd(), process.env.DATA_DIR || './data');

module.exports = {
  PORT: Number(process.env.PORT || 3000),
  JWT_SECRET: process.env.JWT_SECRET || 'dev-only-insecure-secret-change-me',
  SESSION_SECONDS: Number(process.env.SESSION_SECONDS || 21600),
  CACHE_SECONDS: Number(process.env.CACHE_SECONDS || 600),
  DATA_DIR,
  ACCOUNTS_FILE: path.join(DATA_DIR, 'accounts.json'),
  SOURCES_FILE: path.join(DATA_DIR, 'sources.json'),
  TZ: 'Asia/Ho_Chi_Minh',
  MAX_DETAILS: 400,
  SHEETS: {
    DVS: 'DTDVS',
    CQS: 'CQS',
    ATTT: 'ATTT',
    YTS: 'YTS',
    GDS: 'GDS',
    QTDN: 'QTDN',
    B2A: 'B2AKHDN',
    AM: 'KQ_AM',
    D8901: 'Chitiet_8901'
  },
  OVERVIEW_METRICS: [
    {key:'DVS', sheet:'DTDVS', label:'DVS'},
    {key:'CQS', sheet:'CQS', label:'CQS'},
    {key:'ATTT', sheet:'ATTT', label:'ATTT'},
    {key:'YTS', sheet:'YTS', label:'YTS'},
    {key:'GDS', sheet:'GDS', label:'GDS'},
    {key:'QTDN', sheet:'QTDN', label:'QTDN'}
  ],
  UNIT_ORDER: [
    'Minh Hóa','Tuyên Hóa','Quảng Trạch','Bố Trạch','Đồng Hới','Quảng Ninh',
    'Lệ Thủy','Đông Hà','Vĩnh Linh','Gio Linh','Triệu Phong','Hải Lăng',
    'Hướng Hóa','TT GP'
  ]
};
