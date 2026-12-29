# Phần C — Backend đặt phòng

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cài đặt quy tắc đặt phòng, kiểm tra xung đột, giữ chỗ (M3), hồ sơ (M4), sự cố/ảnh hưởng/đổi phòng (M5) (tác vụ thu hồi chỗ giữ do A làm ở A12).

**Architecture:** Mỗi thao tác ghi là một `withTransaction`: khóa phòng bằng `lockRooms` (id tăng dần), kiểm tra lại điều kiện, ghi dữ liệu, ghi `audit.write`, rồi `outbox.enqueue`. `EXCLUDE` của CSDL là lớp chặn cuối; Service trả `CONFLICT` khi bắt được lỗi ràng buộc đó.

**Tech Stack:** Express, `pg`, Zod, Vitest, supertest.

**Spec:** `docs/specs/room-booking-design.md` (mục 5, 6, 7, 10). Hợp đồng và ràng buộc chung: `00-overview.md`.

**Global Constraints:** áp dụng từ file tổng quan.

Test dùng `loadPa04Fixture()` (A8) khi test case PA04 yêu cầu; thời gian dùng `makeClock`. Các mô-đun của C khai báo `dependsOn: ['accounts', 'notifications']`; riêng `requests` thêm `'booking-search'` (dùng `services.search.searchRooms`). Trong lúc B chưa giao `outbox.enqueue` hoặc `scope`, dùng stub ở `backend/tests/stubs/` đúng chữ ký ở tổng quan mục 3.

---

### Task C0: Hợp đồng API cho frontend

**Files:**
- Create: `docs/contracts/booking.md`, `requests.md`, `staff.md`, `incidents.md`

- [ ] **Step 1:** Với mỗi endpoint nhóm Tìm và giữ chỗ, Hồ sơ, Xử lý hồ sơ, Sự cố trong spec mục 10, viết khối theo mẫu ở tổng quan mục 3. Bổ sung ba điều spec chưa ghi rõ: `POST /staff/requests/:id/conflict-check` trả `{ result, conflicts, suggestions: Room[] }` (phòng thay thế xếp theo sức chứa sát nhu cầu); `GET /requests/:id` trả `timeline` (các mốc gửi/duyệt/từ chối/đổi phòng/hủy kèm lý do) và `impacts`; lỗi `CONFLICT` luôn có `details.reason` (`HOLD_EXPIRED`, `OPERATION_REUSED`, `ROOM_UNSUITABLE`, `START_TIME_PASSED`, `ROOM_BUSY`). `GET /incidents` và `GET /impacts` nhận `eventId`; `/room-search` nhận `{ dayPartCode, startsAt, endsAt, attendeeCount, equipment, campusId?, buildingId?, floor? }` và trả `rooms[].availability` (`FREE`/`UNDETERMINED`).
- [ ] **Step 2: Verify:** mỗi endpoint của các nhóm trên xuất hiện đúng một lần trong `docs/contracts/`.
- [ ] **Step 3: Commit** `docs(contracts): add booking, request, staff and incident contracts` — mở PR để D duyệt.

### Task C1: Quy tắc thời gian đặt phòng

**Files:**
- Create: `backend/src/common/time-rules.js`
- Test: `backend/tests/unit/time-rules.test.js`

**Interfaces:**
- Produces: `DAY_PARTS` (`MORNING` 07:30–11:50, `AFTERNOON` 12:40–17:00); `validateBookingWindow(...)` theo tổng quan mục 3. Thứ tự kiểm tra: `NOT_ON_STEP`, `OUT_OF_DAY_PART`, `END_BEFORE_START`, `DURATION_TOO_SHORT`, `DATE_OUT_OF_RANGE`.

- [ ] **Step 1: Write failing tests** (`now = 2026-12-07T08:00+07:00`)
  - `TC-07`: ngày 13/12 → `{ ok: false, field: 'date', code: 'DATE_OUT_OF_RANGE' }`; 14/12 và 21/12 → `ok: true`; 22/12 → lỗi; `now` lúc 23:59 ngày 07/12 vẫn tính 14/12 là cách 7 ngày (chỉ so sánh ngày).
  - `TC-06`: 10:00–10:30 → `DURATION_TOO_SHORT` (`field: 'endsAt'`); 10:00–11:00 → ok.
  - `MORNING` 07:30–08:30 ok; `AFTERNOON` 13:00–14:00 ok; `AFTERNOON` 16:00–17:00 ok; `MORNING` 10:30–11:30 ok.
  - `MORNING` 10:30–11:50 → `NOT_ON_STEP`; `AFTERNOON` 12:40–13:40 → `NOT_ON_STEP`; `AFTERNOON` 12:30–13:30 và `MORNING` 11:00–12:00 → `OUT_OF_DAY_PART`; `startsAt` và `endsAt` khác ngày → `OUT_OF_DAY_PART`.
  - Giây khác 0 → `NOT_ON_STEP`; `endsAt` trước `startsAt` → `END_BEFORE_START`.
  - Chủ nhật (2026-12-20 với `now` 2026-12-13) → ok.
