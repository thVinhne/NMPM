# Phần A — CSDL, hạ tầng và công cụ test

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Làm phần nền của cả nhóm (commit đầu, monorepo, kết nối CSDL, migration đầu, khung ứng dụng, cổng nền), rồi toàn bộ migration 24 bảng, tác vụ thu hồi chỗ giữ (A12), dữ liệu khởi tạo (89 phòng) và bộ công cụ test dùng chung cho B, C, D.

**Architecture:** SQL thuần qua `pg`; migration là file `.sql` đánh số chạy bằng script riêng; ràng buộc chống trùng lịch ở mức CSDL bằng `EXCLUDE`; nhật ký chỉ thêm mới bằng trigger.

**Tech Stack:** Node.js ESM, `pg`, `dotenv`, Vitest, PostgreSQL + `btree_gist`, bcrypt (cho seed).

**Spec:** `docs/specs/room-booking-design.md` (mục 6 là nguồn chính của phần này). Ràng buộc chung và hợp đồng: `00-overview.md`.

**Global Constraints:** áp dụng từ file tổng quan.

Thứ tự nền (đợt 0, A làm tuần tự, B, C, D chưa bắt đầu code): A0 → A1 → A2 → A3 → A10 → A11 (cổng nền). Sau cổng nền mới làm A4 trở đi.

Nhịp làm: A4→A6 hợp nhất theo từng nhóm để B và C dùng ngay; mỗi task có test chạy trên PostgreSQL thật (`DATABASE_URL_TEST`). A12 (thu hồi chỗ giữ hết hạn, chuyển từ C8) làm ở đợt 3, sau khi B9 giao `runWorker`.

---

### Task A0: Commit đầu — tài liệu và cấu hình repo

**Files:**
- Create: `.gitignore`, `.gitattributes`, `.editorconfig`
- Commit cùng: `docs/specs/room-booking-design.md`, `docs/plans/*.md`, `docs/data/rooms-linh-trung.md`

- [ ] **Step 1:** Tạo `.gitignore` (`node_modules`, `.env`, `.env.*` trừ `.env.example`, `coverage`, `dist`, `playwright-report`, `test-results`); `.gitattributes` với `* text=auto eol=lf`; `.editorconfig` (UTF-8, LF, thụt lề 2 khoảng trắng).
- [ ] **Step 2: Verify:** `git status` không liệt kê `.env`, `node_modules`, file PA nào (các file PA01–PA04 nằm ngoài repo, mỗi thành viên tự giữ); `docs/data` chỉ thêm `rooms-linh-trung.md`, không thêm bản trùng `rooms-cs2.md` nếu còn.
- [ ] **Step 3: Commit** trực tiếp trên `main` (repo chưa có nhánh nào) rồi `git push -u origin main`: `docs: add spec, plans and room data`

### Task A1: Monorepo, cấu hình và kết nối CSDL

**Files:**
- Create: `package.json` (gốc), `package-lock.json`, `backend/package.json`, `backend/vitest.config.js`, `frontend/package.json` (bản tối thiểu có script `dev` và `test` in thông báo rồi thoát 0, để workspace và `npm install` ở gốc chạy được; D thay thế ở D0a), `.env.example`, `README.md` (khung)
- Create: các file `.gitkeep` cho `backend/src/modules`, `backend/src/worker/tasks`, `backend/tests/unit`, `backend/tests/integration`, `backend/tests/stubs`, `docs/contracts`
- Create: `backend/src/config/env.js`, `backend/src/config/db.js`
- Test: `backend/tests/unit/config.test.js`, `backend/tests/unit/db.test.js`

**Interfaces:**
- Produces: `config` (xem tổng quan mục 3); `query`, `withTransaction`, `lockRooms`, `pool`, `sortedUniqueIds(ids: number[]): number[]` từ `config/db.js`.

