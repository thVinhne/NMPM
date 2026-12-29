# Hệ thống Mượn Phòng — Thiết kế
## 1. Mục đích và phạm vi

Các câu lạc bộ, chi đoàn, chi hội và lớp của Trường ĐH Khoa học tự nhiên mượn phòng học cho hoạt động ngoại khóa. Hệ thống tập trung dữ liệu phòng, lịch bận và hồ sơ mượn trên một ứng dụng web: người đăng ký chọn và giữ phòng, gửi hồ sơ, theo dõi kết quả; cán bộ duyệt hoặc từ chối, xử lý sự cố; quản trị viên quản lý dữ liệu và tài khoản. Hệ thống không bao giờ cho hai lượt đặt còn hiệu lực chồng lấn trên cùng một phòng.

### Trong phạm vi
- Đăng ký, đăng nhập, phiên phía máy chủ, ba vai trò cố định, phạm vi quản lý của cán bộ theo cơ sở/tòa.
- Danh mục cơ sở, tòa, thiết bị; quản lý phòng, trang bị phòng; lịch học, lịch thi, khoảng chặn phòng; xác nhận lịch đầy đủ theo phòng/ngày; cấu hình thời gian giữ chỗ.
- Tìm phòng, giữ chỗ tạm, gửi hồ sơ, xem lịch sử, hủy hồ sơ.
- Cán bộ xử lý hồ sơ: kiểm tra xung đột, cấp phòng, duyệt, từ chối kèm lý do.
- Sự cố phòng, danh sách hồ sơ bị ảnh hưởng, đổi phòng, khôi phục phòng.
- Email thông báo qua outbox và worker; trang theo dõi email lỗi cho quản trị viên.
- Nhật ký chỉ thêm mới.
- 14 màn hình MH01–MH14 theo PA03.
- Kiểm thử theo tài liệu PA04 (24 test case), kèm test tự động đơn vị, tích hợp và một số luồng giao diện.

### Ngoài phạm vi
- SSO/tài khoản trường, đồng bộ tự động lịch học/thi từ hệ thống đào tạo.
- Hồ sơ nháp lưu trên máy chủ, nhiều ngày hoặc nhiều phòng trong một hồ sơ, nhiều bước xét duyệt, người đăng ký chấp thuận khi đổi phòng.
- Thông báo trong ứng dụng, SMS, báo cáo thống kê, xuất dữ liệu, bộ quy định có phiên bản và ngày hiệu lực.
- Tự động duyệt/phân phòng, điều khiển thiết bị, thu phí.
- Quên mật khẩu, tự đổi mật khẩu, xác minh email khi đăng ký.
- Trạng thái hồ sơ "Hoàn thành" (chỉ có nhãn "Đã qua giờ sử dụng" suy ra ở giao diện).

## 2. Công nghệ

| Thành phần | Lựa chọn |
|---|---|
| Ngôn ngữ | JavaScript (Node.js ở backend, React ở frontend) |
| Frontend | React SPA, Vite, MUI |
| Backend | Node.js, Express |
| Cơ sở dữ liệu | PostgreSQL, extension `btree_gist` |
| Truy cập dữ liệu | SQL thuần với thư viện `pg`; migration là các file `.sql` đánh số, chạy bằng script của dự án |
| Kiểm tra đầu vào | Zod |
| Băm mật khẩu | bcrypt |
| Gửi email | nodemailer qua Adapter; môi trường chạy dùng Mailpit làm SMTP giả lập |
| Kiểm thử | Vitest, supertest, PostgreSQL thật cho test tích hợp; Playwright cho 2–3 luồng chính |
| Máy chủ mục tiêu | Windows Server |
| Công cụ | VS Code, Git, GitHub, Postman |

## 3. Kiến trúc

Ba tầng: React SPA (Thin-Client) → Express trên Node.js (tầng xử lý) → PostgreSQL (tầng dữ liệu). Giao tiếp HTTPS + JSON.

Backend theo chuỗi: Middleware → Route/Controller → Service → Repository → PostgreSQL.

| Thành phần | Trách nhiệm |
|---|---|
| Middleware | Kiểm tra định dạng yêu cầu (Zod), xác thực phiên, kiểm tra vai trò được gọi API |
| Route/Controller | Nhận yêu cầu đã qua kiểm tra, gọi Service, trả kết quả |
| Service | Kiểm tra quyền trên từng phòng/hồ sơ (sở hữu, phạm vi quản lý), áp dụng quy tắc nghiệp vụ, điều phối giao dịch |
| Repository | Chạy SQL, ghi dữ liệu, khóa bản ghi khi Service yêu cầu |
| Worker | Tiến trình riêng (`worker.js`) với hai tác vụ: thu hồi chỗ giữ hết hạn và gửi email; gọi Service M3/M6 |
| Adapter email | Thành phần của M6, chuyển dữ liệu email sang định dạng dịch vụ gửi thư và trả kết quả |

Mẫu thiết kế: Chain of Responsibility (chuỗi middleware), Adapter (email), State (trạng thái hồ sơ, đề xuất trong PA03).

Service nhận đồng hồ qua tham số (hàm `now()`) để kiểm thử các quy tắc theo thời gian.

