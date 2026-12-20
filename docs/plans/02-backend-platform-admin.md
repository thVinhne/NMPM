# Phần B — Backend nền tảng và quản trị

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Xây nhật ký, phiên đăng nhập và các mô-đun M1 (tài khoản), M2 (phòng/lịch/cấu hình), M6 (email + worker) trên khung ứng dụng do A dựng (A10).

**Architecture:** `createApp` tự tìm `modules/*/module.js`, build theo `dependsOn`, gắn router vào `/api`. Service chứa quy tắc, Repository chứa SQL, mỗi thao tác ghi nằm trong một `withTransaction` kèm nhật ký.

**Tech Stack:** Express, `pg`, Zod, bcrypt, nodemailer, cookie-parser, Vitest, supertest.

**Spec:** `docs/specs/room-booking-design.md` (mục 3, 4, 5, 6, 10). Hợp đồng và ràng buộc chung: `00-overview.md`.

**Global Constraints:** áp dụng từ file tổng quan.

Mọi test tích hợp dùng `resetDb()`, `createBaseData()`, `makeClock()` của A. Mã lỗi không nằm trong danh sách spec chỉ có `INTERNAL_ERROR` (500, lỗi không lường trước).

---

### Task B0: Hợp đồng API cho frontend

**Files:**
- Create: `docs/contracts/auth.md`, `accounts.md`, `catalog.md`, `schedules.md`, `emails.md`

- [ ] **Step 1:** Với mỗi endpoint thuộc nhóm Auth, Tài khoản, Danh mục, Phòng, Lịch, Xem trước ảnh hưởng, Email trong spec mục 10, viết một khối theo mẫu ở tổng quan mục 3: vai trò, JSON request, JSON response, lỗi có thể gặp. Dùng đúng tên trường `camelCase` của bảng spec mục 6.
- [ ] **Step 2: Verify:** đối chiếu từng dòng của bảng spec mục 10 thuộc các nhóm trên — mỗi endpoint xuất hiện đúng một lần trong `docs/contracts/`.
- [ ] **Step 3: Commit** `docs(contracts): add auth, account, catalog, schedule and email contracts` — mở PR để D duyệt.

### Task B1: Khung ứng dụng — đã chuyển cho A (Task A10)

A làm B1 trong phần nền và bàn giao cho B sau cổng nền. B bắt đầu từ B2 và dùng `createApp`, `loadModules`, `AppError`, `createClock`, `tz`, `validate` đã có trên `main`; từ lúc bàn giao B sở hữu các file đó.

### Task B2: Nhật ký (audit)

**Files:**
- Create: `backend/src/common/audit.js`
- Test: `backend/tests/integration/audit.test.js`

**Interfaces:**
- Produces: `write(client, entry): Promise<number>` theo tổng quan mục 3.

- [ ] **Step 1: Write failing tests:** ghi một bản ghi rồi đọc lại đủ `actor_id`, `object_type`, `action`, `data_before`, `data_after`, `correlation_id`; `actorId` bỏ trống lưu null; `before: { password: 'x' }` hoặc `after: { nested: { token: 'y' } }` làm `write` ném lỗi (khóa `password`, `token`, `passwordHash`, `tokenHash`, ở mọi độ sâu); giao dịch bị rollback thì bản ghi nhật ký cũng mất.
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/audit.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** `write` bằng một `INSERT ... RETURNING id` dùng `client` được truyền vào.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(audit): add append-only audit writer`

### Task B3: Phiên đăng nhập và middleware xác thực

**Files:**
- Create: `backend/src/modules/accounts/session.service.js`, `session.repository.js`, `backend/src/middleware/auth.js`
- Test: `backend/tests/integration/session.test.js`

**Interfaces:**
- Produces: `createSession(client, accountId, now): Promise<{ token: string, expiresAt: Date }>` (lưu SHA-256 của token); `findActiveSession(client, token, now): Promise<{ account: { id, role, status } } | null>`; `revokeAllSessions(client, accountId, now): Promise<number>`; `requireAuth`, `requireRole(...roles)`.

- [ ] **Step 1: Write failing tests**
  - Token gốc không nằm trong bảng `session`; `findActiveSession` đúng token trả tài khoản; token sai trả `null`.
  - Phiên hết hạn (`now` sau `expiresAt = created + sessionTtlHours`) → `requireAuth` trả 401 `UNAUTHENTICATED`.
  - Phiên bị `revokeAllSessions` → 401.
  - Tài khoản bị khóa khi đang có phiên đăng nhập: đăng nhập, sau đó admin khóa tài khoản → yêu cầu tiếp theo với cùng cookie trả 401.
  - `requireRole('ADMIN')` với `APPLICANT` → 403 `FORBIDDEN`; không cookie → 401.
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/session.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement**; cookie `HttpOnly`, `SameSite=Lax`, `Secure` khi `NODE_ENV=production`; `requireAuth` đặt `req.user = { id, role, status }`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(auth): add server-side sessions and auth middleware`