- [ ] **Step 2:** Run `npm test -w backend -- tests/unit/time-rules.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** bằng `tz.localDateString`, `tz.dayDiff` của B; chỉ so ngày địa phương.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(booking): add booking window rules`

### Task C2: Kiểm tra xung đột và tìm phòng (M3)

**Files:**
- Create: `backend/src/common/availability.js`, `backend/src/modules/booking-search/module.js`, `search.repository.js`, `search.service.js`, `search.controller.js`, `routes.js`
- Test: `backend/tests/integration/availability.test.js`, `backend/tests/integration/room-search.test.js`

**Interfaces:**
- Produces: `checkAvailability(client, { roomId, startsAt, endsAt, now, ignoreBookingId? })` (tổng quan mục 3); `searchRooms(client, { startsAt, endsAt, attendeeCount, equipment: Array<{ equipmentId, quantity }>, campusId?, buildingId?, floor?, now, ignoreBookingId? }): Promise<{ rooms: Array<{ id, code, name, buildingId, floor, capacity, availability: 'FREE' | 'UNDETERMINED', equipment: Array<{ equipmentId, name, quantity }> }>, emptyReason?: 'NO_CAPACITY' | 'NO_EQUIPMENT' | 'ALL_BUSY' | 'NONE_ACTIVE' }>` (xuất qua `services.search.searchRooms`); `expireStaleHolds(client, roomIds, now): Promise<number>` trong `common/availability.js`; `POST /api/room-search` (APPLICANT) body `{ dayPartCode, startsAt, endsAt, attendeeCount, equipment, campusId?, buildingId?, floor? }` — route kiểm tra `validateBookingWindow` rồi gọi `searchRooms` (không truyền `dayPartCode` xuống).

