# Hệ thống Mượn Phòng

Hệ thống mượn phòng học tại cơ sở Linh Trung: người đăng ký tìm và giữ phòng rồi gửi hồ sơ, cán bộ duyệt, quản trị viên quản lý tài khoản, phòng và lịch, hệ thống gửi email thông báo.

Kiến trúc ba tầng: React (Vite, MUI) → Express → PostgreSQL. Một tiến trình worker chạy riêng để gửi email và xử lý việc định kỳ.

> **Trạng thái:** `main` đã có đủ backend (API và worker). Giao diện đang chờ hợp nhất ở [pull request #21](https://github.com/thVinhne/NMPM/pull/21); cho đến lúc đó, phần `frontend` chỉ in thông báo "chua co" và các mục đánh dấu **(cần giao diện)** chưa dùng được. Xóa đoạn này và các dấu đó sau khi #21 được hợp nhất.

## Yêu cầu

| Công cụ | Phiên bản | Ghi chú |
|---|---|---|
| Node.js | nhánh 22: từ 22.22.2; nhánh 24: từ 24.15 | kèm npm. Backend chạy được từ 22.12; mức ghi ở đây do thư viện test giao diện (`jsdom`) yêu cầu |
| PostgreSQL | 14 trở lên | cần extension `btree_gist` (bộ cài chính thức trên Windows đã kèm sẵn) |
| Mailpit | bản mới nhất | máy chủ SMTP giả để xem email khi phát triển |
| Microsoft Edge | | chỉ cần cho `npm run test:e2e` **(cần giao diện)**; Windows đã có sẵn |

Cài Mailpit trên Windows:

```powershell
winget install axllent.mailpit
```

### Cổng sử dụng

| Dịch vụ | Cổng |
|---|---|
| API (Express) | 3000 |
| Giao diện (Vite) | 5173 |
| PostgreSQL | 5432 |
| Mailpit SMTP | 1025 |
| Mailpit web | 8025 |

Test giao diện dùng riêng cổng 3100 (API) và 5174 (Vite) để không đụng bản đang chạy bằng `npm run dev`.

## Cài đặt lần đầu

Mọi lệnh chạy ở thư mục gốc của repo. Trên Windows dùng PowerShell.

### 1. Lấy mã nguồn

```powershell
git clone https://github.com/thVinhne/NMPM.git
```

```powershell
cd NMPM
```

### 2. Tạo ba cơ sở dữ liệu

| Cơ sở dữ liệu | Dùng cho |
|---|---|
| `roombooking_dev` | phát triển (`npm run dev`) |
| `roombooking_test` | `npm test` |
| `roombooking_e2e_test` | `npm run test:e2e` |

> Test **xóa toàn bộ dữ liệu** trong hai cơ sở dữ liệu sau. Tên của chúng bắt buộc kết thúc bằng `_test`, nếu không lệnh xóa bị từ chối.

```powershell
createdb -U postgres roombooking_dev
```

```powershell
createdb -U postgres roombooking_test
```

```powershell
createdb -U postgres roombooking_e2e_test
```

Nếu PowerShell báo không tìm thấy `createdb`, thêm thư mục `bin` của PostgreSQL (ví dụ `C:\Program Files\PostgreSQL\18\bin`) vào `PATH` rồi mở lại cửa sổ, hoặc tạo ba cơ sở dữ liệu bằng pgAdmin.

### 3. Tạo file `.env`

```powershell
Copy-Item .env.example .env
```

(macOS/Linux: `cp .env.example .env`)

Sửa `.env` cho đúng máy của bạn. `.env` chứa mật khẩu và đã được Git bỏ qua, không commit.

| Biến | Ý nghĩa |
|---|---|
| `DATABASE_URL` | cơ sở dữ liệu phát triển, dạng `postgres://<user>:<mật khẩu>@localhost:5432/roombooking_dev` |
| `DATABASE_URL_TEST` | cơ sở dữ liệu cho `npm test` |
| `DATABASE_URL_E2E` | cơ sở dữ liệu cho test giao diện |
| `PORT` | cổng API (mặc định 3000) |
| `SESSION_COOKIE_NAME`, `SESSION_TTL_HOURS` | tên cookie phiên (`sid`) và thời hạn phiên tính bằng giờ (24) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | máy chủ gửi email (mặc định là Mailpit ở `localhost:1025`) |
| `COOKIE_SECURE` | để trống: cookie phiên chỉ gửi qua HTTPS khi `NODE_ENV=production`. Đặt `false` nếu triển khai nội bộ chỉ có HTTP |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | tài khoản quản trị viên đầu tiên do `npm run seed` tạo. Mật khẩu từ 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt, tối đa 72 byte |

Nếu mật khẩu PostgreSQL có ký tự đặc biệt (`@`, `#`, `:`, `/`…), hãy mã hóa kiểu URL trong chuỗi kết nối (ví dụ `@` viết thành `%40`, `#` thành `%23`).

### 4. Cài thư viện và khởi tạo dữ liệu

```powershell
npm ci
```

`npm ci` cài đúng phiên bản trong `package-lock.json`. Chỉ dùng `npm install` khi bạn thêm hoặc nâng thư viện.

```powershell
npm run migrate
```

`migrate` áp dụng 5 file trong `backend/db/migrations/`. Chạy lại thì in `Không có migration mới.`

```powershell
npm run seed
```

`seed` tạo cơ sở Linh Trung, các tòa nhà, 89 phòng (đọc từ `docs/data/rooms-linh-trung.md`), hai buổi học, thời gian giữ chỗ 15 phút và quản trị viên. Kết quả mong đợi: `Seed xong: 89 phòng.` Chạy lại không tạo trùng và không ghi đè dữ liệu đã sửa.

## Chạy hệ thống

Mở Mailpit ở một cửa sổ riêng:

```powershell
mailpit
```

Rồi chạy API, worker và giao diện cùng lúc (ở cửa sổ khác):

```powershell
npm run dev
```

- Giao diện **(cần giao diện)**: http://localhost:5173
- API: http://localhost:3000/api
- Email đã gửi: http://localhost:8025

Kiểm tra API: khi chưa đăng nhập, lệnh sau trả `401` với mã `UNAUTHENTICATED`.

```powershell
curl.exe -i http://localhost:3000/api/auth/me
```

Nhấn `Ctrl+C` để dừng.

Có thể chạy riêng từng phần: `node backend/src/server.js` (API), `npm run worker` (worker).

Worker chạy mỗi 30 giây, gửi email trong hàng đợi và thu hồi chỗ giữ tạm quá hạn.

### Bắt đầu sử dụng **(cần giao diện)**

1. Đăng nhập tại http://localhost:5173 bằng `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
2. Quản trị viên tạo tài khoản cán bộ và gán phạm vi quản lý. Người đăng ký tự tạo tài khoản ở trang đăng ký.
3. Cơ sở dữ liệu mới seed chưa có thông tin lịch học và lịch thi. Quản trị viên phải nhập lịch và xác nhận dữ liệu lịch đã đầy đủ cho phòng và ngày cần mượn; nếu chưa, hệ thống không xác định được phòng có trống hay không.

## Kiểm thử

```powershell
npm test
```

Chạy test backend (Vitest trên PostgreSQL thật, `DATABASE_URL_TEST`) rồi test giao diện **(cần giao diện)**. Một test gửi thư thật được bỏ qua nếu Mailpit chưa chạy.

**(cần giao diện)**

```powershell
npm run test:e2e
```

Chạy test giao diện bằng Playwright trên Edge, dùng `DATABASE_URL_E2E`. Lệnh tự áp dụng migration, nạp lại dữ liệu kiểm thử và bật API, worker, Vite; không cần chạy `npm run dev` trước. Bật Mailpit nếu muốn kiểm tra cả email. Dùng trình duyệt khác bằng biến môi trường `E2E_CHANNEL` (ví dụ `chrome`).

Chỉ nạp dữ liệu kiểm thử vào `DATABASE_URL_E2E` để thử tay (xóa dữ liệu cũ của cơ sở đó):

```powershell
npm run e2e:seed
```

## Cấu trúc thư mục

| Đường dẫn | Nội dung |
|---|---|
| `backend/src/` | API Express; mỗi mô-đun trong `modules/` tự đăng ký bằng `module.js` |
| `backend/src/worker/` | worker và các tác vụ định kỳ |
| `backend/db/` | migration SQL, script chạy migration, seed |
| `backend/tests/` | test backend và helper dùng chung |
| `frontend/` | ứng dụng React và test Playwright |
| `scripts/` | script hỗ trợ (`e2e-seed.js`) |
| `docs/` | đặc tả (`specs/`), kế hoạch (`plans/`), hợp đồng API (`contracts/`), dữ liệu phòng (`data/`) |

Quy ước nhánh, commit và phân công nằm ở [docs/plans/00-overview.md](docs/plans/00-overview.md).

## Tăng cường khi triển khai

Bảng `audit_log` đã có trigger chặn `UPDATE`, `DELETE` và `TRUNCATE`. Khi triển khai, cho ứng dụng kết nối bằng một vai trò riêng, **không phải** superuser và không sở hữu bảng (vai trò chạy migration là vai trò khác), rồi thu hồi quyền sửa nhật ký:

```sql
-- Chạy bằng vai trò sở hữu bảng, sau npm run migrate. Thay room_app và mật khẩu.
CREATE ROLE room_app LOGIN PASSWORD 'thay-bang-mat-khau-manh';
GRANT USAGE ON SCHEMA public TO room_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO room_app;
REVOKE UPDATE, DELETE ON audit_log FROM room_app;
```

`DATABASE_URL` của ứng dụng dùng `room_app`; khi chạy `npm run migrate` thì đặt `DATABASE_URL` là vai trò sở hữu bảng. Sau mỗi migration tạo bảng mới, cấp quyền cho `room_app` trên bảng đó.

Ngoài ra:

- Đổi `ADMIN_PASSWORD` mặc định trước khi chạy `npm run seed`.
- Đặt `NODE_ENV=production` và phục vụ qua HTTPS; nếu chỉ có HTTP thì đặt `COOKIE_SECURE=false`, nếu không đăng nhập xong vẫn bị `401`.

## Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| `npm ci` cảnh báo `EBADENGINE` **(cần giao diện)** | phiên bản Node thấp hơn mức ở mục Yêu cầu; nâng Node |
| `Thiếu biến môi trường bắt buộc: DATABASE_URL` | chưa tạo `.env` ở thư mục gốc (bước 3) |
| `password authentication failed` | sai mật khẩu trong chuỗi kết nối, hoặc chưa mã hóa ký tự đặc biệt |
| `database "..." does not exist` | chưa tạo cơ sở dữ liệu (bước 2) |
| `ADMIN_PASSWORD phải từ 8 ký tự...` | đặt mật khẩu đủ mạnh trong `.env` rồi chạy lại `npm run seed` |
| `ADMIN_EMAIL (...) đã thuộc tài khoản không phải quản trị viên` | đổi `ADMIN_EMAIL` sang địa chỉ chưa có tài khoản |
| Cổng 3000 hoặc 5173 đã bị dùng | tắt tiến trình đang chiếm cổng, thường là một `npm run dev` khác |
| Không thấy email | kiểm tra Mailpit đang chạy và worker không báo lỗi; worker quét 30 giây một lần |