### Mô-đun
| Mã | Mô-đun | Chức năng |
|---|---|---|
| M1 | Tài khoản và phiên | Đăng ký, đăng nhập, phiên, khóa/mở khóa, đặt lại mật khẩu, vai trò, phạm vi |
| M2 | Phòng và lịch bận | Cơ sở, tòa, thiết bị, phòng, lịch học/thi, khoảng chặn BAO_TRI/KHAC → `MAINTENANCE`/`OTHER`, xác nhận lịch đầy đủ, `day_part`, cấu hình giữ chỗ |
| M3 | Tìm phòng và giữ chỗ | Lọc phòng, kiểm tra xung đột, tạo/đổi/giải phóng chỗ giữ tạm |
| M4 | Hồ sơ mượn phòng | Tiếp nhận, cấp mã, lịch sử, hủy, duyệt, cấp phòng, từ chối |
| M5 | Sự cố, ảnh hưởng, đổi phòng | Ghi nhận sự cố, khoảng chặn loại `INCIDENT`, danh sách hồ sơ bị ảnh hưởng, cờ cần xử lý thủ công, khôi phục phòng, đổi phòng |
| M6 | Thông báo email | Ghi yêu cầu gửi, gửi qua Adapter, thử lại, theo dõi kết quả |

### Xác thực và phiên
- Phiên lưu trong bảng `session` (chỉ lưu băm token); cookie `HttpOnly`, `Secure` khi chạy HTTPS, `SameSite=Lax`.
- Khóa tài khoản hoặc đặt lại mật khẩu thu hồi mọi phiên còn hiệu lực trong cùng giao dịch.
- Mỗi yêu cầu được bảo vệ kiểm tra phiên chưa hết hạn, chưa thu hồi, tài khoản `ACTIVE`.
- Frontend và API cùng origin (Vite proxy `/api` khi phát triển).

## 4. Vai trò và phân quyền

Mỗi tài khoản có đúng một vai trò: `APPLICANT` (người đăng ký), `STAFF` (cán bộ quản lý phòng), `ADMIN` (quản trị viên). Người chưa đăng nhập là khách. Cán bộ có thêm phạm vi quản lý theo cơ sở hoặc tòa (nhiều phạm vi); không phân công hồ sơ riêng cho từng cán bộ — ai trong phạm vi đều xử lý được.

| Chức năng | APPLICANT | STAFF | ADMIN |
|---|---|---|---|
| Tìm phòng, giữ phòng, nộp hồ sơ | Có | Không | Không |
| Xem, tra cứu, hủy hồ sơ | Có, hồ sơ của mình | Không | Không |
| Xem chi tiết hồ sơ | Có, của mình (MH07, có nút hủy) | Có, trong phạm vi (MH09) | Có, chỉ xem, không hủy (MH07 mở từ MH14) |
| Xem hồ sơ cần xử lý, duyệt, từ chối | Không | Có, trong phạm vi | Không |
| Ghi nhận sự cố, đổi phòng, khôi phục phòng | Không | Có, trong phạm vi | Không |
| Quản lý phòng, lịch bận, thời gian giữ chỗ | Không | Không | Có |
| Quản lý tài khoản | Không | Không | Có |
| Theo dõi email gửi thất bại | Không | Không | Có |

## 5. Quy tắc nghiệp vụ

### Thời gian
- Múi giờ hiển thị và tính theo ngày: `Asia/Ho_Chi_Minh`; lưu `timestamptz`.
- Hai buổi mượn (`day_part`): `MORNING` tiết 1–5, 07:30–11:50; `AFTERNOON` tiết 6–10, 12:40–17:00. Cho phép cả Chủ nhật.
- Giờ bắt đầu/kết thúc của lượt mượn: phút 00 hoặc 30, giây 0, nằm trọn trong một buổi, dài tối thiểu 1 giờ. Bắt đầu hợp lệ: sáng 07:30–10:30, chiều 13:00–16:00. Kết thúc hợp lệ: sáng 08:30–11:30, chiều 14:00–17:00.
- Ngày sử dụng cách ngày đặt từ 7 đến 14 ngày lịch, chỉ so sánh ngày. Ngày đặt là ngày tạo chỗ giữ (`room_booking.created_at`); hồ sơ gửi sau vẫn dùng ngày này.
- Lịch học, lịch thi: giờ:phút thực tế, không bắt buộc mốc 30 phút. Nhập theo tiết hoặc ca thì quy đổi sang giờ cụ thể trong mã nguồn trước khi lưu; nhập lịch lặp theo tuần thì tạo từng buổi.

Bảng tiết lý thuyết (cài đặt trong mã nguồn):

| Tiết | Bắt đầu | Kết thúc |
|---|---|---|
| 1 | 07:30 | 08:20 |
| 2 | 08:20 | 09:10 |
| 3 | 09:10 | 10:00 |
| 4 | 10:10 | 11:00 |
| 5 | 11:00 | 11:50 |
| 6 | 12:40 | 13:30 |
| 7 | 13:30 | 14:20 |
| 8 | 14:20 | 15:10 |
| 9 | 15:20 | 16:10 |
| 10 | 16:10 | 17:00 |

Ca thực hành (cài đặt trong mã nguồn): Sáng 1 07:30–09:35, Sáng 2 09:45–11:50, Chiều 1 12:40–14:45, Chiều 2 14:55–17:00.

