# Phần D — Frontend

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cài đặt 14 màn hình MH01–MH14 bằng React, làm việc với dữ liệu giả theo hợp đồng API cho đến khi backend sẵn sàng, rồi chuyển sang backend thật.

**Architecture:** React SPA (Vite, MUI, React Router). Mọi lời gọi API đi qua `src/api/client.js`. Trong test, MSW trả dữ liệu theo `docs/contracts/*.md`; chạy phát triển, Vite proxy `/api` tới `http://localhost:3000` (cùng origin).

**Tech Stack:** React, Vite, MUI, React Router, Vitest, React Testing Library, MSW, Playwright.

**Spec:** `docs/specs/room-booking-design.md` (mục 4, 5, 8, 10). Bố cục chi tiết từng màn hình: PA03 mục 6.3. Hợp đồng API: `docs/contracts/*.md` (B0, C0). Ràng buộc chung: `00-overview.md`.

**Global Constraints:** áp dụng từ file tổng quan.

Thư viện frontend do D cài ở D0. Mỗi trang là một thư mục `src/pages/<MHxx>/` có `index.jsx` và test cạnh nó. Giao diện bằng tiếng Việt; thời điểm hiển thị theo `Asia/Ho_Chi_Minh`. Test mức trang dùng quy ước: render trang với `renderWithProviders(ui, { route, user })` (D0), handler MSW lấy từ `src/mocks/handlers/`.

---

### Task D0: Khung ứng dụng, mock theo hợp đồng, API client

**Files:**
- Create: `frontend/package.json`, `vite.config.js`, `index.html`, `src/main.jsx`, `src/App.jsx`, `src/theme.js`
- Create: `src/api/client.js`, `src/mocks/server.js`, `src/mocks/handlers/*.js`, `src/test/renderWithProviders.jsx`, `src/utils/datetime.js`
- Test: `frontend/src/api/client.test.js`, `frontend/src/utils/datetime.test.js`

**Interfaces:**
- Produces: `apiFetch(path: string, options?: { method?, body?, signal? }): Promise<any>` (gắn `credentials: 'include'`, ném `ApiError { status, code, message, details, correlationId }` khi lỗi); `formatDateTime(iso: string): string` (định dạng `dd/MM/yyyy HH:mm` giờ địa phương); `toIsoFromLocal(date: string, time: string): string`; `renderWithProviders`.
- Consumes: hợp đồng `docs/contracts/*.md` (B0, C0).

- [ ] **Step 1: Write failing tests**
  - `client.test.js`: phản hồi 409 `{ error: { code: 'STALE_VERSION', message, correlationId } }` làm `apiFetch` ném `ApiError` với `code === 'STALE_VERSION'`; phản hồi 204 trả `null`; body object được gửi dạng JSON với header `Content-Type`.
  - `datetime.test.js`: `formatDateTime('2026-12-14T01:00:00.000Z') === '14/12/2026 08:00'`; `toIsoFromLocal('2026-12-14', '08:00') === '2026-12-14T01:00:00.000Z'`.
- [ ] **Step 2:** Run `npm test -w frontend` — Expected: FAIL.
- [ ] **Step 3: Implement** (hai phần: (a) khung Vite, `apiFetch`, `datetime`, `renderWithProviders` — làm ngay; (b) handler MSW cho từng endpoint — làm sau khi B0 và C0 hợp nhất): cài đặt toàn bộ thư viện frontend; `vite.config.js` proxy `/api`; handler MSW cho mọi endpoint trong `docs/contracts/` (dữ liệu mẫu nhỏ, cố định, nằm trong thư mục `mocks/`, không dùng ngoài test); script `dev` của workspace chạy Vite cổng 5173.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `chore(frontend): scaffold vite app, api client and contract mocks`

### Task D1: Điều hướng, xác thực, MH01, MH02, MH03, MH13

**Files:**
- Create: `src/auth/AuthContext.jsx`, `src/auth/guards.jsx`, `src/components/AppLayout.jsx`, `src/pages/MH01/index.jsx`, `MH02/index.jsx`, `MH03/index.jsx`, `MH13/index.jsx`
- Test: `src/auth/guards.test.jsx`, `src/pages/MH02/MH02.test.jsx`, `src/pages/MH03/MH03.test.jsx`, `src/pages/MH13/MH13.test.jsx`

