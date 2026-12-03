# Dashboard Điều hành Dịch vụ số - VNPT Quảng Trị (Web app độc lập)

Web app Node.js/Express độc lập (không chạy trên Google Apps Script). Đọc dữ liệu trực tiếp từ các
Google Sheet "SL" theo tháng (ở chế độ chia sẻ công khai "Anyone with the link - Viewer"), có đăng
nhập riêng, quản lý tài khoản và quản lý nguồn dữ liệu theo tháng ngay trong giao diện.

## Giới hạn cần biết trước khi dùng

Trong môi trường tôi thực hiện yêu cầu này **không có Node.js** và **không có công cụ kết nối Google
Sheets**, nên:
- Toàn bộ logic tính toán được **port lại từ bản Apps Script bạn đã gửi**, giữ đúng vị trí cột tuyệt đối
  (A, N, AR, AS, M, S, R, AE, AO...) mà chính code gốc đã mô tả — đã rà soát lại từng chỉ số cột khớp 1:1.
- Tôi **chưa chạy thử được** `npm install` / `npm start` thật (không có Node trên máy thực thi). Bạn cần
  tự chạy ở Bước 2 bên dưới và báo lại nếu gặp lỗi — tôi sẽ sửa ngay.
- Do không dùng Service Account, mỗi Google Sheet SL theo tháng phải được chia sẻ ở chế độ
  **"Anyone with the link - Viewer"** (Bất kỳ ai có đường liên kết - Người xem) mới đọc được. Đây là
  đánh đổi để không cần cấu hình OAuth/Service Account phức tạp, nhưng đồng nghĩa ai có link Sheet đó
  đều xem được dữ liệu thô — cân nhắc mức độ nhạy cảm dữ liệu trước khi dùng cách này.

## Kiến trúc

```
server.js              Express server, 1 endpoint RPC duy nhất: POST /api/rpc/:method
src/config.js           Cấu hình (sheet names, cache, JWT...)
src/util.js             Hàm xử lý số/ngày/chuỗi (port từ Code.gs)
src/sheetsClient.js     Đọc CSV công khai từ Google Sheet (gviz endpoint)
src/sheetReader.js      Bộ nhớ tạm theo 1 lượt build dashboard (tránh gọi lại cùng 1 tab)
src/cache.js            Cache bộ nhớ (thay CacheService của Apps Script)
src/auth.js             Đăng nhập, JWT, requireAuth/requireAdmin
src/store/accounts.js   Tài khoản (file JSON + bcrypt)
src/store/sources.js    Nguồn dữ liệu theo tháng (file JSON)
src/compute/*.js        Tính toán từng khối: tổng quan, QTDN, B2A, AM, 8901, điểm nghẽn
src/export/word.js      Xuất báo cáo đánh giá đơn vị (.docx) bằng thư viện `docx`
src/rpc.js              Ánh xạ tên hàm -> logic (khớp tên hàm bên frontend)
public/index.html       Toàn bộ giao diện (kế thừa từ bản Apps Script, chỉ đổi tầng gọi dữ liệu)
```

Frontend gọi `google.script.run.withSuccessHandler(...).withFailureHandler(...).tenHam(...)` giống bản
Apps Script — một đoạn mã nhỏ ở đầu `public/index.html` giả lập API này bằng `fetch()` tới
`/api/rpc/tenHam`, nên gần như toàn bộ giao diện/biểu đồ được giữ nguyên.

## Bước 1 — Cài đặt cục bộ

Yêu cầu Node.js >= 18.

```bash
cd vnpt-dvs-webapp
npm install
cp .env.example .env
```

Mở `.env`, sửa:
- `JWT_SECRET`: đổi sang 1 chuỗi ngẫu nhiên dài, giữ kín.
- `ADMIN_USERNAME` / `ADMIN_PASSWORD`: tài khoản quản trị đầu tiên.

## Bước 2 — Tạo tài khoản admin đầu tiên và chạy thử

```bash
npm run create-admin
npm start
```

Mở `http://localhost:3000`, đăng nhập bằng `ADMIN_USERNAME`/`ADMIN_PASSWORD` trong `.env`.

Vì chưa khai báo nguồn dữ liệu nào, các tab dashboard sẽ báo lỗi "Chưa có nguồn dữ liệu nào được cấu
hình" — đây là dự kiến, làm tiếp Bước 3.

## Bước 3 — Chia sẻ công khai Google Sheet SL theo tháng

Với **mỗi** Google Sheet SL (1 tháng = 1 Google Sheet, có đủ 9 tab: `DTDVS, CQS, ATTT, YTS, GDS, QTDN,
B2AKHDN, KQ_AM, Chitiet_8901`, đúng cấu trúc cột như bảng gốc):

1. Mở Google Sheet → **Chia sẻ (Share)** → **Nguyên tắc truy cập chung (General access)** → chọn
   **"Bất kỳ ai có đường liên kết" (Anyone with the link)**, quyền **"Người xem" (Viewer)**.
2. Copy link Sheet (dạng `https://docs.google.com/spreadsheets/d/XXXXXXXX/edit...`).

## Bước 4 — Khai báo nguồn dữ liệu trong giao diện (Admin)