### Chồng lấn và khả dụng
- Mỗi khoảng là khoảng đóng `[start, end]`: hai khoảng cùng phòng trùng nếu có ít nhất một thời điểm chung, kể cả chạm biên. Lịch kết thúc 09:00 thì lượt mượn bắt đầu 09:00 vẫn trùng; mốc 30 phút sớm nhất sau đó là 09:30.
- Khoảng "đang hiệu lực" gồm: `room_booking` ở `REQUEST_HOLD`/`APPROVED`, hoặc `TEMP_HOLD` chưa quá `hold_expires_at` (theo giờ máy chủ); `class_exam_schedule` và `room_block` có `active = true`.
- Phòng chỉ được coi là trống khi: `status = ACTIVE`, không có khoảng đang hiệu lực chồng lấn, và `schedule_coverage` của phòng/ngày đó có cả `class_complete` và `exam_complete` là true. Thiếu dòng, cờ false hoặc lỗi đọc → kết quả `UNDETERMINED` (Chưa xác định); không được giữ hay cấp phòng.
- Phòng đáp ứng thiết bị khi mỗi loại thiết bị yêu cầu có trong `room_equipment` với số lượng không nhỏ hơn số lượng yêu cầu; không yêu cầu thiết bị thì bỏ qua điều kiện này.
- Kết quả tìm phòng xếp theo sức chứa gần nhất với số người (không nhỏ hơn).
- Khoảng nghỉ giữa tiết/ca không tạo quyền mượn phòng.

### Giữ chỗ
- Chỗ giữ tạm (`TEMP_HOLD`) có hạn mặc định 15 phút, quản trị viên cấu hình trong `app_config`; giá trị mới chỉ áp dụng cho chỗ giữ mới.
- Đổi phòng, giờ hoặc nhu cầu khi đang giữ: Service `UPDATE` chính dòng `TEMP_HOLD` trong một giao dịch; `hold_expires_at` và `created_at` không đổi; phòng mới bận thì dòng cũ giữ nguyên.
- Chỗ giữ hết hạn: worker chuyển sang `EXPIRED` chậm nhất 1 phút sau hạn; Service cũng chuyển ngay trong giao dịch khi người khác giữ lại phòng đó. Chỗ giữ quá hạn mất hiệu lực ngay, không chờ worker.
- Bỏ đăng ký trước khi gửi hồ sơ giải phóng chỗ giữ.
- Mỗi người đăng ký chỉ có một chỗ giữ tạm cùng lúc: tạo chỗ giữ mới thì nhả chỗ cũ trong cùng giao dịch; tạo thất bại thì giữ nguyên chỗ cũ. Hồ sơ đã gửi không tính là chỗ giữ tạm.

### Hồ sơ
- Một hồ sơ: một phòng, một ngày, một buổi. Mã hồ sơ dạng `HS-YYYY-MM-NNNNN` (ví dụ `HS-2026-12-00142`), số thứ tự theo tháng, tối thiểu 5 chữ số, cấp từ `request_counter`.
- Trạng thái: `PENDING` (Chờ xử lý), `APPROVED` (Đã duyệt), `REJECTED` (Bị từ chối), `CANCELLED` (Đã hủy). Hồ sơ bị từ chối không sửa lại. Nhãn "Đã qua giờ sử dụng" suy ra từ `ends_at`.
- Gửi hồ sơ: chuyển chỗ giữ `TEMP_HOLD` → `REQUEST_HOLD`, gắn hồ sơ, sao chép thiết bị, ghi nhật ký và outbox trong một giao dịch. Mỗi lần gửi mang `operation_id` duy nhất; gửi lặp trả về mã hồ sơ đã tạo sau khi kiểm tra quyền sở hữu; dùng lại `operation_id` cho nội dung khác bị từ chối (so `request_fingerprint`).
- Tên đơn vị là chuỗi tự do: lấy mặc định từ tài khoản, sửa được, lưu bản sao trong hồ sơ.
- Hủy: hồ sơ `PENDING` hủy bất kỳ lúc nào; hồ sơ `APPROVED` chỉ hủy khi còn ít nhất 24 giờ trước giờ bắt đầu (giờ máy chủ), nếu không hướng dẫn liên hệ cán bộ. Hủy giải phóng lịch đúng một lần; lý do hủy tùy chọn; hủy lặp trả trạng thái hiện tại.
- Duyệt: cán bộ chọn phòng đã đăng ký hoặc phòng thay thế đáp ứng ngày giờ, số người, thiết bị và nằm trong phạm vi; `room_booking` chuyển `REQUEST_HOLD` → `APPROVED`. Khi giờ bắt đầu đã đến, nút duyệt bị khóa; cán bộ chỉ có thể từ chối hoặc để nguyên `PENDING`.
- Từ chối: bắt buộc loại lý do (`INVALID_INFO`, `UNSUITABLE_ROOM`, `OTHER`) và mô tả (tối đa 500 ký tự); giải phóng chỗ giữ.
- Mọi thao tác ghi dùng kiểm tra phiên bản (`version`): chỉ cập nhật khi `version` khớp lúc mở dữ liệu, rồi tăng 1; lệch thì báo tải lại.

### Sự cố, ảnh hưởng, đổi phòng
- Quản trị viên đổi dữ liệu phòng/lịch, hoặc cán bộ ghi nhận sự cố, tạo `impact_event`. Nếu thay đổi chồng lấn lượt đã có thì vẫn lưu: chỗ giữ tạm bị `INVALIDATED`; hồ sơ `PENDING` hoặc `APPROVED` được ghi vào `request_impact` (`MONITORING`).
- Hồ sơ `PENDING` bị ảnh hưởng nhận cảnh báo và xử lý qua MH08/MH09. Hồ sơ `APPROVED` bị ảnh hưởng giữ trạng thái, hiện nhãn "Cần xử lý thủ công", người đăng ký nhận email cảnh báo; cán bộ xử lý qua MH10.
- Cờ "cần xử lý thủ công" của hồ sơ = còn ít nhất một `request_impact` ở `MONITORING` (suy ra, không lưu).
- Đổi phòng: cùng ngày giờ, không cần người đăng ký chấp thuận; kiểm tra sức chứa, thiết bị, trạng thái phòng và xung đột, cập nhật `room_booking`, `booking_request.current_room_id` trong một giao dịch; thất bại giữ nguyên phòng cũ. `initial_room_id` không đổi.
- Khôi phục phòng: cán bộ xác nhận khoảng thời gian dùng lại được, kể cả khi không còn hồ sơ bị ảnh hưởng; chỉ mở lại khoảng không còn nguyên nhân chặn khác; không đưa hồ sơ đã đổi/hủy về phòng cũ; bỏ cờ khi phòng, lịch hợp lệ và các ảnh hưởng đã xử lý. Sự cố giữ `UNRESOLVED` khi còn khoảng chặn đang hiệu lực và chỉ chuyển `RESOLVED` khi đã gỡ hết.
- Ảnh hưởng do quản trị viên gây ra (không gắn sự cố) được hệ thống tự gỡ khi phòng và khung giờ của hồ sơ hợp lệ trở lại sau khi sửa phòng, sửa hoặc rút lịch, khoảng chặn, hoặc xác nhận lịch đầy đủ; hồ sơ đã duyệt không còn ảnh hưởng nào khác nhận email `RESTORED`.
- Phòng đã có hồ sơ/lịch sử không xóa, chỉ chuyển `OUT_OF_SERVICE` kèm lý do. Loại thiết bị đã dùng chỉ ngừng cho chọn mới.