**Interfaces:**
- Produces: `useAuth(): { user: { id, fullName, defaultUnitName, role } | null, login(email, password): Promise<void>, logout(): Promise<void>, loading: boolean }`; `<RequireRole roles={[...]}>`; điều hướng sau đăng nhập: `APPLICANT` → `/search` (MH04), `STAFF` → `/staff/requests` (MH08), `ADMIN` → `/admin/rooms` (MH11); `<ErrorPage code={403|404|503} />`.

- [ ] **Step 1: Write failing tests**
  - Guard: chưa đăng nhập vào `/requests` → chuyển `/login`; `APPLICANT` vào `/admin/rooms` → hiện trang 403 (MH13), tiêu đề "Không thể truy cập trang này".
  - Phiên đang mở bị khóa (tài khoản bị khóa khi đang có phiên): một lời gọi API trả 401 làm `AuthContext` đặt `user = null` và chuyển `/login`.
  - MH02: nút "Đăng nhập" bị khóa và hiện "Đang xử lý" khi đang gửi; sai thông tin hiện "Email hoặc mật khẩu chưa đúng"; tài khoản khóa (403 `ACCOUNT_LOCKED`) hiện hướng dẫn liên hệ quản trị viên; lỗi mạng hiện nút Thử lại; có nút ẩn/hiện mật khẩu.
  - MH03: bắt buộc đủ họ tên, email, số điện thoại, đơn vị, mật khẩu (thiếu ô nào báo ngay cạnh ô đó); dưới ô mật khẩu luôn hiện "Ít nhất 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt"; mật khẩu `abc12345` báo lỗi cạnh ô mật khẩu và các ô khác giữ giá trị; email trùng (409) báo cạnh ô email kèm liên kết "Đăng nhập"; thành công hiện nút "Đăng nhập".
  - MH01: khách thấy nút "Tra cứu và mượn phòng" dẫn tới `/login`; người dùng đã đăng nhập thấy các mục theo vai trò (người đăng ký: MH04, MH06; cán bộ: MH08, MH10; quản trị viên: MH11, MH12, MH14).
  - MH13: ba biến thể 403/404/503 có đúng tiêu đề, nội dung và nút ("Về trang chính", "Thử tải lại" cho 503).