1. Đăng nhập bằng tài khoản admin.
2. Vào tab **"Quản trị hệ thống"**.
3. Mục **"Nguồn dữ liệu theo tháng"**: chọn Tháng, nhập Nhãn, dán link Sheet đã chia sẻ ở Bước 3 →
   **"Kiểm tra kết nối"** trước, rồi **"Lưu nguồn dữ liệu"**.
4. Lặp lại cho từng tháng. Dashboard sẽ hiện các tháng này ở ô "Tháng dữ liệu (SL)".

## Bước 5 — Quản lý tài khoản

Trong tab **Quản trị hệ thống → Tài khoản đăng nhập**: thêm/sửa tài khoản, đặt vai trò
(Người dùng/Quản trị viên), khóa/mở, đổi mật khẩu (lưu dạng bcrypt hash, không lưu plaintext).

## Deploy lên PaaS (Render / Railway / Fly.io...)

Quy trình chung cho hầu hết PaaS hỗ trợ Node.js hoặc Docker:

1. Đẩy toàn bộ thư mục `vnpt-dvs-webapp/` lên 1 Git repository (GitHub/GitLab).
2. Tạo "Web Service" mới trên PaaS, trỏ tới repo đó.
   - Build command: `npm install`
   - Start command: `npm start`
   - Hoặc dùng `Dockerfile` đi kèm nếu PaaS hỗ trợ build bằng Docker.
3. Khai báo biến môi trường (Environment Variables) trên PaaS: `JWT_SECRET`, `PORT` (nhiều PaaS tự set),
   `SESSION_SECONDS`, `CACHE_SECONDS`, `DATA_DIR`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`.
4. **QUAN TRỌNG - dữ liệu bền vững:** tài khoản và nguồn dữ liệu theo tháng được lưu dưới dạng file JSON
   tại `DATA_DIR` (mặc định `./data`). Hầu hết PaaS có hệ thống file **tạm thời (ephemeral)** — dữ liệu
   sẽ **mất khi redeploy/restart** nếu không gắn ổ đĩa bền vững:
   - Render: thêm **Disk** (persistent disk, cần plan trả phí) và mount vào đường dẫn đặt trong `DATA_DIR`.
   - Railway: thêm **Volume** và mount vào đường dẫn đặt trong `DATA_DIR`.
   - Fly.io: thêm **Volume** (`fly volumes create`) và mount tương tự.
   Nếu PaaS bạn chọn không hỗ trợ ổ đĩa bền vững ở plan đang dùng, báo lại — tôi sẽ đổi sang lưu bằng một
   database nhỏ (vd SQLite kèm volume, hoặc Postgres managed) để tránh mất dữ liệu.

   **Giải pháp tạm trên Render free (không có ổ đĩa bền vững):** đặt thêm biến môi trường
   `SOURCES_JSON` (mảng JSON `[{month,label,url}]`) — server sẽ tự khôi phục lại các nguồn dữ liệu
   theo tháng từ biến này mỗi lần khởi động, vì biến môi trường (khác file trên đĩa) luôn được Render
   giữ lại qua các lần redeploy. Sau khi khai báo nguồn qua tab Quản trị, bấm nút **"Sao chép cấu hình
   bền vững"** để lấy đúng JSON cần dán vào biến này. Lưu ý: tài khoản (ngoài tài khoản admin đầu
   tiên từ `ADMIN_USERNAME`/`ADMIN_PASSWORD`) vẫn **chưa** có cơ chế tương tự — nếu bạn tạo thêm
   tài khoản người dùng khác qua tab Quản trị, tài khoản đó sẽ mất khi redeploy tiếp theo.
5. Sau khi deploy lần đầu, chạy `npm run create-admin` trên môi trường đó (hầu hết PaaS có "Shell"/"Run
   command" trong dashboard) để tạo tài khoản admin đầu tiên, hoặc đặt `ADMIN_USERNAME`/`ADMIN_PASSWORD`
   và để server tự seed khi `data/accounts.json` còn trống (không tự seed lại nếu đã có tài khoản).
6. Deploy. Mở URL do PaaS cấp, đăng nhập, vào tab Quản trị hệ thống để khai báo nguồn dữ liệu (Bước 4).

## Giới hạn / lưu ý khác

- Ngày trong `Chitiet_8901` (NGAY_CN) được đọc từ giá trị **hiển thị** của ô (CSV không trả kiểu dữ liệu
  gốc như Apps Script `getValues()`). Nếu cột này không định dạng là Ngày (Date) nhất quán trong Sheet
  gốc, việc nhận diện ngày có thể sai — khuyến nghị giữ định dạng `dd/mm/yyyy` cho cột này.
- Số liệu lớn vẫn tương thích cả định dạng `1.234,5` (dấu chấm nghìn, phẩy thập phân) và `1,234.5`.
- Cache dữ liệu đọc từ Google Sheet: `CACHE_SECONDS` (mặc định 600s/10 phút) — đổi trong `.env` nếu cần
  dữ liệu "nóng" hơn hoặc giảm số lần gọi Google Sheets.
- Xuất báo cáo Word (.docx) dùng thư viện `docx` (không qua Google Docs), giữ cấu trúc nội dung tương tự
  bản Apps Script (I-VIII mục), có thể khác đôi chút về trình bày/font so với bản gốc.