### Email
- Mọi thay đổi cần báo ghi `email_outbox` trong cùng giao dịch nghiệp vụ. Loại: `RECEIVED`, `APPROVED`, `REJECTED`, `CANCELLED`, `ROOM_CHANGED`, `WARNING`, `RESTORED`. Lỗi gửi không làm mất hay đổi kết quả nghiệp vụ.
- Lần gửi đầu trong 5 phút kể từ khi lưu sự kiện; thử lại tối đa 3 lần ngoài lần đầu (tổng 4 lần), cách nhau 10, 20, 30 phút (theo ví dụ MH14).
- Worker nhận việc bằng `FOR UPDATE SKIP LOCKED`, cấp lease (`lease_until`, `lease_token`), gửi ngoài giao dịch; chỉ worker giữ token hiện hành được ghi kết quả; hết lease thì đối chiếu lần cũ trước khi cấp lần mới.
- Hết 4 lần vẫn lỗi → `UNSENT`; mất phản hồi → `UNKNOWN`, chỉ ghi `ACCEPTED` khi có xác nhận. Cả hai hiển thị ở MH14; chưa có kênh cảnh báo riêng. Thử lại chỉ tác động email, không chạy lại nghiệp vụ.

### Nhật ký
- `audit_log` chỉ thêm mới (`REVOKE UPDATE, DELETE` với vai trò ứng dụng và trigger chặn). Ghi người thực hiện (rỗng nếu tác vụ hệ thống), thời điểm, đối tượng, hành động, lý do, dữ liệu trước/sau (không chứa mật khẩu hay token), `correlation_id`. Lý do bắt buộc với từ chối và đổi phòng; hủy chỉ ghi khi có.

### Độ dài và mật khẩu
- Trường văn bản thường tối đa 100 ký tự; mục đích, lý do từ chối, nội dung sự cố, lý do nhật ký tối đa 500 ký tự. Mật khẩu băm và JSON dùng `TEXT`/`JSONB`.
- Mật khẩu tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt; kiểm tra trước khi băm.

## 6. Mô hình dữ liệu

Quy ước: bảng và cột `snake_case` tiếng Anh; khóa chính `bigint GENERATED ALWAYS AS IDENTITY` (trừ khi ghi khác); thời điểm `timestamptz`; mặc định mọi cột `NOT NULL` trừ khi ghi "null"; cột `version int NOT NULL DEFAULT 1 CHECK (version > 0)` ở các bảng có ghi `version`. JSON của API dùng `camelCase` của cùng tên.

### Ánh xạ tên PA03 → tên triển khai

| PA03 | Triển khai | PA03 | Triển khai |
|---|---|---|---|
| TaiKhoan | account | SuCo | incident |
| PhienDangNhap | session | LichChan | room_block |
| CoSo | campus | HoSo | booking_request |
| Toa | building | LuotDatPhong | room_booking |
| PhamViQuanLy | management_scope | GiuTamThietBi | hold_equipment |
| Phong | room | HoSoThietBi | request_equipment |
| ThietBi | equipment | SuKienAnhHuong | impact_event |
| PhongThietBi | room_equipment | AnhHuongHoSo | request_impact |
| KhungBuoi | day_part | NhatKy | audit_log |
| PhamViLichDu | schedule_coverage | EmailOutbox | email_outbox |
| LichHocThi | class_exam_schedule | LanGuiEmail | email_attempt |
| CauHinh | app_config | BoDemHoSo | request_counter |

Giá trị enum: vai trò `APPLICANT|STAFF|ADMIN` (NGUOI_DANG_KY|CAN_BO|QUAN_TRI_VIEN); trạng thái tài khoản `ACTIVE|LOCKED`; trạng thái phòng `ACTIVE|OUT_OF_SERVICE`; loại lịch `CLASS|EXAM`; loại chặn `INCIDENT|MAINTENANCE|OTHER`; loại lý do từ chối `INVALID_INFO|UNSUITABLE_ROOM|OTHER`; trạng thái sự cố `UNRESOLVED|RESOLVED`; loại sự kiện `INCIDENT|ROOM_CHANGE|SCHEDULE_CHANGE|RESTORE`; trạng thái ảnh hưởng `MONITORING|RESOLVED`; trạng thái lượt đặt `TEMP_HOLD|REQUEST_HOLD|APPROVED|RELEASED|EXPIRED|INVALIDATED`; mã buổi `MORNING|AFTERNOON`; trạng thái email `PENDING|SENDING|ACCEPTED|UNSENT|UNKNOWN`; kết quả lần gửi `SENDING|ACCEPTED|ERROR|UNKNOWN`. Mọi enum là `varchar` có `CHECK`.