- [ ] **Step 1: Write failing tests**
  - `TC-18` (mức hàm): lịch thi 14/12 08:00–10:00 tại D101; `checkAvailability` 10:00–11:30 → `CONFLICT` với `conflicts[0].kind === 'EXAM'` (khoảng đóng); 10:30–11:30 → `NO_CONFLICT`.
  - Chạm biên với `room_booking` `APPROVED` cũng là `CONFLICT`; `TEMP_HOLD` có `hold_expires_at < now` không gây xung đột, bằng đúng `now` thì vẫn gây xung đột; `INVALIDATED`, `RELEASED`, `EXPIRED` không gây xung đột; `ignoreBookingId` bỏ qua đúng lượt đó; `room_block` `active = false` và lịch `active = false` không gây xung đột.
  - `expireStaleHolds(client, [roomId], now)` chuyển đúng các `TEMP_HOLD` quá hạn của phòng đó sang `EXPIRED` (`ended_at = now`), trả số dòng, không đụng phòng khác, `REQUEST_HOLD` hay `TEMP_HOLD` còn hạn.
  - `TC-19`: thiếu dòng `schedule_coverage` hoặc `class_complete = false` hoặc `exam_complete = false` → `UNDETERMINED`, `conflicts: []`.
  - `TC-09` (API, fixture PA04, G101 có lượt `APPROVED` 14/12 09:00–10:30): tìm 14/12 08:00–10:00, 45 người, máy chiếu ×1 + micro ×2, → `rooms` đúng `[D101, F101]` theo thứ tự; E101 (40 chỗ) và G101 (trùng lịch) không có; không có `room_booking` mới.
  - `TC-08`: 500 người → `rooms: []`, `emptyReason: 'NO_CAPACITY'` (số người lớn hơn sức chứa mọi phòng: danh sách rỗng kèm nguyên nhân); thiết bị số lượng vượt mọi phòng → `NO_EQUIPMENT`.
  - Phòng `OUT_OF_SERVICE` không xuất hiện; lọc `buildingId`, `floor` đúng; sức chứa gần nhất đứng trước, bằng nhau thì theo `code`.
  - Phòng thiếu coverage vẫn có trong `rooms` với `availability: 'UNDETERMINED'` (không coi là trống; giao diện khóa nút chọn); phòng đủ dữ liệu và trống có `availability: 'FREE'`; `emptyReason` chỉ có khi `rooms` rỗng.
  - `TC-07` (API): ngày 13/12 và 22/12 → 400 `VALIDATION_ERROR`, `details.field = 'date'`, `details.code = 'DATE_OUT_OF_RANGE'`; 14/12 và 21/12 → 200; `STAFF`/`ADMIN` → 403.
  - `TC-06` (API): 10:00–10:30 → 400 với `details.field = 'endsAt'`, `details.code = 'DURATION_TOO_SHORT'`; 10:00–11:00 → 200.
  - Hiệu năng: với 89 phòng của seed và lịch rải đều, `POST /api/room-search` trả trong dưới 3000 ms.
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/availability.test.js tests/integration/room-search.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** `checkAvailability` bằng một truy vấn gộp bốn nguồn (lịch học/thi, khoảng chặn, lượt đặt hiệu lực) dùng `tstzrange(...,'[]') &&`; `searchRooms` lọc sức chứa, thiết bị (`quantity >=`), trạng thái, rồi xác định `availability` của mọi phòng ứng viên bằng một truy vấn gộp (`NOT EXISTS` trên lượt đặt, lịch, khoảng chặn; `LEFT JOIN schedule_coverage`), không truy vấn từng phòng; `expireStaleHolds` là một `UPDATE ... WHERE room_id = ANY($1) AND status = 'TEMP_HOLD' AND hold_expires_at < $2`; `module.js` `name = 'booking-search'`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(booking): add availability check and room search`

### Task C3: Giữ chỗ tạm (M3)

**Files:**
- Create: `backend/src/modules/booking-search/hold.service.js`, `hold.repository.js`, `hold.controller.js`
- Modify: `routes.js`
- Test: `backend/tests/integration/holds.test.js`

**Interfaces:**
- Produces: `createHold(client, { applicantId, roomId, dayPartCode, startsAt, endsAt, attendeeCount, equipment }, now): Promise<{ id, roomId, startsAt, endsAt, holdExpiresAt, status: 'TEMP_HOLD', version }>`; `updateHold(client, holdId, applicantId, patch, now)`; `releaseHold(client, holdId, applicantId, now): Promise<void>`; `POST /api/holds`, `PATCH /api/holds/:id`, `DELETE /api/holds/:id` (APPLICANT, chỉ lượt của mình).

- [ ] **Step 1: Write failing tests**
  - Tạo hợp lệ: `holdExpiresAt = now + 15 phút` (đọc từ `app_config`), thiết bị lưu vào `hold_equipment`, một bản ghi nhật ký; đổi `app_config` thành 20 phút thì chỗ mới 20 phút, chỗ cũ không đổi.
  - Cửa sổ sai → 400 kèm `details.field/code` từ `validateBookingWindow`; thiếu coverage → 422 `UNDETERMINED`, không tạo lượt; phòng `OUT_OF_SERVICE` hoặc sức chứa < số người → 409 `CONFLICT` `details.reason = 'ROOM_UNSUITABLE'`.
  - `TC-10: hai người cùng giữ một phòng`: NDK-1 và NDK-2 giữ F101 14/12 08:00–10:00 đồng thời (`runConcurrently`) → đúng một 201, một 409 `CONFLICT` `details.reason = 'ROOM_BUSY'`; CSDL có đúng một `room_booking` hiệu lực.
  - Chỗ giữ tạm đã quá hạn của người khác bị chuyển `EXPIRED` trong cùng giao dịch và người mới giữ được.
  - Đổi: sang phòng đang bận → 409, dòng cũ giữ nguyên `room_id` và `hold_expires_at`; đổi giờ chồng lên chính chỗ cũ của mình → thành công; sau đổi `hold_expires_at` và `created_at` không đổi.
  - Thời điểm biên của chỗ giữ: `PATCH` đúng tại `now = holdExpiresAt` → thành công; `now = holdExpiresAt + 1ms` → 409 `details.reason = 'HOLD_EXPIRED'`.
  - Ngày đặt tính từ `created_at` của hold (GD-27): hold tạo 07/12 lúc 23:55 cho ngày 14/12, `PATCH` đổi phòng lúc 08/12 00:05 vẫn hợp lệ (`validateBookingWindow` nhận `created_at` làm `now` cho quy tắc ngày); hạn giữ chỗ vẫn kiểm bằng giờ thật.
  - `DELETE` → `RELEASED`; gọi lần hai trả 204 không lỗi; hold của người khác → 403.
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/holds.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement**: `withTransaction` → `lockRooms` (cả phòng cũ và mới khi đổi) → `expireStaleHolds(client, roomIds, now)` → `checkAvailability` → chèn/cập nhật; bắt lỗi `23P01` (exclusion violation) thành `CONFLICT`. Đổi phòng/giờ là `UPDATE` chính dòng.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(booking): add temporary room holds`

