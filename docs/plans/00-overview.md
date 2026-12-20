# Hệ thống Mượn Phòng — Kế hoạch tổng quan và phân công 4 thành viên

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Xây dựng hệ thống mượn phòng theo spec, chia thành 4 phần việc độc lập về thư mục và về nhịp làm việc để 4 thành viên ít phải chờ nhau.

**Architecture:** 3 tầng (React SPA → Express → PostgreSQL). Backend theo chuỗi Middleware → Controller → Service → Repository. Các mô-đun backend tự đăng ký vào ứng dụng bằng một file `module.js` riêng, nên mỗi người thêm mô-đun mà không sửa file chung. Frontend làm việc với dữ liệu giả (mock) theo hợp đồng API cho đến khi backend sẵn sàng.

**Tech Stack:** Node.js (ESM), Express, `pg`, Zod, bcrypt, nodemailer, PostgreSQL + `btree_gist`, React, Vite, MUI, Vitest, supertest, Playwright, Mailpit.

**Spec:** `docs/specs/room-booking-design.md`. Danh sách phòng: `docs/data/rooms-linh-trung.md`. Tài liệu kiểm thử: `C:\Users\Lenovo\Documents\26_27\HK1\NMPM\PA04\Nhom6_24120136_24120148_24120157_24120206.md` (TC-01–TC-24).

## Global Constraints