### Bảng

**account** — `id`; `email varchar(100)` UNIQUE (đã trim, chữ thường); `password_hash text`; `full_name varchar(100)` không rỗng; `phone varchar(100)`; `default_unit_name varchar(100)` null; `role`; `status` DEFAULT `ACTIVE`; `created_at`; `version`. Đổi vai trò, khóa, đặt lại mật khẩu và thu hồi phiên trong cùng giao dịch.

**session** — `id`; `account_id` FK; `token_hash text` UNIQUE; `created_at`; `expires_at` CHECK `> created_at`; `revoked_at` null. Index `(account_id, expires_at) WHERE revoked_at IS NULL`.

**campus** — `id`; `code` UNIQUE; `name`. Không xóa khi còn tòa, phòng, phạm vi tham chiếu.

**building** — `id`; `campus_id` FK; `code`; `name`. UNIQUE `(campus_id, code)`; UNIQUE `(campus_id, id)`.

**management_scope** — `id`; `staff_id` FK `account` (role `STAFF`, kiểm tra bằng trigger); `campus_id` FK; `building_id` null (null = cả cơ sở). FK ghép `(campus_id, building_id)` → `building(campus_id, id)` khi có giá trị. UNIQUE `(staff_id, campus_id) WHERE building_id IS NULL`; UNIQUE `(staff_id, building_id) WHERE building_id IS NOT NULL`.

**room** — `id`; `building_id` FK; `code` UNIQUE; `name`; `floor int` (cho phép âm); `capacity int CHECK > 0`; `status` DEFAULT `ACTIVE`; `out_of_service_reason` null (bắt buộc không rỗng khi `OUT_OF_SERVICE`); `version`. Index `(building_id, floor, capacity)`. Không xóa phòng đã có hồ sơ/lịch sử.

**equipment** — `id`; `name` UNIQUE; `active boolean DEFAULT true`.

**room_equipment** — PK `(room_id, equipment_id)`; `quantity int CHECK > 0`. Index `(equipment_id, quantity)`. Không có dòng nghĩa là số lượng 0. Đổi thiết bị khóa `room`, tăng `room.version` và xác định hồ sơ bị ảnh hưởng trong cùng giao dịch.

**day_part** — `code` PK (`MORNING|AFTERNOON`); `start_time time(0)`; `end_time time(0)` sau `start_time`. Đúng hai dòng: 07:30–11:50, 12:40–17:00. Dữ liệu tham chiếu, không phải tham số cấu hình. Chỉ phục vụ cơ sở Linh Trung; khi thêm cơ sở sẽ thêm `campus_id` vào khóa.

**schedule_coverage** — PK `(room_id, date)`; `class_complete boolean DEFAULT false`; `exam_complete boolean DEFAULT false`; `updated_at`. Nhập/xóa lịch và cập nhật xác nhận khóa `room` và ghi cùng giao dịch.

**class_exam_schedule** — `id`; `room_id` FK; `kind`; `content varchar(100)`; `starts_at`; `ends_at` (CHECK `> starts_at`, giây 0, cùng ngày địa phương); `active boolean DEFAULT true` (false khi rút lịch); `version`. Index `(room_id, starts_at, ends_at) WHERE active`. Không tự bỏ giờ nghỉ khỏi một khoảng lịch đã nhập.

**incident** — `id`; `room_id` FK; `reporter_id` FK `account` (role `STAFF`, phạm vi chứa phòng — Service kiểm tra trước khi ghi); `description varchar(500)` không rỗng; `recorded_at`; `status` DEFAULT `UNRESOLVED`; `resolved_at` null (bắt buộc khi `RESOLVED`); `version`. Index `(room_id, status)`.

**room_block** — `id`; `room_id` FK; `incident_id` FK null (trigger: cùng phòng); `block_type`; `reason varchar(100)` bắt buộc; `starts_at`; `ends_at` CHECK `> starts_at`; `active boolean DEFAULT true`; `version`. Index `(room_id, starts_at, ends_at) WHERE active`. Khôi phục một phần: điều chỉnh/tách khoảng và ghi nhật ký.

**booking_request** — `id`; `code` UNIQUE; `operation_id uuid` UNIQUE; `request_fingerprint text` (băm nội dung chuẩn hóa); `applicant_id` FK `account` (role `APPLICANT`, Service kiểm tra); `initial_room_id` FK (bất biến); `current_room_id` FK; `unit_name varchar(100)`; `activity_name varchar(100)` không rỗng; `purpose varchar(500)` không rỗng; `attendee_count int CHECK > 0`; `day_part_code` FK; `starts_at`; `ends_at` (phút 00/30, giây 0, ít nhất 1 giờ sau `starts_at`, cùng ngày và buổi); `status`; `reject_reason_type` null; `reject_reason varchar(500)` null (cả hai bắt buộc khi `REJECTED`); `submitted_at`; `version`. Index `(applicant_id, submitted_at DESC)`, `(status, current_room_id, starts_at)`.