### Task C4: Gửi hồ sơ (M4)

**Files:**
- Create: `backend/src/modules/requests/module.js`, `request.service.js`, `request.repository.js`, `request.controller.js`, `request-code.js`, `routes.js`, `schemas.js`
- Test: `backend/tests/unit/request-code.test.js`, `backend/tests/integration/submit-request.test.js`

**Interfaces:**
- Produces: `formatRequestCode(year: number, month: number, sequence: number): string`; `submitRequest(client, { applicantId, operationId, holdId, unitName, activityName, purpose }, now): Promise<{ id, code, status: 'PENDING', version }>`; `POST /api/requests` (APPLICANT; 201 lần đầu, 200 khi gửi lặp).

- [ ] **Step 1: Write failing tests**
  - `formatRequestCode(2026, 12, 1) === 'HS-2026-12-00001'`; `(2026, 1, 23) === 'HS-2026-01-00023'`; `(2026, 12, 100000) === 'HS-2026-12-100000'`.
  - `TC-12: giữ chỗ và gửi hồ sơ thành công`: hồ sơ `PENDING` mã `HS-2026-12-00001`; `room_booking` chuyển `REQUEST_HOLD` và có `request_id`; `request_equipment` sao chép đúng (máy chiếu ×1); `initial_room_id = current_room_id`; nhật ký `SUBMIT`; đúng một email `RECEIVED` gửi tới email người đăng ký.
  - `TC-11: chỗ giữ hết hạn`: `now > holdExpiresAt` → 409 `details.reason = 'HOLD_EXPIRED'`, không có hồ sơ; hold chuyển `EXPIRED`.
  - `TC-13: gửi lặp`: cùng `operationId` và cùng nội dung → 200 với cùng `code`, vẫn một hồ sơ, một lượt đặt, một email; cùng `operationId` nội dung khác → 409 `details.reason = 'OPERATION_REUSED'`; `operationId` của người khác → 403.
  - Hold của người khác → 403; hold không phải `TEMP_HOLD` (đã `INVALIDATED`) → 409.
  - Ngày sử dụng tính theo ngày tạo chỗ giữ: hold tạo 07/12 cho 14/12, gửi 08/12 → thành công.
  - Chuỗi chỉ khoảng trắng hoặc vượt giới hạn (tên hoạt động, mục đích): `activityName = '   '`, 101 ký tự, `purpose` 501 ký tự → 400 `VALIDATION_ERROR`, không có hồ sơ.
  - `operationId` không phải UUID → 400 `VALIDATION_ERROR` (Zod `uuid`), không phải lỗi 500.
  - Hồ sơ gửi lúc `2026-12-31T18:00:00Z` (01:00 ngày 01/01/2027 giờ địa phương) nhận mã `HS-2027-01-00001`; gửi lúc `2026-12-31T16:59:00Z` nhận mã tháng 12/2026 (tháng tính theo giờ địa phương).
  - Hai hồ sơ khác nhau gửi đồng thời trong cùng tháng → mã `00001` và `00002`, khác nhau.
  - Nguyên tử: `outbox.enqueue` ném lỗi → không có hồ sơ, hold vẫn `TEMP_HOLD`.
- [ ] **Step 2:** Run `npm test -w backend -- tests/unit/request-code.test.js tests/integration/submit-request.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement**: kiểm tra `operation_id` trước, rồi khóa phòng, đọc hold, cấp số bằng `INSERT ... ON CONFLICT (month) DO UPDATE ... RETURNING last_number` với `month` là ngày đầu tháng theo `tz.localDateString`; `request_fingerprint` là SHA-256 của nội dung chuẩn hóa (`holdId`, `unitName`, `activityName`, `purpose` đã `trim`); `module.js` `name = 'requests'`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(requests): add request submission`