- [ ] **Step 2:** Run `npm test -w frontend -- src/auth src/pages/MH02 src/pages/MH03 src/pages/MH13` — Expected: FAIL.
- [ ] **Step 3: Implement** bằng MUI; thanh điều hướng và tên hệ thống dùng chung ở `AppLayout`; route trong `App.jsx`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): add routing, auth guards and MH01-MH03, MH13`

### Task D2: Tra cứu và chọn phòng (MH04), lập và gửi hồ sơ (MH05)

**Files:**
- Create: `src/pages/MH04/index.jsx`, `SearchForm.jsx`, `RoomList.jsx`, `HoldDialog.jsx`; `src/pages/MH05/index.jsx`, `HoldBanner.jsx`; `src/state/bookingDraft.jsx`
- Test: `src/pages/MH04/MH04.test.jsx`, `src/pages/MH05/MH05.test.jsx`

**Interfaces:**
- Produces: `bookingDraft` giữ `{ search, hold, form: { unitName, activityName, purpose } }` giữa MH04 và MH05; khi quay lại MH04 từ MH05 nội dung đã nhập vẫn còn.
- Consumes: `POST /api/room-search`, `POST/PATCH/DELETE /api/holds`, `POST /api/requests` (hợp đồng C0).

- [ ] **Step 1: Write failing tests**
  - MH04: ô giờ chỉ cho chọn mốc phút 00/30 trong buổi (sáng 07:30–11:30, chiều 13:00–17:00 như spec mục 5); chọn ngày cách hôm nay 6 hoặc 15 ngày hiện "Ngày sử dụng phải cách ngày đặt từ 7 đến 14 ngày (từ 1 đến 2 tuần)" cạnh ô ngày và không gọi API; giờ kết thúc ít hơn 1 giờ sau giờ bắt đầu hiện lỗi cạnh ô Giờ kết thúc và đưa con trỏ về ô đó.
  - Trong lúc tìm, nút "Tìm phòng phù hợp" bị khóa; kết quả hiện mã, tên, vị trí, sức chứa, thiết bị, phòng sức chứa gần nhất đứng đầu; rỗng hiện nguyên nhân (`NO_CAPACITY` → "Không có phòng đủ sức chứa") và giữ số người, thiết bị đã nhập (số người lớn hơn sức chứa mọi phòng); phòng có `availability: 'UNDETERMINED'` vẫn được liệt kê với nhãn "Chưa xác định", nút chọn phòng bị khóa và có nút "Thử lại"; phòng `FREE` chọn được bình thường.
  - Chọn phòng mở hộp xác nhận ghi rõ phòng, ngày, khung giờ; xác nhận thành công chuyển `/request/new` (MH05); 409 `ROOM_BUSY` làm tải lại danh sách và hiện thông báo.
  - MH05: hiện "Đang giữ phòng E301 · 18/12/2026, 14:00–16:00 · Còn mm:ss", đếm ngược theo `holdExpiresAt`; hết hạn thì khóa "Gửi hồ sơ" và hiện "Đã hết thời gian giữ phòng. Chọn lại phòng để tiếp tục." cùng nút "Chọn lại phòng" mở MH04 giữ nội dung; ô Đơn vị điền sẵn từ `user.defaultUnitName` (lấy từ `GET /api/auth/me`) và sửa được.
  - "Gửi hồ sơ": nhấp đúp chỉ gửi một lần (nút khóa ngay) và dùng cùng một `operationId`; tên hoạt động chỉ khoảng trắng hoặc dài hơn 100 ký tự, mục đích dài hơn 500 ký tự báo lỗi cạnh ô (chuỗi chỉ khoảng trắng hoặc vượt giới hạn); gửi thành công hiện "Đã tiếp nhận hồ sơ" với mã và nút "Xem chi tiết hồ sơ"; mất kết nối hiện "Mất kết nối. Hệ thống sẽ kiểm tra kết quả sau khi kết nối lại." rồi gửi lại cùng `operationId` (kết quả 200 hiện mã đã tạo).
  - "Bỏ đăng ký" sau xác nhận gọi `DELETE /api/holds/:id`.
- [ ] **Step 2:** Run `npm test -w frontend -- src/pages/MH04 src/pages/MH05` — Expected: FAIL.
- [ ] **Step 3: Implement**; đồng hồ đếm ngược dùng `holdExpiresAt` từ server, không dùng giờ trình duyệt làm nguồn chính.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): add room search, hold and request submission pages`

### Task D3: Hồ sơ của tôi (MH06), chi tiết và hủy (MH07)

**Files:**
- Create: `src/pages/MH06/index.jsx`, `src/pages/MH07/index.jsx`, `Timeline.jsx`, `CancelDialog.jsx`, `src/components/StatusChip.jsx`
- Test: `src/pages/MH06/MH06.test.jsx`, `src/pages/MH07/MH07.test.jsx`

**Interfaces:**
- Produces: `<StatusChip status={'PENDING'|'APPROVED'|'REJECTED'|'CANCELLED'} endsAt={iso} />` hiện "Chờ xử lý", "Đã duyệt", "Bị từ chối", "Đã hủy" và nhãn "Đã qua giờ sử dụng" khi `endsAt` đã qua; `MH07` nhận `?mode=readonly` cho quản trị viên.