**room_booking** — `id`; `room_id` FK; `applicant_id` FK (role `APPLICANT`); `request_id` FK null (null khi giữ tạm, bắt buộc khi đã chuyển cho hồ sơ); `day_part_code` FK; `attendee_count int CHECK > 0`; `starts_at`; `ends_at` (phút 00/30, giây 0, trong buổi, ít nhất 1 giờ); `status`; `hold_expires_at` null (bắt buộc khi `TEMP_HOLD`, giữ giá trị cũ trên dòng hết hiệu lực để tra cứu); `created_at`; `ended_at` null (mốc nhả, hết hạn hoặc vô hiệu).
- `EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at, '[]') WITH &&) WHERE (status IN ('TEMP_HOLD','REQUEST_HOLD','APPROVED'))`.
- `UNIQUE (request_id) WHERE status IN ('REQUEST_HOLD','APPROVED')`.
- `CHECK` liên hệ `status`–`request_id`–`hold_expires_at`.
- Trigger: khi đang giữ cho hồ sơ, `room_id`, `applicant_id`, giờ, buổi, số người khớp `booking_request` (phi chuẩn hóa có chủ đích vì `EXCLUDE` chỉ dùng được cột của chính bảng).
- Index `(hold_expires_at) WHERE status = 'TEMP_HOLD'`.
- `EXCLUDE` chỉ dựa trên `status`; chỗ giữ tạm quá hạn được Service chuyển `EXPIRED` trong cùng giao dịch trước khi giữ phòng mới. Lịch học/thi và khoảng chặn do Service kiểm tra, sau khi khóa dòng `room`.

**hold_equipment** — PK `(booking_id, equipment_id)`; `quantity int CHECK > 0`. Chỉ sửa khi lượt còn `TEMP_HOLD` và còn hạn; khi gửi hồ sơ sao chép sang `request_equipment` và giữ dữ liệu cũ.

**request_equipment** — PK `(request_id, equipment_id)`; `quantity int CHECK > 0`.

**impact_event** — `id`; `room_id` FK; `incident_id` FK null (trigger: cùng phòng); `audit_log_id` FK; `event_type`; `impact_starts_at`; `impact_ends_at` null (null = chưa xác định hạn; nếu có thì `>` `impact_starts_at`); `summary varchar(100)`; `created_at`. Index `(room_id, created_at)`. Sự kiện gốc chỉ tạo một lần; chức năng ghi nhận sự cố dùng lại sự kiện do chức năng quản lý phòng/lịch đã tạo.

**request_impact** — PK `(event_id, request_id)`; `status` ; `recorded_at`; `resolved_at` null (bắt buộc khi `RESOLVED`); `resolved_by` FK `account` null (null nếu hệ thống); `resolution varchar(100)` null (tự do: đổi phòng, hủy, từ chối, kiểm tra khôi phục). Index `(request_id) WHERE status = 'MONITORING'`. Kết thúc một ảnh hưởng không xóa các ảnh hưởng khác; tăng `booking_request.version` khi đổi tập ảnh hưởng.

**audit_log** — `id`; `actor_id` FK null; `request_id` FK null; `occurred_at` DEFAULT now; `object_type varchar(100)` (tự do, không `CHECK`); `object_id varchar(100)` (liên kết đa hình, không phải FK); `action varchar(100)` (tự do); `reason varchar(500)` null; `data_before jsonb` null; `data_after jsonb` null; `correlation_id uuid`. Index `(request_id, occurred_at)`, `(object_type, object_id, occurred_at)`, `(correlation_id)`. Thay đổi nghiệp vụ và nhật ký commit cùng nhau.

**email_outbox** — `id`; `audit_log_id` FK; `request_id` FK; `kind`; `recipient varchar(100)` (bản sao email đã chuẩn hóa); `content jsonb` (tiêu đề, mẫu, dữ liệu đã chốt gồm phòng cũ/mới, lý do); `status` DEFAULT `PENDING`; `attempt_count smallint DEFAULT 0 CHECK BETWEEN 0 AND 4`; `created_at`; `next_attempt_at` null; `lease_until` null; `lease_token uuid` null; `accepted_at` null; `last_error varchar(100)` null (đã lọc dữ liệu nhạy cảm). UNIQUE `(audit_log_id, kind, recipient)`. Index `(status, next_attempt_at, created_at)`. `id` làm khóa chống trùng với dịch vụ gửi thư nếu hỗ trợ.

**email_attempt** — `id`; `email_id` FK; `attempt_no smallint CHECK BETWEEN 1 AND 4`; `started_at`; `ended_at` null; `result`; `provider_request_id varchar(100)` null; `error varchar(100)` null. UNIQUE `(email_id, attempt_no)`; unique index có điều kiện: tối đa một lần `SENDING` mỗi email.

**app_config** — `key varchar(100)` PK (chỉ `HOLD_MINUTES`); `value_minutes int DEFAULT 15 CHECK > 0`; `updated_by` FK `account` (role `ADMIN`, Service kiểm tra); `updated_at`; `version`. Một dòng; đổi giá trị kiểm tra `version`, khóa dòng và ghi nhật ký. Điều kiện hủy 24 giờ, hạn gửi email 5 phút và số lần thử lại là hằng số mã nguồn.

**request_counter** — `month date` PK (ngày đầu tháng, múi giờ địa phương); `last_number bigint CHECK > 0`. Cấp số: `INSERT ... ON CONFLICT (month) DO UPDATE SET last_number = request_counter.last_number + 1 RETURNING last_number`, cùng giao dịch tạo hồ sơ. Định dạng không cắt số khi vượt 99999. UNIQUE `booking_request.code` là lớp bảo vệ cuối.

### Khóa và đồng thời
- Khi giữ, cấp, đổi phòng hoặc cập nhật dữ liệu ảnh hưởng lịch: khóa dòng `room` trước khi kiểm tra và ghi; khóa nhiều phòng theo thứ tự `id` tăng dần.
- Kiểm tra vai trò của khóa ngoại trỏ tới `account` do Service thực hiện trước khi ghi; riêng các ràng buộc ghi "trigger" thì CSDL kiểm tra thêm.