### Task B4: Đăng ký, đăng nhập, đăng xuất (M1)

**Files:**
- Create: `backend/src/modules/accounts/module.js`, `routes.js`, `auth.controller.js`, `account.service.js`, `account.repository.js`, `schemas.js`
- Test: `backend/tests/integration/auth.test.js`

**Interfaces:**
- Produces: `POST /api/auth/register` (201 `{ id, email, fullName, role: 'APPLICANT' }`), `POST /api/auth/login` (200 `{ id, fullName, role }` + cookie), `POST /api/auth/logout` (204), `GET /api/auth/me` (200 `{ id, email, fullName, phone, defaultUnitName, role }`); `register` nhận `{ fullName, email, phone, unitName, password }` và lưu `unitName` thành `default_unit_name`; mô-đun `accounts` với `services.session`, `services.scope` (B5).
- Consumes: `audit.write`, `createSession`.

- [ ] **Step 1: Write failing tests**
  - `TC-01: đăng ký thành công`: dữ liệu hợp lệ → 201, `role = 'APPLICANT'`, một bản ghi nhật ký `action = 'REGISTER'`, `password_hash` không bằng mật khẩu thô; `GET /api/auth/me` sau khi đăng nhập trả `defaultUnitName` bằng `unitName` đã đăng ký.
  - `TC-02: email đã dùng`: email trùng, kể cả `'  NguoiDK01@Example.COM '` so với `nguoidk01@example.com` (email có chữ hoa hoặc khoảng trắng thừa coi là cùng một email) → 409 `CONFLICT`; vẫn đúng một tài khoản.
  - Hai yêu cầu đăng ký cùng email chạy song song (`runConcurrently`) → đúng một 201, một 409.
  - `TC-03: mật khẩu không đạt`: `abc12345` → 400 `VALIDATION_ERROR`, `details.fields` có `path: 'password'`; không có tài khoản mới.
  - Họ tên 101 ký tự hoặc chỉ khoảng trắng → 400 (chuỗi chỉ gồm khoảng trắng hoặc vượt giới hạn phải báo lỗi, không lưu); thiếu `phone` hoặc `unitName`, hoặc dài quá 100 ký tự → 400.
  - `TC-04: đăng nhập`: đúng thông tin → 200 và cookie `sid` có `HttpOnly`; sai mật khẩu hoặc email không tồn tại → cùng một phản hồi 401 với `message = 'Email hoặc mật khẩu chưa đúng'`, không cookie. Email đăng nhập `'  Nguoidk01@EXAMPLE.com '` vẫn đăng nhập được.
  - `TC-05: tài khoản bị khóa`: đúng mật khẩu → 403 `FORBIDDEN` với `details.reason = 'ACCOUNT_LOCKED'`, không cookie; sau đó `GET /api/auth/me` không cookie → 401.
  - Đăng xuất làm cookie cũ không còn dùng được.
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/auth.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** `registerAccount(client, input)`, `login(client, { email, password }, now)` trong `account.service.js`; chuẩn hóa email `trim().toLowerCase()`; Zod schema mật khẩu theo spec; bcrypt cost 10; `module.js` xuất `name = 'accounts'`, `dependsOn = []`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(accounts): add register, login and logout`

### Task B5: Quản trị tài khoản và phạm vi cán bộ (M1)

**Files:**
- Create: `backend/src/modules/accounts/admin.controller.js`, `scope.service.js`
- Modify: `backend/src/modules/accounts/routes.js`, `module.js` (đăng ký `services.scope`)
- Test: `backend/tests/integration/accounts-admin.test.js`, `backend/tests/integration/scope.test.js`

**Interfaces:**
- Produces: `GET /api/accounts?query=`, `POST /api/accounts`, `GET,PATCH /api/accounts/:id`, `POST /api/accounts/:id/lock|unlock|reset-password`; `scope.staffCanAccessRoom(client, staffId, roomId): Promise<boolean>`; `scope.listStaffRoomIds(client, staffId): Promise<number[]>`.

- [ ] **Step 1: Write failing tests**
  - Chỉ `ADMIN` gọi được (các vai trò khác 403).
  - Tạo `STAFF` kèm `scopes: [{ campusId, buildingId }]` → 201; email trùng → 409; tạo `APPLICANT` bị từ chối 400.
  - `PATCH` với `version` cũ → 409 `STALE_VERSION`; đổi vai trò khỏi `STAFF` xóa các phạm vi.
  - `lock` và `reset-password` thu hồi mọi phiên của tài khoản trong cùng giao dịch (phiên cũ → 401); mật khẩu mới phải đạt quy tắc; hồ sơ đã gửi của tài khoản bị khóa vẫn còn.
  - Nhật ký có bản ghi cho từng thao tác, không chứa mật khẩu.
  - `scope.test.js`: phạm vi tòa E → `staffCanAccessRoom` đúng với phòng tòa E, sai với phòng tòa D; phạm vi cả cơ sở → đúng với mọi phòng; `listStaffRoomIds` trả đúng tập id.
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/accounts-admin.test.js tests/integration/scope.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** theo chữ ký; khóa/mở khóa/đặt lại mật khẩu gọi `revokeAllSessions` trong cùng `withTransaction`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(accounts): add admin account management and staff scope`