- JavaScript (không TypeScript); backend Node.js + Express; frontend React SPA, Vite, MUI; giao diện và nội dung email bằng tiếng Việt.
- PostgreSQL với extension `btree_gist`; truy cập bằng SQL thuần qua `pg`, câu SQL dùng tham số `$1, $2`, chỉ nằm trong Repository; migration là file `.sql` đánh số.
- Tên bảng, cột, biến, hàm, route, trường JSON bằng tiếng Anh (`snake_case` ở CSDL, `camelCase` ở JSON); tên theo bảng ánh xạ mục 6 của spec.
- Múi giờ `Asia/Ho_Chi_Minh`, lưu `timestamptz`. Buổi `MORNING` 07:30–11:50, `AFTERNOON` 12:40–17:00; giờ mượn phút 00/30, giây 0, tối thiểu 1 giờ, trong một buổi; ngày sử dụng cách ngày đặt 7–14 ngày lịch; khoảng thời gian là khoảng đóng `[start, end]` (chạm biên là trùng).
- Chỗ giữ tạm mặc định 15 phút; hủy hồ sơ `APPROVED` chỉ khi còn ≥ 24 giờ; email gửi lần đầu trong 5 phút, thử lại tối đa 3 lần (tổng 4), cách nhau 10, 20, 30 phút.
- Mã hồ sơ `HS-YYYY-MM-NNNNN`; mật khẩu ≥ 8 ký tự có chữ hoa, chữ số, ký tự đặc biệt; chuỗi thường ≤ 100 ký tự, chuỗi mô tả/lý do ≤ 500 ký tự.
- Mã lỗi API: `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `STALE_VERSION`, `UNDETERMINED`, kèm `correlationId`.
- Commit theo Conventional Commits bằng tiếng Anh (`feat(booking): add hold expiry worker`); một issue một nhánh `feature/<phần>-<tên issue>`; hợp nhất bằng pull request có người khác duyệt; không commit bí mật, `.env` ngoài Git.
- Không thêm chức năng ngoài spec; không sửa file của người khác (xem "Quyền sở hữu thư mục").

---

## 1. Chia việc

| Phần | Vai trò | Phạm vi | File kế hoạch |
|---|---|---|---|
| A | CSDL + hạ tầng + công cụ test | Nền (commit đầu, monorepo, khung ứng dụng Express, cổng nền), kết nối CSDL, toàn bộ migration, seed 89 phòng, test helper và fixture PA04, README, tác vụ thu hồi chỗ giữ hết hạn (A12, chuyển từ C8) | `01-database.md` |
| B | Backend nền tảng và quản trị | Nhật ký, phiên, M1 tài khoản, M2 phòng/lịch/cấu hình, M6 email và worker | `02-backend-platform-admin.md` |
| C | Backend đặt phòng | Quy tắc thời gian đặt, kiểm tra xung đột, M3 giữ chỗ, M4 hồ sơ, M5 sự cố/ảnh hưởng/đổi phòng | `03-backend-booking.md` |
| D | Frontend | 14 màn hình MH01–MH14, định tuyến, xác thực phía giao diện, test giao diện và Playwright | `04-frontend.md` |

Lý do chia: B và C chia theo mô-đun nghiệp vụ (không chia theo tầng), nên mỗi người sở hữu trọn Service, Repository và test của mô-đun mình. A chạm vào mọi người một lần duy nhất ở đầu (migration) và sau đó chỉ nhận yêu cầu thay đổi schema. D chỉ làm việc với hợp đồng API.

## 2. Quyền sở hữu thư mục

Chỉ chủ sở hữu được sửa; người khác cần thay đổi thì mở pull request vào đúng chủ sở hữu hoặc nhờ chủ sở hữu làm.

| Đường dẫn | Chủ |
|---|---|
| `package.json` (gốc), `backend/package.json`, `.env.example`, `README.md`, `scripts/**` | A |
| `backend/db/**`, `backend/src/config/**`, `backend/tests/helpers/**`, `backend/tests/db/**` | A |
| `backend/src/app.js`, `server.js`, `container.js`, `middleware/request-context.js`, `validate.js`, `error-handler.js`, `common/errors.js`, `clock.js`, `tz.js` | A tạo ở A10; sau cổng nền (A11) thuộc B |
| `backend/src/common/audit.js`, `middleware/auth.js` | B |
| `backend/src/modules/accounts/**`, `catalog-rooms/**`, `notifications/**`, `backend/src/worker/worker.js`, `worker/tasks/email.js` | B |
| `backend/src/common/time-rules.js`, `availability.js` | C |
| `backend/src/modules/booking-search/**`, `requests/**`, `incidents/**` | C |
| `backend/src/worker/tasks/hold-expiry.js` | A (A12) |
| `docs/contracts/{auth,accounts,catalog,schedules,emails}.md` | B |
| `docs/contracts/{booking,requests,staff,incidents}.md` | C |
| `frontend/**` | D |
| `backend/tests/unit/**`, `integration/**` | file thuộc task của ai thì thuộc người đó; riêng `integration/pa04.test.js` thuộc A; `backend/tests/stubs/**` thuộc người dùng stub |
| `docs/specs/**`, `docs/plans/**`, `docs/data/**` | không ai sửa khi chưa báo cả nhóm |

Quy tắc đi kèm:
- Thư viện backend do A cài một lần ở task A1 (danh sách đầy đủ ở đó); cần thêm thì nhờ A. Thư viện frontend do D cài.
- Không sửa migration đã hợp nhất. Cần đổi schema thì nhờ A tạo migration mới (số tiếp theo), nêu bảng, cột và lý do.
- Mỗi mô-đun backend tự đăng ký (mục 3), nên không ai sửa `app.js` để thêm mô-đun.
- Người dùng một hàm của người khác chỉ dựa vào chữ ký ở mục 3; chưa có hàm thật thì dùng bản giả trong test của mình (`vi.fn()` hoặc stub tại `tests/stubs/`).

## 3. Hợp đồng chung giữa các phần

Chữ ký dưới đây là cố định; chủ sở hữu giao đúng chữ ký ở đợt ghi trong cột cuối.

| Hợp đồng | Chữ ký | Chủ | Đợt |
|---|---|---|---|
| Cấu hình | `config.{databaseUrl, port, sessionCookieName, sessionTtlHours, smtp:{host,port,from}, adminEmail, adminPassword}` từ `backend/src/config/env.js` | A | 0 |
| Truy cập CSDL | `query(text, params?, client?)`, `withTransaction(fn: (client) => Promise<T>): Promise<T>`, `lockRooms(client, roomIds: number[]): Promise<void>` (khóa theo `id` tăng dần) từ `config/db.js` | A | 0 |
| Lỗi | `class AppError(code, status, message, details?)`, `ErrorCodes` trong `common/errors.js` (400 `VALIDATION_ERROR`, 401 `UNAUTHENTICATED`, 403 `FORBIDDEN`, 404 `NOT_FOUND`, 409 `CONFLICT`, 409 `STALE_VERSION`, 422 `UNDETERMINED`) | A (A10) | 0 |
| Đồng hồ | `createClock(): { now(): Date }` (`common/clock.js`); test dùng `makeClock(iso)` của A | A (A10) | 0 |
| Múi giờ | `localDateString(d: Date): string`, `fromLocal(dateStr, 'HH:mm'): Date`, `addLocalDays(dateStr, n): string`, `dayDiff(a, b): number` (`common/tz.js`, độ lệch cố định +07:00) | A (A10) | 0 |
| Nhật ký | `write(client, { actorId?, requestId?, objectType, objectId, action, reason?, before?, after?, correlationId }): Promise<number>` trả `audit_log.id` (`common/audit.js`) | B | 1 |
| Ngữ cảnh mô-đun | mỗi `modules/<tên>/module.js` xuất `name`, `dependsOn: string[]`, `build(ctx): { router?, services? }`; `ctx = { db, clock, config, audit, middleware: { requireAuth, requireRole(...roles), validate(schema, source) }, services }`, trong đó `services[tênMôĐun]` là `services` của mô-đun đã build theo `dependsOn` | A (A10) | 0 |
| Người dùng hiện tại | `req.user = { id, role, status }` sau `requireAuth` | B | 1 |
| Phạm vi cán bộ | `services.accounts.scope.staffCanAccessRoom(client, staffId, roomId): Promise<boolean>`, `services.accounts.scope.listStaffRoomIds(client, staffId): Promise<number[]>` | B | 1 |
| Hàng đợi email | `services.notifications.outbox.enqueue(client, { auditLogId, requestId, kind, recipient, content }): Promise<number \| null>` (trả `null` khi trùng khóa duy nhất); `kind` ∈ `RECEIVED, APPROVED, REJECTED, CANCELLED, ROOM_CHANGED, WARNING, RESTORED` | B | 2 |
| Quy tắc thời gian đặt | `validateBookingWindow({ dayPartCode, startsAt: Date, endsAt: Date, now: Date }): { ok: true } \| { ok: false, field: 'date'\|'startsAt'\|'endsAt', code: 'DATE_OUT_OF_RANGE'\|'NOT_ON_STEP'\|'OUT_OF_DAY_PART'\|'DURATION_TOO_SHORT'\|'END_BEFORE_START' }` (`common/time-rules.js`) | C | 1 |
| Kiểm tra xung đột | `checkAvailability(client, { roomId, startsAt, endsAt, now, ignoreBookingId? }): Promise<{ result: 'NO_CONFLICT'\|'CONFLICT'\|'UNDETERMINED', conflicts: Array<{ kind: 'CLASS'\|'EXAM'\|'BLOCK'\|'BOOKING', startsAt: Date, endsAt: Date }> }>` (`common/availability.js`) | C | 1 |
| Giải phóng chỗ giữ quá hạn | `expireStaleHolds(client, roomIds: number[], now: Date): Promise<number>` (`common/availability.js`); mọi thao tác ghi `room_booking` vào một phòng gọi hàm này ngay sau `lockRooms` (ràng buộc `EXCLUDE` chỉ nhìn `status`, nên `TEMP_HOLD` đã quá hạn nhưng chưa được worker xử lý vẫn chặn nhầm) | C | 1 |
| Ảnh hưởng | `services.incidents.impact.previewImpact(client, { roomId, startsAt, endsAt: Date \| null, unsuitableFor?: { capacity?: number, equipment?: Array<{ equipmentId: number, quantity: number }> } }): Promise<{ invalidatedHolds: number, pending: number, approved: number }>`; `services.incidents.impact.recordImpact(client, { roomId, incidentId?, eventType, impactStartsAt, impactEndsAt: Date \| null, unsuitableFor?, summary, auditLogId, actorId, now }): Promise<{ eventId: number, invalidatedHolds: number, pendingRequestIds: number[], approvedRequestIds: number[] }>` | C | 3 |

Định dạng phản hồi API: thành công trả chính tài nguyên, danh sách trả `{ items: [...] }`; lỗi trả `{ error: { code, message, details?, correlationId } }`; thời điểm là chuỗi ISO 8601 UTC; JSON `camelCase`; ghi dữ liệu nhận và trả `version` (hoặc `operationId` khi gửi hồ sơ).

`unsuitableFor` dùng khi đổi sức chứa hoặc số lượng thiết bị của phòng: chỉ tính các lượt từ `startsAt` trở đi có `attendee_count` lớn hơn `capacity` mới, hoặc có thiết bị yêu cầu với số lượng lớn hơn số lượng mới; lượt vẫn phù hợp thì không bị ảnh hưởng. Chuyển phòng sang `OUT_OF_SERVICE` dùng `startsAt = now`, `endsAt = null`, không có `unsuitableFor`.

Đổi phòng cập nhật chính dòng `room_booking` của hồ sơ và `booking_request.current_room_id` trong một giao dịch (spec mục 5); phòng cũ chỉ còn trong `audit_log`. Không tạo dòng `room_booking` mới.

**Nội dung email** (`email_outbox.content`, dùng chung B8 và các nơi gọi `enqueue`):

| Loại | Khóa |
|---|---|
| Mọi loại | `requestCode`, `activityName`, `roomCode`, `roomName`, `startsAt`, `endsAt` |
| `REJECTED` | thêm `reasonType`, `reason` |
| `CANCELLED` | thêm `reason?` |
| `ROOM_CHANGED` | thêm `oldRoomCode`, `oldRoomName`, `newRoomCode`, `newRoomName`, `reason` |
| `WARNING` | thêm `affectedFrom`, `affectedTo` (có thể `null`), `summary` |
| `RESTORED` | thêm `restoredFrom`, `restoredTo` |

### Hợp đồng API cho frontend

Mỗi người backend viết file hợp đồng ở bước đầu của mình (task B0, C0) theo mẫu sau và D đọc, góp ý trước khi làm. Sau khi hợp nhất, đổi hợp đồng phải qua pull request có chữ ký của D và người viết.

```markdown
## POST /api/holds  (APPLICANT)
Request:  { roomId, dayPartCode, startsAt, endsAt, attendeeCount, equipment: [{ equipmentId, quantity }] }
Response 201: { id, roomId, startsAt, endsAt, holdExpiresAt, status: 'TEMP_HOLD', version }
Errors: 400 VALIDATION_ERROR(details.field, details.code) | 409 CONFLICT | 422 UNDETERMINED
```

## 4. Thứ tự làm (theo đợt, không có mốc ngày)

**Đợt 0 — nền.** Chỉ A viết code, tuần tự: A0 (commit đầu) → A1 → A2 → A3 → A10 (khung ứng dụng, chuyển từ B1) → A11 (cổng nền). Trong lúc đó B viết B0 và C viết C0 (chỉ là tài liệu hợp đồng, không cần code), D đọc hợp đồng và góp ý; B, C, D chưa dựng code.

**Cổng nền** đạt khi `main` có: `npm ci` thành công, `npm test -w backend` xanh, `npm run migrate` chạy được trên CSDL trống, `npm run dev` bật server và đường dẫn không tồn tại trả 404 JSON `NOT_FOUND`; nhánh `main` đã bật bảo vệ (bắt buộc pull request, 1 người duyệt). Từ đây cả bốn người `git pull`, `npm ci` rồi làm song song.

Từ đợt 1, người chưa có hàm của người khác vẫn làm tiếp bằng stub; không chờ.

| Đợt | A | B | C | D | Điều kiện sang đợt sau |
|---|---|---|---|---|---|
| 1 | A4–A6 migration theo nhóm, A7 seed, A8 helper + fixture | B2 audit, B3 phiên, B4 đăng ký/đăng nhập, B5 quản trị tài khoản | C1 quy tắc thời gian, C2 xung đột/tìm phòng | D0a khung Vite + API client, D0b mock theo hợp đồng (sau khi B0, C0 hợp nhất), D1 MH01–03, MH13 + khung điều hướng | Migration nhóm 1–4 đã hợp nhất; `scope`, `audit` của B có |
| 2 | A9 README kiểm từ máy sạch | B6 phòng/danh mục, B7 lịch/cấu hình, B8 outbox + email | C3 giữ chỗ, C4 gửi hồ sơ, C5 xem/hủy | D2 MH04–05, D3 MH06–07 | `outbox.enqueue` của B có |
| 3 | A12 thu hồi chỗ giữ (sau khi B9 giao `runWorker`) | B9 worker + MH14 API, B10 nối ảnh hưởng | C7 sự cố/ảnh hưởng (làm trước vì B10 chờ), C6 duyệt/từ chối | D4 MH08–09, D5 MH10, D6 MH11, D7 MH12 + MH14 | `impact` của C có |
| 4 | I1 | I1 | I1 | D8 (I2) | Toàn bộ test PA04 đạt |

## 5. Kiểm thử và phân công test case PA04

| Test case | Chủ (viết test tự động) |
|---|---|
| TC-01, TC-02, TC-03, TC-04, TC-05 | B |
| TC-22 (email) | B |
| TC-06, TC-07, TC-08, TC-09, TC-10, TC-11, TC-12, TC-13 | C |
| TC-14, TC-15, TC-16, TC-17, TC-18, TC-19, TC-20, TC-21, TC-23, TC-24 | C |
| TC-12, TC-15, TC-17, TC-21 (luồng giao diện, Playwright) | D |
| Ràng buộc CSDL (khoảng đóng, trigger, nhật ký chỉ thêm mới, lease email) | A |

Mỗi test tự động đặt tên theo mẫu `TC-xx: <tên test case>` trong tên `describe` để đối chiếu với PA04. Dữ liệu nền PA04 (ngày hiện tại 07/12/2026; tài khoản NDK-1, NDK-2, NDK-KHOA, CB-1, QTV-1; phòng D101, E101, F101, G101) do `loadPa04Fixture` của A tạo (task A8).

## 6. Git và duyệt chéo

- Một issue một nhánh: `feature/<phần>-<tên issue>`, ví dụ `feature/db-migration-seed` cho issue "Migration và dữ liệu mẫu". Các task trong issue được commit lần lượt trên nhánh đó (mỗi task ít nhất một commit, ghi mã task trong phạm vi commit, ví dụ `feat(db): add rooms schema (A4)`).
- Một issue một pull request. Pull request ghi `Closes #<số issue>`; khi issue gồm nhiều task, cập nhật ô tick từng task trong issue khi xong.
- Người duyệt: A↔B, B↔C, C↔D, D↔A (người dùng kết quả của task đó duyệt trước; hai người cùng hợp đồng duyệt hợp đồng).
- Hợp nhất vào `main` khi test của task và test của toàn workspace đều qua (`npm test`).
- Không rebase nhánh người khác; xung đột thì người đến sau xử lý.
- Commit đầu (A0) đẩy thẳng lên `main`; mọi thay đổi sau đó qua pull request. Không dùng `CODEOWNERS`; quyền sở hữu thư mục theo bảng mục 2 và được người duyệt kiểm tra.
- Mỗi thành viên giữ file PA01–PA04 trên máy mình; các file này không nằm trong repo.

## Task I1: Tích hợp backend (cả nhóm, đợt 4)

**Files:**
- Test: `backend/tests/integration/pa04.test.js` (A tạo khung, mỗi người chủ test case thêm phần của mình nếu chưa có)

**Interfaces:**
- Consumes: mọi mô-đun backend đã build qua `createApp`.

- [ ] **Step 1:** Chạy toàn bộ test backend trên PostgreSQL thật: `npm test -w backend`. Expected: không test nào lỗi.
- [ ] **Step 2:** Với từng TC-01…TC-24, mở PA04 và đối chiếu Expected Output với test tự động tương ứng; test thiếu thì chủ test case (mục 5) bổ sung.
- [ ] **Step 3:** Chạy `npm run migrate && npm run seed` trên cơ sở dữ liệu trống, rồi `npm run dev`, mở Mailpit (`http://localhost:8025`) và kiểm tra có email sau khi gửi một hồ sơ qua API.
- [ ] **Step 4: Commit** `test(integration): verify PA04 test cases against backend`

## Task I2: Giao diện + Playwright (D, đợt 4)

Xem task D8 trong `04-frontend.md`.