- [ ] **Step 1: Write failing tests**
  - MH06: danh sách hồ sơ mới nhất đứng đầu; lọc theo mã, trạng thái, khoảng ngày; chưa có hồ sơ dẫn tới "Tra cứu phòng"; lọc không có kết quả hiện nút "Đặt lại bộ lọc".
  - MH07: hiện thông tin, phòng, mốc thời gian (gửi, duyệt, từ chối, đổi phòng, hủy) kèm lý do; hồ sơ `APPROVED` bị ảnh hưởng hiện nhãn "Cần xử lý thủ công" và phòng bị ảnh hưởng; hồ sơ `REJECTED`/`CANCELLED`/đã qua giờ ghi phòng chỉ để tra cứu.
  - Hủy hồ sơ `PENDING`: hộp xác nhận ghi mã hồ sơ và "lịch giữ sẽ được giải phóng", có ô lý do tùy chọn; xác nhận gọi `POST /api/requests/:id/cancel` kèm `version`; thành công hiện "Đã hủy".
  - Hồ sơ `APPROVED` còn dưới 24 giờ (server trả 403 `CANCEL_WINDOW_CLOSED`) hiện hướng dẫn liên hệ cán bộ; 409 `STALE_VERSION` hiện "Hồ sơ vừa được cập nhật. Tải thông tin mới để tiếp tục." với nút tải lại.
  - 403 khi mở hồ sơ người khác chuyển trang MH13 403; tải lỗi hiện "Thông tin đang hiện là bản cũ" kèm nút tải lại.
  - `?mode=readonly`: không có nút hủy.
- [ ] **Step 2:** Run `npm test -w frontend -- src/pages/MH06 src/pages/MH07` — Expected: FAIL.
- [ ] **Step 3: Implement**; `StatusChip` là thành phần dùng chung cho MH06–MH10.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): add request list, detail and cancel pages`

### Task D4: Hồ sơ cần xử lý (MH08), xét duyệt (MH09)

**Files:**
- Create: `src/pages/MH08/index.jsx`, `src/pages/MH09/index.jsx`, `ConflictPanel.jsx`, `ApproveDialog.jsx`, `RejectDialog.jsx`
- Test: `src/pages/MH08/MH08.test.jsx`, `src/pages/MH09/MH09.test.jsx`

**Interfaces:**
- Consumes: `GET /api/staff/requests`, `GET /api/staff/requests/:id`, `POST .../conflict-check|approve|reject` (hợp đồng C0).

- [ ] **Step 1: Write failing tests**
  - MH08: hồ sơ gửi sớm nhất đứng đầu; tìm theo mã hoặc tên hoạt động; lọc đơn vị và khoảng ngày; "Mở hồ sơ" dẫn MH09.
  - MH09: kết quả kiểm tra hiện đúng ba trạng thái "Không xung đột", "Có xung đột" (kèm loại lịch gây trùng: "lịch thi") và "Chưa xác định"; "Chưa xác định" khóa nút "Duyệt và cấp phòng" và có "Kiểm tra lại"; có xung đột thì hiện danh sách `suggestions` và nút "Tìm phòng thay thế".
  - Duyệt: hộp xác nhận ghi mã hồ sơ, phòng sẽ cấp, thời gian; thành công hiện "Đã duyệt" và phòng đã cấp; 409 `ROOM_BUSY`/`STALE_VERSION` tải lại thông tin.
  - Từ chối: bắt buộc chọn loại lý do ("Thông tin sai/thiếu", "Phòng không phù hợp", "Lý do khác") và nhập mô tả; mô tả rỗng hiện lỗi cạnh ô và giữ cán bộ ở hộp thoại; thành công hiện "Bị từ chối".
  - Khi `startsAt` đã qua nút "Duyệt" bị khóa, vẫn có "Từ chối hồ sơ".
  - 403 (ngoài phạm vi) chuyển MH13; trạng thái email không hiển thị cho cán bộ.
- [ ] **Step 2:** Run `npm test -w frontend -- src/pages/MH08 src/pages/MH09` — Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): add staff queue and approval pages`

### Task D5: Sự cố phòng (MH10)

**Files:**
- Create: `src/pages/MH10/index.jsx`, `IncidentForm.jsx`, `AffectedRequestCard.jsx`, `RestoreDialog.jsx`
- Test: `src/pages/MH10/MH10.test.jsx`

**Interfaces:**
- Consumes: `GET,POST /api/incidents`, `POST /api/incidents/:id/restore`, `GET /api/impacts`, `POST /api/impacts/:requestId/change-room`, `POST /api/staff/requests/:id/conflict-check`.

