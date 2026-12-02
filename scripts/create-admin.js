/**
 * Tao hoac dat lai tai khoan quan tri dau tien.
 * Dung: node scripts/create-admin.js <tai_khoan> <mat_khau>
 * Hoac khong truyen gi se dung ADMIN_USERNAME/ADMIN_PASSWORD trong .env (chi tao khi chua co tai khoan nao).
 */
require('dotenv').config();
const accounts = require('../src/store/accounts');

async function main() {
  const [, , argUser, argPass] = process.argv;
  const username = argUser || process.env.ADMIN_USERNAME;
  const password = argPass || process.env.ADMIN_PASSWORD;

  if (!username || !password) {
    console.error('Thiếu tài khoản/mật khẩu. Dùng: node scripts/create-admin.js <tai_khoan> <mat_khau>');
    process.exit(1);
  }

  if (argUser && argPass) {
    const res = await accounts.upsertAccount({ username, password, role: 'admin', fullName: 'Quản trị viên', active: true }, 'system');
    console.log(res.ok ? `Đã tạo/đặt lại tài khoản admin: ${username}` : `Lỗi: ${res.message}`);
  } else {
    const res = await accounts.ensureSeedAdmin(username, password);
    if (res.skipped) console.log('Đã có tài khoản trong hệ thống - không tạo lại. Dùng `node scripts/create-admin.js <user> <pass>` để tạo/đặt lại thủ công.');
    else console.log(res.ok ? `Đã tạo tài khoản admin đầu tiên: ${username}` : `Lỗi: ${res.message}`);
  }
}

main();