### Task B6: Danh mục, phòng và trang bị (M2)

**Files:**
- Create: `backend/src/modules/catalog-rooms/module.js`, `routes.js`, `catalog.controller.js`, `room.service.js`, `room.repository.js`, `schemas.js`
- Test: `backend/tests/integration/rooms.test.js`

**Interfaces:**
- Produces: `GET /api/campuses`, `/buildings`, `/equipment` (đăng nhập) và `POST,PATCH` (ADMIN); `GET /api/rooms?query=&buildingId=&status=`, `GET /api/rooms/:id` (kèm `equipment: [{ equipmentId, name, quantity }]`), `POST /api/rooms`, `PATCH /api/rooms/:id` (nhận `version`, `equipment`).

- [ ] **Step 1: Write failing tests**
  - Ghi dữ liệu bởi `STAFF`/`APPLICANT` → 403; đọc bởi người đã đăng nhập → 200.
  - Mã phòng trùng → 409 `CONFLICT`; `status = 'OUT_OF_SERVICE'` thiếu lý do → 400; sức chứa 0 → 400.
  - `PATCH` sai `version` → 409 `STALE_VERSION`; đổi trang bị tăng `room.version` đúng 1.
  - Không có route `DELETE /api/rooms/:id` (404). Loại thiết bị `active = false` không còn trong `GET /api/equipment?activeOnly=true` nhưng vẫn có trong phòng đã gắn.
  - Mỗi lần ghi có một bản ghi nhật ký; thay đổi dùng `lockRooms`.
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/rooms.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement**; `module.js` xuất `name = 'catalog-rooms'`, `dependsOn = ['accounts']`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(rooms): add catalog and room management`

### Task B7: Lịch học/thi, khoảng chặn, xác nhận lịch đầy đủ, cấu hình giữ chỗ (M2)

**Files:**
- Create: `backend/src/modules/catalog-rooms/slot-conversion.js`, `schedule.controller.js`, `schedule.service.js`, `schedule.repository.js`
- Modify: `routes.js`
- Test: `backend/tests/unit/slot-conversion.test.js`, `backend/tests/integration/schedules.test.js`

**Interfaces:**
- Produces: `convertSlots(input: { date: string, kind: 'THEORY', fromPeriod: number, toPeriod: number } | { date: string, kind: 'PRACTICE', shift: 'MORNING_1'|'MORNING_2'|'AFTERNOON_1'|'AFTERNOON_2' }): { startsAt: Date, endsAt: Date }`; `expandWeekly(date: string, weeks: number): string[]`; `GET,POST,PATCH /api/schedules`, `GET,PUT /api/schedule-coverage`, `GET,POST,PATCH /api/room-blocks`, `GET,PUT /api/config/hold-minutes`.

- [ ] **Step 1: Write failing tests**
  - `slot-conversion`: tiết 6–6 → 12:40–13:30; tiết 1–5 → 07:30–11:50; tiết 3–4 → 09:10–11:00; `AFTERNOON_2` → 14:55–17:00; `MORNING_1` → 07:30–09:35; `fromPeriod > toPeriod` hoặc tiết 11 → ném `VALIDATION_ERROR`; `expandWeekly('2026-12-14', 3)` → `['2026-12-14','2026-12-21','2026-12-28']`.
  - `POST /api/schedules` dạng tiết kèm `repeatWeeks: 2` tạo 2 dòng; dạng giờ cụ thể `endsAt <= startsAt` → 400; ngày khác nhau giữa `startsAt` và `endsAt` → 400.
  - `PATCH` `active: false` rút lịch (dòng còn, `active = false`); sai `version` → 409.
  - `PUT /api/schedule-coverage` ghi đúng cờ cho `(roomId, date)`; thay đổi lịch và xác nhận được ghi trong một giao dịch có `lockRooms`.
  - `POST /api/room-blocks` với `blockType: 'INCIDENT'` → 400 (loại này chỉ do mô-đun sự cố tạo); `MAINTENANCE` và `OTHER` thiếu `reason` → 400.
  - `PUT /api/config/hold-minutes` giá trị 0 → 400; hợp lệ → lưu, tăng `version`, có nhật ký; sai `version` → 409. Chỉ `ADMIN`.
- [ ] **Step 2:** Run `npm test -w backend -- tests/unit/slot-conversion.test.js tests/integration/schedules.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement**; bảng tiết/ca đặt hằng số trong `slot-conversion.js` theo spec mục 5.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(schedules): add schedules, blocks, coverage and hold config`

### Task B8: Hàng đợi email, Adapter, xử lý gửi (M6)

**Files:**
- Create: `backend/src/modules/notifications/module.js`, `outbox.js`, `adapter.js`, `templates.js`, `email.service.js`, `email.repository.js`
- Test: `backend/tests/integration/email.test.js`, `backend/tests/integration/smtp.test.js`

**Interfaces:**
- Produces: `services.notifications.outbox.enqueue(...)` (tổng quan mục 3); `createSmtpAdapter(smtp): { send(message: { to: string, subject: string, text: string, idempotencyKey: string }): Promise<{ providerRequestId: string }> }` ném `EmailSendError` (lỗi xác định) hoặc `EmailUnknownError` (hết thời gian, không rõ kết quả); `renderEmail(kind, content): { subject: string, text: string }` bằng tiếng Việt; `processDueEmails({ db, adapter, clock, workerId }): Promise<{ processed: number }>`.

- [ ] **Step 1: Write failing tests**
  - `enqueue` cùng `(auditLogId, kind, recipient)` lần hai trả `null`, không thêm dòng; `next_attempt_at = created_at` (gửi lần đầu ngay, trong 5 phút).
  - `TC-22: gửi email thất bại và tự thử lại` (Adapter luôn ném `EmailSendError`, `makeClock` tiến dần): lần xử lý tại T+1 phút tạo `email_attempt` số 1 `ERROR`, `attempt_count = 1`, `next_attempt_at = T+1' + 10'`; tiếp theo cách 20 phút, rồi 30 phút; sau lần thứ 4 trạng thái `UNSENT`, đúng 4 dòng `email_attempt`, không lần thứ 5; trạng thái hồ sơ liên quan không đổi.
  - Adapter thành công → `ACCEPTED`, `accepted_at` có giá trị, `provider_request_id` lưu; xử lý lại không gửi lần hai.
  - Adapter ném `EmailUnknownError` → `UNKNOWN`, không tự gửi lại.
  - Hai lần `processDueEmails` chạy đồng thời (`runConcurrently`) → adapter được gọi đúng một lần cho mỗi email.
  - Email có lease hết hạn và lần gửi `SENDING` treo → lần treo được đánh dấu `UNKNOWN`, email chuyển `UNKNOWN`, không gửi mới.
  - Adapter treo quá 10 giây → email chuyển `UNKNOWN` và `processDueEmails` kết thúc (dùng adapter giả trì hoãn và đồng hồ giả); mỗi lần chạy nhận tối đa 20 email.
  - `renderEmail('ROOM_CHANGED', { requestCode, activityName, roomCode, roomName, startsAt, endsAt, oldRoomCode, oldRoomName, newRoomCode, newRoomName, reason })` (khóa theo bảng "Nội dung email" ở tổng quan) có mã phòng cũ, mã phòng mới và lý do trong `text`.
  - `smtp.test.js` (bỏ qua nếu Mailpit không chạy ở cổng 1025): gửi một email thật, `GET http://localhost:8025/api/v1/messages` có thư với đúng `subject`.
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/email.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement**: nhận việc bằng `SELECT ... FOR UPDATE SKIP LOCKED` rồi cấp lease (`lease_until`, `lease_token`) và gửi ngoài giao dịch; khoảng thử lại 10, 20, 30 phút; timeout 10 giây mỗi lần gửi (quá hạn → `EmailUnknownError`); mỗi lần chạy nhận tối đa 20 email; `module.js` xuất `name = 'notifications'`, `dependsOn = []`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(notifications): add email outbox, adapter and retry processing`

### Task B9: Worker và trang theo dõi email (M6)

**Files:**
- Create: `backend/src/worker/worker.js`, `backend/src/worker/tasks/email.js`, `backend/src/modules/notifications/routes.js`
- Test: `backend/tests/integration/worker.test.js`, `backend/tests/integration/emails-api.test.js`

**Interfaces:**
- Produces: `runWorker({ ctx, tasksDir, intervalMs }): { stop(): void, tick(): Promise<void> }`; mỗi `worker/tasks/*.js` xuất `name`, `run(ctx): Promise<void>`; `GET /api/emails?status=` (mặc định `UNSENT,UNKNOWN`), `GET /api/emails/:id`; lệnh `npm run worker` (chạy `worker.js`).

- [ ] **Step 1: Write failing tests**
  - `tick()` chạy mọi task trong `tasksDir` song song (`Promise.allSettled`); một task ném lỗi không chặn các task còn lại và lỗi được ghi log kèm tên task; task email chậm 5 giây không làm task `hold-expiry` chạy trễ; gọi `tick()` khi lượt trước chưa xong thì bỏ qua lượt mới (không chạy chồng); `tasksDir` đường dẫn tuyệt đối kiểu `C:\...` vẫn nạp được.
  - `GET /api/emails` mặc định chỉ trả `UNSENT` và `UNKNOWN`; `?status=PENDING` trả email đang chờ; `APPLICANT`/`STAFF` → 403.
  - `GET /api/emails/:id` trả `attempts` theo `attemptNo` tăng dần, kèm `requestCode`, `recipient`, `lastError`.
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/worker.test.js tests/integration/emails-api.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement**; `worker.js` nạp mọi `tasks/*.js` bằng `pathToFileURL` (kể cả `hold-expiry.js` của A (A12) khi có), mặc định `intervalMs = 30000`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(worker): add worker loop and email monitoring api`

### Task B10: Nối ảnh hưởng vào thay đổi phòng/lịch (M2 ↔ M5)

**Điều kiện bắt đầu:** `services.incidents.impact` của C (task C7) đã hợp nhất.

**Files:**
- Modify: `backend/src/modules/catalog-rooms/room.service.js`, `schedule.service.js`, `routes.js`; `module.js` (`dependsOn: ['accounts', 'incidents']`)
- Test: `backend/tests/integration/impact-wiring.test.js`

**Interfaces:**
- Consumes: `impact.previewImpact`, `impact.recordImpact` (tổng quan mục 3), `audit.write`.
- Produces: `POST /api/impact-preview` body `{ kind: 'ROOM'|'SCHEDULE'|'BLOCK', roomId, startsAt, endsAt: string | null, unsuitableFor?: { capacity?, equipment? } }` → `{ invalidatedHolds, pending, approved }`; các API ghi phòng/lịch/khoảng chặn nhận thêm `confirmedImpact: { invalidatedHolds, pending, approved }` và trả `impactEventId` khi có hồ sơ bị ảnh hưởng.

- [ ] **Step 1: Write failing tests**
  - Thêm lịch thi chồng lên hồ sơ `APPROVED` → có một `impact_event` (`SCHEDULE_CHANGE`), một `request_impact` `MONITORING`, một email `WARNING` trong outbox, phản hồi có `impactEventId`.
  - Lịch chồng lên một `TEMP_HOLD` → lượt đó thành `INVALIDATED`; không chồng lên gì → không có `impact_event`, `impactEventId` vắng.
  - Chuyển phòng sang `OUT_OF_SERVICE` → `ROOM_CHANGE`, ảnh hưởng mọi lượt từ `now` trở đi; giảm `capacity` hoặc `quantity` thiết bị chỉ ảnh hưởng lượt tương lai có `attendee_count` lớn hơn sức chứa mới hoặc số lượng thiết bị yêu cầu lớn hơn số lượng mới; lượt vẫn phù hợp thì không có `request_impact`.
  - `confirmedImpact` khác số tính lại tại thời điểm lưu → 409 `CONFLICT` với `details.reason = 'IMPACT_CHANGED'` kèm số mới, không ghi gì.
  - `POST /api/impact-preview` không ghi dòng nào vào CSDL.
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/impact-wiring.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement**: trong cùng `withTransaction` của thao tác ghi, sau khi ghi nhật ký gọi `recordImpact` với `auditLogId`; `eventType`: phòng/trang bị → `ROOM_CHANGE`, lịch/khoảng chặn → `SCHEDULE_CHANGE`; đổi sức chứa/thiết bị dùng `startsAt = now`, `endsAt = null` và `unsuitableFor`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(rooms): record impact on room and schedule changes`