- [ ] **Step 1: Write failing tests**
  - Danh sách sự cố hiện mã, phòng, khoảng thời gian, lý do, trạng thái; mở bằng `?eventId=` (gọi `GET /api/incidents?eventId=` và `GET /api/impacts?eventId=`) hiển thị đúng sự kiện do MH11 chuyển sang.
  - Ghi nhận sự cố: xác nhận phòng, giờ bắt đầu, giờ kết thúc, lý do; kết thúc không sau bắt đầu hoặc lý do rỗng hiện lỗi cạnh ô; thành công cũng chấp nhận khi không có hồ sơ bị ảnh hưởng.
  - Thẻ hồ sơ `APPROVED` bị ảnh hưởng có nhãn "Cần xử lý thủ công", phòng cũ, chọn phòng thay thế (theo `suggestions`); "Xác nhận đổi phòng" ghi rõ phòng cũ, phòng mới, ngày giờ, yêu cầu nhập lý do; thành công hiện phòng mới và hồ sơ vẫn "Đã duyệt"; 409 `ROOM_BUSY` quay về chọn phòng và giữ nhãn.
  - Chưa có phòng thay thế hoặc "Chưa xác định" giữ nhãn và hiện hướng dẫn bước tiếp theo.
  - "Khôi phục phòng": chọn khoảng thời gian, xác nhận, hiện kết quả từng hồ sơ; dùng được cả khi danh sách hồ sơ bị ảnh hưởng trống.
  - Thông báo "Hồ sơ Chờ xử lý về hàng chờ. Hồ sơ Đã duyệt bị ảnh hưởng được báo qua email."
- [ ] **Step 2:** Run `npm test -w frontend -- src/pages/MH10` — Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): add incident handling page`

### Task D6: Phòng và lịch bận (MH11)

**Files:**
- Create: `src/pages/MH11/index.jsx`, `RoomsTab.jsx`, `CatalogTab.jsx`, `SchedulesTab.jsx` (dùng cho Lịch học và Lịch thi), `BlocksTab.jsx`, `CoverageTab.jsx`, `HoldMinutesTab.jsx`, `ImpactConfirmDialog.jsx`
- Test: `src/pages/MH11/MH11.test.jsx`, `src/pages/MH11/SchedulesTab.test.jsx`

**Interfaces:**
- Produces: `<ImpactConfirmDialog impact={{ invalidatedHolds, pending, approved }} onConfirm onCancel />`; mọi thao tác ghi có tác động lịch đều: gọi `POST /api/impact-preview`, hiện hộp xác nhận nếu có tác động, rồi lưu kèm `confirmedImpact`.
- Consumes: hợp đồng B0 (catalog, schedules, impact-preview).

- [ ] **Step 1: Write failing tests**
  - Bảy thẻ: Phòng, Danh mục, Lịch học, Lịch thi, Khoảng chặn, Xác nhận lịch đầy đủ, Thời gian giữ chỗ.
  - Phòng: tìm theo mã/tên; lọc vị trí và tình trạng; thêm/sửa với mã, tên, tòa, tầng, sức chứa, số lượng từng thiết bị; trùng mã báo cạnh ô mã; "Ngừng sử dụng" yêu cầu lý do; không có nút xóa phòng.
  - Danh mục: thiết bị đã dùng chỉ có thao tác "Ngừng cho chọn mới".
  - Lịch: nhập theo giờ cụ thể hoặc theo tiết/ca; giờ sai chỉ rõ ô cần sửa; lặp theo tuần tạo đúng số buổi; "Ngừng áp dụng" giữ dòng.
  - Hộp xác nhận hiện "1 chỗ giữ tạm không còn dùng được", "1 hồ sơ Chờ xử lý cần kiểm tra", "1 hồ sơ Đã duyệt cần cán bộ xử lý"; nếu số liệu đổi trước khi lưu (409 `IMPACT_CHANGED`) hộp xác nhận cập nhật số mới và yêu cầu xác nhận lại.
  - Sau lưu có `impactEventId` hiện mã sự kiện và liên kết "Chuyển cán bộ xử lý" (`/staff/incidents?eventId=`).
  - Thời gian giữ chỗ: ô số phút > 0, mặc định hiện 15; 409 `STALE_VERSION` yêu cầu tải lại.
  - Khoảng chặn: chỉ chọn loại bảo trì/khác; lý do bắt buộc.
- [ ] **Step 2:** Run `npm test -w frontend -- src/pages/MH11` — Expected: FAIL.
- [ ] **Step 3: Implement**; tách mỗi thẻ thành một file để người sửa không đụng nhau.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): add room and schedule management page`