### Task C5: Xem lịch sử và hủy hồ sơ (M4)

**Files:**
- Create: `backend/src/modules/requests/cancel.service.js`, `history.service.js`
- Modify: `routes.js`, `request.repository.js`
- Test: `backend/tests/integration/request-history.test.js`, `backend/tests/integration/cancel-request.test.js`

**Interfaces:**
- Produces: `GET /api/requests?code=&status=&from=&to=`, `GET /api/requests/:id` (kèm `timeline`, `impacts`), `POST /api/requests/:id/cancel` body `{ version, reason? }`; `cancelRequest(client, { requestId, applicantId, version, reason? }, now): Promise<{ id, status: 'CANCELLED', version }>`.

- [ ] **Step 1: Write failing tests**
  - Danh sách chỉ hồ sơ của mình, mới nhất trước; lọc theo mã, trạng thái, khoảng ngày; chi tiết có `timeline` theo thứ tự thời gian với lý do từ chối/đổi phòng/hủy.
  - `TC-14: xem hồ sơ người khác`: NDK-2 `GET` hồ sơ của NDK-1 → 403 `FORBIDDEN`, không lộ nội dung.
  - `TC-15: hủy hồ sơ Chờ xử lý`: → `CANCELLED`, `room_booking` `RELEASED`, nhật ký `CANCEL` có lý do, một email `CANCELLED`; hủy lần hai (kể cả gửi `version` cũ, như bấm đúp) → 200 `CANCELLED` và không thêm nhật ký hay email.
  - `TC-16: hủy hồ sơ Đã duyệt còn dưới 24 giờ`: bắt đầu 14/12 08:00, `now` = 13/12 09:00 → 403 `FORBIDDEN` `details.reason = 'CANCEL_WINDOW_CLOSED'`, hồ sơ và lượt đặt không đổi, không email, không nhật ký `CANCEL`; `now` = 13/12 08:00 (đúng 24 giờ là thời điểm biên, được chấp nhận) → hủy thành công.
  - `version` cũ → 409 `STALE_VERSION`; hồ sơ `REJECTED` → 409 `CONFLICT`.
  - Hồ sơ đang có `request_impact` `MONITORING` mà được hủy → các ảnh hưởng chuyển `RESOLVED` với `resolution = 'CANCELLED'`.
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/request-history.test.js tests/integration/cancel-request.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement**: `timeline` dựng từ `audit_log` theo `request_id`; hạn 24 giờ tính bằng `startsAt - now >= 24h` theo `clock` của server. Thứ tự kiểm tra: sở hữu (403) → đã `CANCELLED` (200, không ghi gì) → `version` (409 `STALE_VERSION`) → trạng thái khác `PENDING`/`APPROVED` (409) → hạn 24 giờ (403).
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(requests): add request history and cancellation`

### Task C6: Hàng chờ, kiểm tra xung đột, duyệt và từ chối (M4)

**Files:**
- Create: `backend/src/modules/requests/staff.controller.js`, `approval.service.js`
- Modify: `routes.js`, `request.repository.js`
- Test: `backend/tests/integration/staff-requests.test.js`

**Interfaces:**
- Consumes: `scope.staffCanAccessRoom`, `scope.listStaffRoomIds`, `checkAvailability`, `outbox.enqueue`.
- Produces: `GET /api/staff/requests?query=&unitName=&from=&to=`, `GET /api/staff/requests/:id`, `POST /api/staff/requests/:id/conflict-check` body `{ roomId }`, `POST .../approve` body `{ roomId, version }`, `POST .../reject` body `{ reasonType: 'INVALID_INFO'|'UNSUITABLE_ROOM'|'OTHER', reason, version }` (STAFF); `approveRequest(client, { requestId, staffId, roomId, version }, now)`, `rejectRequest(client, { requestId, staffId, reasonType, reason, version }, now)`.

- [ ] **Step 1: Write failing tests**
  - Hàng chờ chỉ có hồ sơ `PENDING` có phòng hiện tại thuộc phạm vi của cán bộ, gửi sớm nhất đứng đầu; lọc theo `query` (mã hoặc tên hoạt động), đơn vị, khoảng ngày.
  - `TC-17: duyệt thành công`: `PENDING` → `APPROVED`, `room_booking` `APPROVED`, nhật ký `APPROVE` có `actorId`, một email `APPROVED`, `version` tăng 1.
  - `TC-18: trùng lịch thi tại mốc biên`: lịch thi D101 08:00–10:00 thêm sau khi gửi hồ sơ 10:00–11:30; `conflict-check` D101 → `CONFLICT` kèm `conflicts[0].kind = 'EXAM'` và `suggestions` đúng thứ tự `[E101, F101, G101]`, không có D101; `approve` D101 → 409 `ROOM_BUSY`, hồ sơ vẫn `PENDING`; `approve` E101 → thành công: `current_room_id = E101`, `initial_room_id = D101`, lượt đặt chuyển sang E101.
  - `TC-19: thiếu dữ liệu lịch`: `conflict-check` → `result: 'UNDETERMINED'` và `approve` → 422 `UNDETERMINED`, không đổi dữ liệu.
  - `TC-24: ngoài phạm vi`: cán bộ chỉ có phạm vi tòa E duyệt hồ sơ phòng tòa D → 403 `FORBIDDEN`, không đổi; phòng thay thế ngoài phạm vi → 403; xem chi tiết hồ sơ ngoài phạm vi → 403.
  - `approve` khi `startsAt <= now` → 409 `START_TIME_PASSED`; `reject` vẫn được.
  - Phòng được chọn không đủ sức chứa/thiết bị hoặc `OUT_OF_SERVICE` → 409 `ROOM_UNSUITABLE`; `version` cũ → 409 `STALE_VERSION`; hồ sơ đã có quyết định → 409 `CONFLICT`.
  - `TC-20: từ chối thiếu mô tả`: `reason: ''` hoặc chỉ khoảng trắng → 400 `VALIDATION_ERROR`; hồ sơ, lượt đặt không đổi; không nhật ký, không email. `reason` 501 ký tự hoặc `reasonType` lạ → 400.
  - `TC-21: từ chối thành công`: `REJECTED` có `reject_reason_type` và `reject_reason`, `room_booking` `RELEASED`, nhật ký `REJECT` có lý do, một email `REJECTED`.
  - Phòng thay thế đang có `TEMP_HOLD` đã quá hạn của người khác → duyệt sang phòng đó thành công (hold được chuyển `EXPIRED` trong giao dịch, không lỗi `23P01`).
  - Hai cán bộ duyệt cùng hồ sơ song song → đúng một thành công; hai hồ sơ cùng được duyệt sang một phòng thay thế cùng khung giờ song song → đúng một thành công.
  - Hồ sơ có `request_impact` `MONITORING` khi duyệt hoặc từ chối → chuyển `RESOLVED` (`resolved_by = staffId`, `resolution = 'APPROVED'` hoặc `'REJECTED'`).
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/staff-requests.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement**: khóa phòng hiện tại và phòng mới theo thứ tự `id`, rồi `expireStaleHolds` cho cả hai; cập nhật `room_booking.room_id` và `booking_request.current_room_id` trong cùng giao dịch (trigger ở A5 kiểm tra lúc commit); kiểm tra lại quyền, `version`, trạng thái, giờ bắt đầu, phòng, `checkAvailability` (bỏ qua chính `room_booking` của hồ sơ) trong giao dịch duyệt; `suggestions` dùng `searchRooms` với tiêu chí của hồ sơ.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(requests): add staff queue, approval and rejection`