- [ ] **Step 1: Write failing tests**
  - `config.test.js`: `loadConfig({})` ném lỗi nêu tên biến `DATABASE_URL`; `loadConfig({ DATABASE_URL: 'x' }).port === 3000`, `.sessionCookieName === 'sid'`, `.smtp.port === 1025`.
  - `db.test.js`: `sortedUniqueIds([3, 1, 3, 2])` bằng `[1, 2, 3]`; `withTransaction` ghi một dòng vào bảng tạm rồi ném lỗi thì dòng không còn; thành công thì còn.
- [ ] **Step 2:** Run `npm test -w backend -- tests/unit` — Expected: FAIL (module chưa có).
- [ ] **Step 3: Implement**
  - Gốc `package.json`: `"type": "module"`, `engines.node` ghi phiên bản Node cả nhóm dùng chung, workspaces `["backend", "frontend"]`, scripts `dev` (chạy cùng lúc server, worker, frontend), `migrate`, `seed`, `test`, `test:e2e`, `e2e:seed`.
  - `backend/package.json` cài toàn bộ thư viện backend một lần: `express`, `cookie-parser`, `pg`, `zod`, `bcrypt`, `nodemailer`, `dotenv`; dev: `vitest`, `supertest`.
  - `vitest.config.js`: tắt chạy song song giữa các file (`fileParallelism: false`), nạp `DATABASE_URL_TEST` thành `DATABASE_URL` khi `NODE_ENV=test`.
  - `.env.example` có đúng các khóa: `DATABASE_URL`, `DATABASE_URL_TEST`, `DATABASE_URL_E2E`, `PORT`, `SESSION_COOKIE_NAME`, `SESSION_TTL_HOURS`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`; giá trị mặc định ghi ở `loadConfig` (cổng 3000, SMTP 1025).
  - `loadConfig(env: object): config` trong `env.js`; `db.js` dùng một `pg.Pool`; `lockRooms` chạy `SELECT id FROM room WHERE id = ANY($1) ORDER BY id FOR UPDATE`.
- [ ] **Step 4:** Run lại test — Expected: PASS (test `lockRooms` thật chạy ở A4).
- [ ] **Step 5: Commit** `chore(repo): scaffold monorepo, config and db helpers`

### Task A2: Script chạy migration

**Files:**
- Create: `backend/db/migrate.js`, `backend/db/migrations/.gitkeep`
- Test: `backend/tests/db/migrate.test.js`

**Interfaces:**
- Produces: `migrate({ dir: string }): Promise<string[]>` trả tên file vừa áp dụng; CLI `node backend/db/migrate.js` (script gốc `npm run migrate`).

- [ ] **Step 1: Write failing tests** (dùng thư mục tạm có `0001_a.sql`, `0002_b.sql`):
  - `migrate` áp dụng theo thứ tự tên và trả `['0001_a.sql','0002_b.sql']`; chạy lần hai trả `[]`.
  - File lỗi cú pháp ở `0002` làm `0002` không được ghi vào `schema_migrations` và không để lại bảng một nửa; `0001` vẫn giữ.
- [ ] **Step 2:** Run `npm test -w backend -- tests/db/migrate.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** `migrate`: tạo `schema_migrations(name text primary key, applied_at timestamptz default now())`, mỗi file chạy trong một giao dịch cùng việc ghi tên.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): add numbered sql migration runner`

### Task A3: Migration 0001 — tài khoản, phiên, cơ sở, tòa, phạm vi + helper test lõi

**Files:**
- Create: `backend/db/migrations/0001_extensions_accounts.sql`
- Create: `backend/tests/helpers/db.js`, `backend/tests/helpers/clock.js`, `backend/tests/helpers/fixtures.js`
- Test: `backend/tests/db/m1-schema.test.js`

**Interfaces:**
- Produces: bảng `account`, `session`, `campus`, `building`, `management_scope` đúng spec mục 6.
- Produces (helper): `resetDb(): Promise<void>` (TRUNCATE mọi bảng trừ `schema_migrations`, `RESTART IDENTITY CASCADE`; ném lỗi nếu tên cơ sở dữ liệu của `DATABASE_URL` không kết thúc bằng `_test`); `makeClock(iso: string): { now(): Date, set(iso: string): void, advance(ms: number): void }`; `runConcurrently(tasks: Array<() => Promise<T>>): Promise<Array<PromiseSettledResult<T>>>` (khởi chạy cùng lúc); `createAccount(overrides?): Promise<{ id, email, role, status }>` (mật khẩu băm cố định cho test, mật khẩu thô `Abc@12345`).

- [ ] **Step 1: Write failing tests** (`m1-schema.test.js`)
  - `resetDb` ném lỗi khi `DATABASE_URL` trỏ tới cơ sở dữ liệu có tên không kết thúc bằng `_test` và không xóa dòng nào.
  - `account.email` trùng không phân biệt hoa thường bị chặn (`A@x.com` rồi `a@x.com`); `role='X'` vi phạm CHECK; `status` mặc định `ACTIVE`; `version` mặc định 1.
  - `session.expires_at <= created_at` bị chặn; chỉ mục một phần theo `revoked_at IS NULL` tồn tại.
  - `building` trùng `(campus_id, code)` bị chặn.
  - `management_scope`: gán cho tài khoản `APPLICANT` bị trigger từ chối; cùng `(staff_id, campus_id)` với `building_id` null hai lần bị chặn; `building` thuộc cơ sở khác `campus_id` bị chặn.
- [ ] **Step 2:** Run `npm test -w backend -- tests/db/m1-schema.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** migration: `CREATE EXTENSION IF NOT EXISTS btree_gist`; khóa chính `bigint GENERATED ALWAYS AS IDENTITY`; email duy nhất bằng chỉ mục trên `lower(email)`; trigger kiểm tra vai trò `STAFF` cho `management_scope.staff_id`. Viết ba helper và `createAccount`.
- [ ] **Step 4:** Run lại — Expected: PASS. Chạy `npm run migrate` trên CSDL phát triển.
- [ ] **Step 5: Commit** `feat(db): add account, session and scope schema with test helpers`