### Dữ liệu khởi tạo
Nạp bằng script seed trước khi dùng:
- `account`: một quản trị viên đầu tiên (email và mật khẩu đọc từ biến môi trường, không lưu trong mã nguồn).
- `campus`: một dòng, cơ sở Linh Trung.
- `building`: các dãy D, E, F, G và NĐH của cơ sở Linh Trung.
- `room`: 89 phòng trong `docs/data/rooms-linh-trung.md` (mã phòng, sức chứa; tòa suy ra từ mã; tầng suy ra từ mã: chữ số đầu sau ký tự dãy hoặc sau `NĐH`; `PMT_D2xx` thuộc dãy D tầng 2).
- `day_part`: hai dòng như trên.
- `app_config`: `HOLD_MINUTES = 15`, `updated_by` trỏ tới quản trị viên đầu tiên.

Thiết bị, trang bị phòng, lịch học/thi, khoảng chặn và xác nhận lịch đầy đủ do quản trị viên nhập qua MH11.

## 7. Luồng nghiệp vụ chính

**Gửi hồ sơ.** Người đăng ký nhập tiêu chí (MH04) → Service tìm phòng → chọn phòng, xác nhận giữ: giao dịch khóa `room`, kiểm tra quyền, điều kiện phòng, lịch, chuyển chỗ giữ quá hạn sang `EXPIRED`, tạo `TEMP_HOLD` kèm thiết bị → MH05 điền đơn vị, hoạt động, mục đích → Gửi: giao dịch kiểm tra `operation_id`, khóa `room`, kiểm tra chỗ giữ và lịch, cấp mã, lưu hồ sơ, `TEMP_HOLD` → `REQUEST_HOLD`, sao chép thiết bị, ghi nhật ký và outbox `RECEIVED` → trả mã hồ sơ → worker gửi email.

**Duyệt.** Cán bộ mở hồ sơ ở MH09 → kiểm tra lịch, chọn phòng → duyệt: giao dịch khóa `room`(s) theo thứ tự `id`, kiểm tra lại, cập nhật hồ sơ và `room_booking` → `APPROVED`, đổi `current_room_id` nếu cấp phòng khác (giải phóng lượt cũ), ghi nhật ký và outbox `APPROVED`.

**Từ chối.** Cán bộ chọn loại lý do và mô tả → giao dịch kiểm tra `version`, chuyển `REJECTED`, `room_booking` → `RELEASED`, ghi nhật ký và outbox `REJECTED`.

**Hủy.** Người đăng ký xác nhận → giao dịch kiểm tra quyền sở hữu, trạng thái, hạn 24 giờ, `version` → `CANCELLED`, `room_booking` → `RELEASED`, kết thúc theo dõi sự cố của hồ sơ nếu có, ghi nhật ký và outbox `CANCELLED`.

**Thay đổi dữ liệu phòng/lịch hoặc sự cố.** Xem trước ảnh hưởng → xác nhận → giao dịch: lưu thay đổi và `audit_log`, tạo `impact_event`, `INVALIDATED` các `TEMP_HOLD` bị ảnh hưởng, ghi `request_impact` cho hồ sơ `PENDING`/`APPROVED`, outbox `WARNING` cho hồ sơ `APPROVED` → chuyển danh sách cho cán bộ.

**Đổi phòng.** Cán bộ chọn hồ sơ `APPROVED` bị ảnh hưởng → tìm phòng thay thế (cùng ngày giờ) → xác nhận kèm lý do → giao dịch kiểm tra lại, khóa phòng cũ và mới theo thứ tự `id`, cập nhật, ghi nhật ký với phòng cũ/mới, kết thúc ảnh hưởng đã giải quyết, outbox `ROOM_CHANGED`.

**Khôi phục phòng.** Cán bộ xác nhận khoảng thời gian → kiểm tra nguyên nhân chặn khác → mở lại khoảng hợp lệ, bỏ cờ cho hồ sơ còn ở phòng cũ khi hợp lệ, outbox `RESTORED`.

**Email.** Worker chọn email đến hạn bằng `FOR UPDATE SKIP LOCKED`, cấp lease → gọi Adapter ngoài giao dịch → ghi `email_attempt` và cập nhật `email_outbox` (`ACCEPTED`, thử lại có lịch, `UNSENT`, `UNKNOWN`).

**Thu hồi chỗ giữ.** Worker chạy định kỳ (nhỏ hơn 1 phút) chuyển `TEMP_HOLD` quá `hold_expires_at` sang `EXPIRED`.

## 8. Giao diện

Giao diện React, MUI, tiếng Việt, dùng chung tên, màu và thanh điều hướng. Chi tiết bố cục theo PA03 mục 6.3.

| Mã | Màn hình | Đối tượng |
|---|---|---|
| MH01 | Trang chủ | Mọi người dùng |
| MH02 | Đăng nhập | Ba vai trò |
| MH03 | Đăng ký tài khoản | Khách |
| MH04 | Tra cứu và chọn phòng | Người đăng ký |
| MH05 | Lập và gửi hồ sơ | Người đăng ký |
| MH06 | Hồ sơ của tôi | Người đăng ký |
| MH07 | Chi tiết hồ sơ | Người đăng ký; quản trị viên chỉ xem (mở từ MH14) |
| MH08 | Hồ sơ cần xử lý | Cán bộ |
| MH09 | Xét duyệt hồ sơ | Cán bộ |
| MH10 | Sự cố phòng | Cán bộ |
| MH11 | Phòng và lịch bận (thẻ: Phòng, Danh mục, Lịch học, Lịch thi, Khoảng chặn, Xác nhận lịch đầy đủ, Thời gian giữ chỗ) | Quản trị viên |
| MH12 | Quản lý tài khoản | Quản trị viên |
| MH13 | Trang lỗi 403, 404, 503 | Mọi người dùng |
| MH14 | Theo dõi email | Quản trị viên |