### Task D7: Quản lý tài khoản (MH12), theo dõi email (MH14)

**Files:**
- Create: `src/pages/MH12/index.jsx`, `AccountForm.jsx`, `src/pages/MH14/index.jsx`
- Test: `src/pages/MH12/MH12.test.jsx`, `src/pages/MH14/MH14.test.jsx`

**Interfaces:**
- Consumes: `GET,POST /api/accounts`, `PATCH /api/accounts/:id`, `POST .../lock|unlock|reset-password`, `GET /api/emails`, `GET /api/emails/:id`.

- [ ] **Step 1: Write failing tests**
  - MH12: tìm theo tên/email; mỗi hàng ghi tên, email, vai trò, trạng thái "Hoạt động"/"Bị khóa"; tạo tài khoản nội bộ: chọn vai trò cán bộ thì bắt buộc chọn ít nhất một phạm vi; trùng email báo cạnh ô email; đổi quyền chỉ cho cán bộ chọn phạm vi; hộp xác nhận khóa/đặt lại mật khẩu ghi tên tài khoản và "mọi phiên đăng nhập sẽ bị thu hồi"; 409 `STALE_VERSION` tải lại chi tiết.
  - MH14: mặc định lọc "Chưa gửi" và "Không xác định", có tùy chọn xem "Đang chờ gửi"; mỗi dòng có mã hồ sơ, loại thông báo, người nhận, tạo lúc, số lần thử, lỗi gần nhất; mở một email hiện từng lần thử (lần, thời điểm, kết quả, mã yêu cầu dịch vụ); "Xem hồ sơ" mở MH07 với `?mode=readonly`; trang không có nút gửi lại.
- [ ] **Step 2:** Run `npm test -w frontend -- src/pages/MH12 src/pages/MH14` — Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): add account management and email monitoring pages`

### Task D8: Luồng giao diện với Playwright (đợt 4)

**Điều kiện bắt đầu:** backend chạy được và trỏ tới `DATABASE_URL_E2E` (tên kết thúc bằng `_test`) đã nạp bằng `npm run e2e:seed` (A8), Mailpit chạy.

**Files:**
- Create: `frontend/playwright.config.js`, `frontend/e2e/helpers.js`, `frontend/e2e/submit-and-approve.spec.js`, `reject.spec.js`, `cancel.spec.js`

**Interfaces:**
- Consumes: tài khoản và phòng của `scripts/e2e-seed.js` (NDK-1, CB-1, phòng D101, ngày cách hôm nay 7–14 ngày).

- [ ] **Step 1: Write failing specs**
  - `TC-12 + TC-17` (`submit-and-approve`): NDK-1 tìm D101 08:00–10:00, giữ phòng, gửi hồ sơ → thấy mã dạng `HS-YYYY-MM-NNNNN` và "Đã tiếp nhận hồ sơ"; CB-1 mở hàng chờ, duyệt → NDK-1 thấy "Đã duyệt"; Mailpit (`GET http://localhost:8025/api/v1/messages`) có thư xác nhận tiếp nhận và thư duyệt.
  - `TC-21` (`reject`): CB-1 từ chối có lý do → NDK-1 thấy "Bị từ chối" và lý do.
  - `TC-15` (`cancel`): NDK-1 hủy hồ sơ `PENDING` → "Đã hủy"; phòng tìm lại được trống.
- [ ] **Step 2:** Run `npm run test:e2e` — Expected: FAIL (chưa có spec chạy được).
- [ ] **Step 3: Implement** `helpers.js` (`login(page, account)`, `nextBookableDate(daysAhead = 7)`); không dùng chờ cố định, chờ theo phần tử/văn bản.
- [ ] **Step 4:** Run lại — Expected: PASS với backend thật.
- [ ] **Step 5: Commit** `test(e2e): add submit, approve, reject and cancel flows`