### Task A10: Khung ứng dụng, lỗi, thời gian, nạp mô-đun (chuyển từ B1)

**Files:**
- Create: `backend/src/app.js`, `server.js`, `container.js`, `middleware/request-context.js`, `middleware/validate.js`, `middleware/error-handler.js`, `common/errors.js`, `common/clock.js`, `common/tz.js`
- Test: `backend/tests/unit/tz.test.js`, `backend/tests/unit/container.test.js`, `backend/tests/integration/app.test.js`

**Interfaces:**
- Produces: `createApp({ db, clock, config }): Promise<express.Application>`; `loadModules(ctx, dir): Promise<{ services: object, routers: Router[] }>`; `AppError`, `ErrorCodes`, `createClock`, các hàm `tz` theo tổng quan mục 3; `validate(schema, source: 'body'|'query'|'params')`.

- [ ] **Step 1: Write failing tests**
  - `tz.test.js`: `localDateString(new Date('2026-12-06T18:00:00Z')) === '2026-12-07'`; `fromLocal('2026-12-14','08:00').toISOString() === '2026-12-14T01:00:00.000Z'`; `dayDiff('2026-12-07','2026-12-14') === 7`; `addLocalDays('2026-12-31',1) === '2027-01-01'`.
  - `container.test.js` (thư mục mô-đun giả): mô-đun `b` có `dependsOn: ['a']` được build sau `a` và `ctx.services.a` tồn tại; vòng phụ thuộc làm `loadModules` ném lỗi nêu tên mô-đun; thư mục mô-đun truyền bằng đường dẫn tuyệt đối kiểu Windows (`C:\...`) vẫn nạp được.
  - `app.test.js`: `AppError('FORBIDDEN',403,'x')` trả 403 `{ error: { code: 'FORBIDDEN', message: 'x', correlationId } }`; đường dẫn không có trả 404 `NOT_FOUND`; Zod lỗi trả 400 `VALIDATION_ERROR` với `details.fields: [{ path: 'password', message }]`; lỗi lạ trả 500 `INTERNAL_ERROR` không lộ stack, đồng thời ghi log có `correlationId`; header `x-correlation-id` gửi lên được trả lại đúng.