Điều hướng sau đăng nhập: người đăng ký → MH04, MH06; cán bộ → MH08, MH10; quản trị viên → MH11, MH12, MH14. MH04 → MH05 sau khi giữ phòng; MH05 có nút Đổi phòng hoặc nhu cầu mở lại MH04 và giữ nội dung đã nhập; MH05/MH06 → MH07; MH08 → MH09; thay đổi ở MH11 đưa hồ sơ `PENDING` về MH08 và mã sự kiện của hồ sơ `APPROVED` sang MH10; MH14 → MH07 (chỉ xem). Chưa đăng nhập hoặc hết phiên mở MH02; thiếu quyền mở MH13 (403).

Quy tắc chung: lỗi nhập hiện cạnh ô cần sửa; lỗi tải hiện ở khu vực lỗi và cho thử lại; nút gửi bị khóa khi đang xử lý; mất kết nối lúc gửi thì kiểm tra hồ sơ đã lưu chưa (theo `operation_id`) trước khi cho gửi lại; MH13 có ba biến thể với nút Về trang chính hoặc Thử tải lại.

## 9. Cấu trúc repo và quy ước

```
NMPM/
  package.json            # npm workspaces: backend, frontend
  .env.example
  README.md
  backend/
    package.json
    src/
      app.js, server.js
      config/             # env, db pool
      middleware/         # auth, role, validate, error
      modules/
        accounts/         # M1: routes, controller, service, repository
        catalog-rooms/    # M2
        booking-search/   # M3
        requests/         # M4
        incidents/        # M5
        notifications/    # M6 (service, adapter)
      common/             # audit log, clock, errors, time rules
      worker/             # worker.js: hold expiry, email
    db/
      migrations/         # 0001_*.sql ...
      seed/               # seed script, rooms data
      migrate.js
    tests/                # unit, integration
  frontend/
    package.json, vite.config.js
    src/
      pages/              # MH01 ... MH14
      components/, api/, auth/, theme/
    e2e/                  # Playwright
  docs/
    specs/, plans/, data/
```

Lệnh ở thư mục gốc: một lệnh chạy server, worker và frontend ở chế độ phát triển; lệnh riêng cho migrate, seed, test, e2e.

Biến môi trường (`.env.example`): `DATABASE_URL`, `PORT`, `SESSION_COOKIE_NAME`, `SESSION_TTL_HOURS`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`. Cổng mặc định: API 3000, Vite 5173, PostgreSQL 5432, Mailpit SMTP 1025 và web 8025.

### Git
- `main` luôn chạy được; mỗi việc trên nhánh `feature/<mô-đun>-<việc>`; hợp nhất bằng pull request, cần ít nhất một thành viên khác duyệt.
- Commit theo Conventional Commits bằng tiếng Anh, ví dụ `feat(booking): add hold expiry worker`.
- Mã nguồn và cấu hình trong repo không chứa bí mật; `.env` không commit.

### Quy ước mã
- Tên bảng, cột, biến, hàm, route và trường JSON bằng tiếng Anh; chuỗi giao diện và nội dung email bằng tiếng Việt.
- Câu SQL dùng tham số (`$1`, `$2`), không nối chuỗi.
- Repository là nơi duy nhất chứa SQL; Service nhận đồng hồ qua tham số.
- Mã lỗi API thống nhất (`VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `STALE_VERSION`, `UNDETERMINED`) kèm `correlation_id`.

## 10. API

Tiền tố `/api`. Mọi API ngoài `register`, `login` yêu cầu phiên.

| Nhóm | Endpoint | Vai trò |
|---|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | Khách / mọi vai trò |
| Tài khoản | `GET,POST /accounts`; `GET,PATCH /accounts/:id`; `POST /accounts/:id/lock`, `/unlock`, `/reset-password` | ADMIN |
| Danh mục | `GET /campuses`, `/buildings`, `/equipment` (mọi vai trò); `POST,PATCH` các tài nguyên này | GET: đăng nhập; ghi: ADMIN |
| Phòng | `GET /rooms`, `GET /rooms/:id` (đăng nhập); `POST /rooms`, `PATCH /rooms/:id` | ADMIN ghi |
| Lịch | `GET,POST,PATCH /schedules`; `GET,PUT /schedule-coverage`; `GET,POST,PATCH /room-blocks`; `GET,PUT /config/hold-minutes` | ADMIN |
| Xem trước ảnh hưởng | `POST /impact-preview` | ADMIN |
| Tìm và giữ chỗ | `POST /room-search`; `POST /holds`; `PATCH /holds/:id`; `DELETE /holds/:id` | APPLICANT |
| Hồ sơ | `POST /requests`; `GET /requests`; `GET /requests/:id`; `POST /requests/:id/cancel` | APPLICANT (của mình); riêng `GET /requests/:id` cho thêm ADMIN, chỉ xem |
| Xử lý hồ sơ | `GET /staff/requests`; `GET /staff/requests/:id`; `POST /staff/requests/:id/conflict-check`; `POST /staff/requests/:id/approve`; `POST /staff/requests/:id/reject` | STAFF |
| Sự cố | `GET,POST /incidents`; `POST /incidents/:id/restore`; `GET /impacts`; `POST /impacts/:requestId/change-room` | STAFF |
| Email | `GET /emails`; `GET /emails/:id` | ADMIN |