### Task C7: Sự cố, ảnh hưởng, đổi phòng, khôi phục (M5)

**Files:**
- Create: `backend/src/modules/incidents/module.js`, `impact.service.js`, `incident.service.js`, `incident.repository.js`, `controller.js`, `routes.js`
- Test: `backend/tests/integration/impact.test.js`, `backend/tests/integration/incidents.test.js`

**Interfaces:**
- Produces: `services.incidents.impact.previewImpact`, `recordImpact` (tổng quan mục 3); `recordIncident(client, { staffId, roomId, startsAt, endsAt, description, eventId? }, now): Promise<{ incidentId, eventId, impact }>`; `changeRoom(client, { requestId, staffId, newRoomId, reason, version }, now)`; `restoreRoom(client, { staffId, incidentId, restoreFrom: Date, restoreTo: Date }, now)`; `GET /api/incidents?eventId=`, `POST /api/incidents`, `POST /api/incidents/:id/restore`, `GET /api/impacts?eventId=`, `POST /api/impacts/:requestId/change-room` (STAFF).

- [ ] **Step 1: Write failing tests**
  - `previewImpact`: đếm đúng `TEMP_HOLD` chồng lấn, hồ sơ `PENDING` và `APPROVED`; chạm biên tính là chồng lấn; hồ sơ `CANCELLED`/`REJECTED` không tính; không ghi dòng nào; với `unsuitableFor: { capacity: 30 }` chỉ đếm lượt có `attendee_count > 30`, với `unsuitableFor: { equipment: [{ equipmentId, quantity: 1 }] }` chỉ đếm hồ sơ yêu cầu thiết bị đó với số lượng lớn hơn 1; lượt vẫn phù hợp không bị đếm.
  - `recordImpact`: `TEMP_HOLD` → `INVALIDATED`; mỗi hồ sơ `PENDING`/`APPROVED` có một `request_impact` `MONITORING`; email `WARNING` chỉ cho hồ sơ `APPROVED`; gọi lại cùng `auditLogId` không tạo dòng hay email thứ hai.
  - `POST /api/incidents`: tạo `incident` `UNRESOLVED`, `room_block` loại `INCIDENT` phủ `[startsAt, endsAt]`, `impact_event` `INCIDENT`; ghi nhận thành công khi chưa có hồ sơ bị ảnh hưởng; truyền `eventId` của sự kiện do quản trị viên đã tạo thì không tạo sự kiện thứ hai; phòng ngoài phạm vi → 403; `endsAt <= startsAt` hoặc mô tả rỗng → 400.
  - `TC-23: đổi phòng do sự cố`: hồ sơ `APPROVED` ở D101 bị ảnh hưởng, đổi sang E101 cùng khung giờ → hồ sơ vẫn `APPROVED`, `current_room_id = E101`, `initial_room_id = D101`, lượt đặt ở E101, nhật ký `ROOM_CHANGE` có `before`/`after` là phòng cũ/mới và lý do, một email `ROOM_CHANGED` chứa phòng cũ, phòng mới, lý do; `request_impact` → `RESOLVED` (`resolution = 'ROOM_CHANGED'`, `resolved_by = staffId`).
  - Phòng mới có `TEMP_HOLD` đã quá hạn của người khác → đổi phòng thành công (hold được chuyển `EXPIRED` trước).
  - Đổi sang phòng đang bận → 409 `ROOM_BUSY`, dữ liệu cũ giữ nguyên, ảnh hưởng vẫn `MONITORING`; phòng không phù hợp → 409 `ROOM_UNSUITABLE`; phòng mới ngoài phạm vi → 403; `reason` rỗng → 400; `version` cũ → 409 `STALE_VERSION`.
  - `restore`: sự cố `RESOLVED` khi không còn khoảng chặn hiệu lực (còn thì giữ `UNRESOLVED`), khoảng chặn đóng đúng phần được khôi phục; nếu một khoảng chặn hoặc lịch khác vẫn phủ thời gian đó thì phòng không được mở và hồ sơ giữ cờ; khôi phục khi không còn hồ sơ bị ảnh hưởng vẫn thành công; không đưa hồ sơ đã đổi phòng hoặc đã hủy về phòng cũ; hồ sơ được giải quyết nhận email `RESTORED`.
  - `GET /api/incidents?eventId=` và `GET /api/impacts?eventId=` chỉ trả dữ liệu của sự kiện đó.
  - `GET /api/impacts` chỉ trả ảnh hưởng `MONITORING` của phòng trong phạm vi, kèm mã hồ sơ, phòng cũ, khung giờ.
- [ ] **Step 2:** Run `npm test -w backend -- tests/integration/impact.test.js tests/integration/incidents.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement**: `impact.service.js` dùng `tstzrange(...,'[]')` để tìm lượt chồng lấn; `changeRoom` cập nhật dòng `room_booking` của hồ sơ sang phòng mới trong một giao dịch sau khi khóa hai phòng theo `id` và `expireStaleHolds` cho cả hai; cập nhật `booking_request.current_room_id` trong cùng giao dịch (không tạo dòng `room_booking` mới); `module.js` `name = 'incidents'`.
- [ ] **Step 4:** Run lại — Expected: PASS.
- [ ] **Step 5: Commit** `feat(incidents): add impact tracking, incidents and room change`