- [ ] **Step 2:** Run `npm test -w backend -- tests/unit tests/integration/app.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** theo chữ ký trên; `tz` dùng độ lệch cố định +07:00; `loadModules` quét `modules/*/module.js`, sắp xếp topo theo `dependsOn`; nạp bằng `import(pathToFileURL(file).href)` (đường dẫn tuyệt đối kiểu `C:\...` trên Windows không import trực tiếp được); router gắn ở `/api`; `server.js` tạo `pool` thật, đọc `config`, lắng nghe `config.port`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(platform): add app skeleton, errors, tz and module loader`

Sau khi qua cổng nền (A11), các file của task này bàn giao cho B sở hữu.

### Task A11: Cổng nền

**Files:** không tạo file mới; cập nhật `README.md` nếu có lệnh nào khác với README khung.

- [ ] **Step 1: Verify trên nhánh `feature/foundation`** (từ thư mục sạch hoặc sau `git clean`): `npm ci`; `npm test -w backend`; `npm run migrate` trên CSDL trống; `npm run dev` rồi `GET http://localhost:3000/api/khong-ton-tai`. Expected: cài thành công, test xanh, `migrate` áp dụng `0001`, phản hồi 404 dạng `{ "error": { "code": "NOT_FOUND", ... } }`.
- [ ] **Step 2:** Mở pull request `feature/foundation` vào `main`; một thành viên khác chạy lại bốn lệnh ở Step 1 rồi duyệt và hợp nhất.
- [ ] **Step 3:** Chủ repo bật bảo vệ nhánh `main` trên GitHub (Settings → Branches): bắt buộc pull request và ít nhất 1 người duyệt.
- [ ] **Step 4:** Báo cả nhóm cổng nền đã xong: B, C, D `git pull` rồi `npm ci`; bàn giao file của A10 cho B.

### Task A4: Migration 0002 — phòng, thiết bị, lịch, sự cố, cấu hình

**Files:**
- Create: `backend/db/migrations/0002_rooms_schedules.sql`
- Modify: `backend/tests/helpers/fixtures.js`
- Test: `backend/tests/db/m2-schema.test.js`

**Interfaces:**
- Produces: bảng `room`, `equipment`, `room_equipment`, `day_part`, `schedule_coverage`, `class_exam_schedule`, `incident`, `room_block`, `app_config`.
- Produces (fixture): `createBaseData(): Promise<{ campusId, buildingIds: { D, E, F, G, NDH }, adminId }>` (tạo cơ sở Linh Trung, 5 tòa, hai dòng `day_part`, một quản trị viên, `app_config` 15 phút); `createRoom({ code?, buildingId, capacity?, floor?, status? }): Promise<{ id, code }>`; `createEquipment(name?): Promise<{ id }>`; `setRoomEquipment(roomId, items: Array<{ equipmentId, quantity }>): Promise<void>`; `createCoverage(roomId, dateStr, { classComplete?, examComplete? }): Promise<void>`; `createSchedule({ roomId, kind, startsAt, endsAt }): Promise<{ id }>`; `createBlock({ roomId, blockType, startsAt, endsAt }): Promise<{ id }>`.

- [ ] **Step 1: Write failing tests**
  - `room.capacity = 0` bị CHECK chặn; `status='OUT_OF_SERVICE'` thiếu `out_of_service_reason` bị chặn; `code` trùng bị chặn.
  - `room_equipment.quantity = 0` bị chặn; khóa chính `(room_id, equipment_id)` chặn dòng trùng.
  - `class_exam_schedule`: `ends_at <= starts_at` bị chặn; `starts_at` có giây khác 0 bị chặn.
  - `room_block.incident_id` trỏ sự cố của phòng khác bị trigger từ chối.
  - `app_config`: `key` khác `HOLD_MINUTES` bị chặn; `value_minutes = 0` bị chặn.
  - `lockRooms`: hai giao dịch khóa `[2,1]` và `[1,2]` cùng lúc đều hoàn tất, không deadlock.
- [ ] **Step 2:** Run `npm test -w backend -- tests/db/m2-schema.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** migration theo spec mục 6; thêm các builder vào `fixtures.js`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): add room, schedule, incident and config schema`

### Task A5: Migration 0003 — hồ sơ, lượt đặt, chống trùng lịch

**Files:**
- Create: `backend/db/migrations/0003_bookings.sql`
- Modify: `backend/tests/helpers/fixtures.js`
- Test: `backend/tests/db/m3-schema.test.js`

**Interfaces:**
- Produces: bảng `booking_request`, `room_booking`, `hold_equipment`, `request_equipment`, `request_counter`.
- Produces (fixture): `createHold({ roomId, applicantId, startsAt, endsAt, holdExpiresAt, dayPartCode? }): Promise<{ id }>` (`TEMP_HOLD`); `createRequest({ applicantId, roomId, startsAt, endsAt, status?, code? }): Promise<{ requestId, bookingId }>` (hồ sơ kèm `room_booking` tương ứng: `REQUEST_HOLD` khi `PENDING`, `APPROVED` khi `APPROVED`).

- [ ] **Step 1: Write failing tests**
  - Hai `room_booking` cùng phòng `TEMP_HOLD` 08:00–10:00 và 10:00–12:00 → vi phạm `EXCLUDE` (chạm biên là trùng); 08:00–10:00 và 10:30–12:00 thì được.
  - Hai lượt cùng phòng chồng lấn nhưng một lượt `EXPIRED`/`INVALIDATED`/`RELEASED` → được.
  - Hai transaction đồng thời chèn hai lượt chồng lấn (`runConcurrently`) → đúng một thành công.
  - `UNIQUE (request_id)` với trạng thái `REQUEST_HOLD`/`APPROVED`: hồ sơ có hai lượt còn hiệu lực bị chặn.
  - `TEMP_HOLD` thiếu `hold_expires_at` bị CHECK chặn; `request_id` null với `APPROVED` bị chặn.
  - Lượt `REQUEST_HOLD` có `room_id`, `attendee_count` khác hồ sơ → commit bị từ chối bởi trigger.
  - Đổi phòng: cập nhật `room_booking.room_id` rồi `booking_request.current_room_id` trong cùng giao dịch → commit thành công; chỉ cập nhật một trong hai → commit bị từ chối.
  - `booking_request.operation_id` và `code` trùng bị chặn; `reject_reason` null khi `REJECTED` bị chặn.
  - `request_counter`: hai `INSERT ... ON CONFLICT ... RETURNING last_number` song song cho tháng mới trả hai số khác nhau 1 và 2.
- [ ] **Step 2:** Run `npm test -w backend -- tests/db/m3-schema.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** migration: `EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at, '[]') WITH &&) WHERE (status IN ('TEMP_HOLD','REQUEST_HOLD','APPROVED'))`, các `CHECK`, index theo spec mục 6; trigger khớp hồ sơ là constraint trigger `DEFERRABLE INITIALLY DEFERRED` (kiểm tra lúc commit để đổi phòng trong một giao dịch không bị chặn); đổi phòng cập nhật chính dòng `room_booking`, không tạo dòng mới; thêm builder.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): add booking schema with exclusion constraint`

### Task A6: Migration 0004 — nhật ký, ảnh hưởng, email

**Files:**
- Create: `backend/db/migrations/0004_audit_impact_email.sql`
- Modify: `backend/tests/helpers/fixtures.js`
- Test: `backend/tests/db/m4-schema.test.js`

**Interfaces:**
- Produces: bảng `audit_log`, `impact_event`, `request_impact`, `email_outbox`, `email_attempt`.
- Produces (fixture): `createAuditLog({ actorId?, requestId?, action? }): Promise<number>`.

- [ ] **Step 1: Write failing tests**
  - `UPDATE` và `DELETE` trên `audit_log` bị trigger từ chối (thông báo chứa `append-only`).
  - `email_outbox`: `(audit_log_id, kind, recipient)` trùng bị chặn; `attempt_count = 5` bị chặn.
  - `email_attempt`: `(email_id, attempt_no)` trùng bị chặn; hai lần `SENDING` cho cùng email bị chặn; `attempt_no = 5` bị chặn.
  - `request_impact`: `RESOLVED` thiếu `resolved_at` bị chặn; khóa chính `(event_id, request_id)` chặn dòng trùng.
  - `impact_event.incident_id` của phòng khác bị trigger từ chối.
- [ ] **Step 2:** Run `npm test -w backend -- tests/db/m4-schema.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** migration; nhật ký chỉ thêm mới được bảo đảm bằng trigger chặn `UPDATE` và `DELETE`. Không đặt `REVOKE` trong migration (file `.sql` không đọc được biến môi trường); `REVOKE UPDATE, DELETE ON audit_log FROM <vai trò ứng dụng>` là bước tăng cường khi triển khai, ghi ở README (A9).
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): add audit, impact and email outbox schema`

### Task A7: Dữ liệu khởi tạo (seed)

**Files:**
- Create: `backend/db/seed/seed.js`, `backend/db/seed/rooms.js`
- Test: `backend/tests/db/seed.test.js`

**Interfaces:**
- Produces: `parseRoomsFile(markdown: string): Array<{ code: string, capacity: number }>`; `deriveBuildingAndFloor(code: string): { buildingCode: 'D'|'E'|'F'|'G'|'NĐH', floor: number }`; `runSeed({ config, roomsFile: string }): Promise<{ rooms: number }>` (CLI `npm run seed`, chạy lặp lại không tạo trùng).

- [ ] **Step 1: Write failing tests**
  - `deriveBuildingAndFloor`: `D105 → {D,1}`, `PMT_D201 → {D,2}`, `E312 → {E,3}`, `G501 → {G,5}`, `NĐH5.10 → {NĐH,5}`, `NĐH4.1 → {NĐH,4}`.
  - `parseRoomsFile` đọc `docs/data/rooms-linh-trung.md` ra đúng 89 phòng; `E104` có sức chứa 180; `NĐH8.8` có 120.
  - Sau `runSeed`: 89 `room`; 5 `building`; 1 `campus` tên chứa "Linh Trung"; `day_part` đúng hai dòng 07:30–11:50, 12:40–17:00; `app_config` `HOLD_MINUTES = 15`; một `account` `ADMIN` có email từ `config.adminEmail`, `password_hash` khác mật khẩu thô.
  - Chạy `runSeed` lần hai: số dòng không đổi.
- [ ] **Step 2:** Run `npm test -w backend -- tests/db/seed.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** theo spec mục 6 "Dữ liệu khởi tạo"; dùng `INSERT ... ON CONFLICT DO NOTHING`; băm mật khẩu bằng bcrypt.
- [ ] **Step 4:** Run lại — Expected: PASS. Chạy `npm run seed` trên CSDL phát triển.
- [ ] **Step 5: Commit** `feat(db): add idempotent seed with 89 rooms`

### Task A8: Fixture PA04 và dữ liệu cho test giao diện

**Files:**
- Create: `backend/tests/helpers/pa04.js`, `scripts/e2e-seed.js`
- Test: `backend/tests/helpers/pa04.test.js`

**Interfaces:**
- Produces: `loadPa04Fixture(): Promise<{ clock, accounts: { NDK1, NDK2, NDK_KHOA, CB1, QTV1 }, rooms: { D101, E101, F101, G101 }, equipment: { projector, mic } }>` với `clock = makeClock('2026-12-07T08:00:00+07:00')`; phòng và thiết bị đúng bảng "Dữ liệu nền" của PA04 (D101 70 chỗ, E101 40, F101 80, G101 80; mỗi phòng máy chiếu ×1, micro ×2); CB1 có phạm vi cả cơ sở Linh Trung; NDK_KHOA có `status='LOCKED'`; `schedule_coverage` đủ cho các ngày 14–21/12/2026. Mật khẩu tài khoản khớp PA04.
- Produces: `scripts/e2e-seed.js` (`npm run e2e:seed`) chạy trên `DATABASE_URL_E2E` (cơ sở dữ liệu riêng, tên kết thúc bằng `_test`; không dùng cơ sở phát triển vì mã phòng là duy nhất và `F101` trong dữ liệu thật có 50 chỗ, khác fixture PA04 80 chỗ): chạy `migrate`, `resetDb`, rồi nạp cùng bộ tài khoản và 4 phòng, `schedule_coverage` đủ cho 14 ngày kể từ ngày chạy.

- [ ] **Step 1: Write failing test** `pa04.test.js`: `loadPa04Fixture` trả NDK_KHOA có `status === 'LOCKED'`; F101 có `capacity 80`; `clock.now()` bằng `2026-12-07`; chạy hai lần liên tiếp sau `resetDb` không lỗi.
- [ ] **Step 2:** Run `npm test -w backend -- tests/helpers/pa04.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** bằng các builder đã có; `e2e-seed.js` tái dùng `loadPa04Fixture` nhưng thay ngày cố định bằng ngày tính từ hôm nay.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `test(helpers): add PA04 fixture and e2e seed`

### Task A9: README và kiểm tra cài từ máy sạch

**Files:**
- Modify: `README.md`

- [ ] **Step 1:** Viết README: yêu cầu (Node, PostgreSQL có `btree_gist`, Mailpit), tạo ba cơ sở dữ liệu (phát triển, test, e2e; hai cơ sở sau có tên kết thúc bằng `_test`), sao chép `.env.example` thành `.env`, `npm install`, `npm run migrate`, `npm run seed`, `npm run dev`, `npm test`, `npm run test:e2e`; cổng: API 3000, Vite 5173, PostgreSQL 5432, Mailpit SMTP 1025 và web 8025; mục "Tăng cường khi triển khai": `REVOKE UPDATE, DELETE ON audit_log FROM <vai trò ứng dụng>`.
- [ ] **Step 2: Verify** trên một CSDL trống, làm đúng từng lệnh trong README. Expected: `migrate` áp dụng 4 migration, `seed` báo 89 phòng, `dev` mở được trang API `GET /api/auth/me` trả 401.
- [ ] **Step 3: Commit** `docs(readme): add setup and run instructions`

### Task A12: Thu hồi chỗ giữ hết hạn (chuyển từ C8, đợt 3)

**Files:**
- Create: `backend/src/worker/tasks/hold-expiry.js`
- Test: `backend/tests/integration/hold-expiry.test.js`

**Interfaces:**
- Consumes: `runWorker` của B9 (nạp mọi `tasks/*.js` tự động).
- Produces: `expireHolds(client, now: Date): Promise<number>`; task `{ name: 'hold-expiry', run(ctx) }`.

- [ ] **Step 1: Write failing tests:** `TEMP_HOLD` có `hold_expires_at < now` → `EXPIRED`, `ended_at = now`, hàm trả số dòng; đúng tại `hold_expires_at = now` thì không (đúng hạn vẫn hợp lệ); `REQUEST_HOLD` và `APPROVED` không đổi; sau khi thu hồi, chèn lượt giữ mới cùng phòng và khung giờ bằng fixture không vi phạm `EXCLUDE`; một lần `tick()` của worker với `intervalMs` mặc định xử lý hết các lượt quá hạn (trễ tối đa 1 phút so với hạn).
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/hold-expiry.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** bằng một câu `UPDATE ... WHERE status = 'TEMP_HOLD' AND hold_expires_at < $1 RETURNING id`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(worker): add hold expiry task`
