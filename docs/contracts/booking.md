# Tìm phòng và giữ chỗ

Các API yêu cầu phiên đăng nhập. ID, số người, số lượng và phiên bản là số nguyên. Thời điểm dùng ISO 8601 có múi giờ, phản hồi dùng UTC. Quy tắc ngày và buổi tính theo `Asia/Ho_Chi_Minh`.

Lỗi có dạng `{ error: { code, message, details?, correlationId } }`. Dữ liệu sai cấu trúc có `details.fields: [{ path, message }]`. Quy tắc thời gian trả `details: { field, code }` với `field` là `date`, `startsAt` hoặc `endsAt`, và `code` là `NOT_ON_STEP`, `OUT_OF_DAY_PART`, `END_BEFORE_START`, `DURATION_TOO_SHORT` hoặc `DATE_OUT_OF_RANGE`.

`dayPartCode` là `MORNING` (07:30–11:50) hoặc `AFTERNOON` (12:40–17:00). Hai mốc phải cùng ngày, nằm trong buổi, vào phút 00 hoặc 30 và có giây bằng 0. Khoảng đặt tối thiểu một giờ. Ngày sử dụng cách ngày đặt từ 7 đến 14 ngày, kể cả hai đầu.

Lỗi `409 CONFLICT` luôn có `details.reason`. Các mã của luồng đặt phòng gồm `HOLD_EXPIRED`, `OPERATION_REUSED`, `ROOM_UNSUITABLE`, `START_TIME_PASSED`, `ROOM_BUSY` và `REQUEST_NOT_CANCELLABLE`. `409 STALE_VERSION` yêu cầu tải lại dữ liệu trước khi thử lưu lại.

- `EquipmentNeed` = `{ equipmentId, quantity }`.
- `Room` = `{ id, code, name, buildingId, floor, capacity, availability, equipment: [{ equipmentId, name, quantity }] }`.
- `Hold` = `{ id, roomId, startsAt, endsAt, holdExpiresAt, status: 'TEMP_HOLD', version }`.

## POST /api/room-search (APPLICANT)

- Request `{ dayPartCode, startsAt, endsAt, attendeeCount, equipment: EquipmentNeed[], campusId?, buildingId?, floor? }`. Dùng `equipment: []` khi không cần thiết bị.
- Response `200 { rooms: Room[], emptyReason? }`. Sắp xếp theo sức chứa tăng dần, rồi theo mã phòng. `availability` là `FREE` hoặc `UNDETERMINED`. Phòng `UNDETERMINED` vẫn hiển thị nhưng nút chọn phải bị khóa. Chỉ có `emptyReason` khi danh sách rỗng. Giá trị lần lượt là `NONE_ACTIVE` (không có phòng đang hoạt động theo vị trí), `NO_CAPACITY`, `NO_EQUIPMENT` hoặc `ALL_BUSY`.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `422 UNDETERMINED` khi không đọc được dữ liệu tìm phòng. Với `422`, giữ nguyên tiêu chí tìm kiếm, hiển thị “Chưa xác định” và cho phép thử lại.

## POST /api/holds (APPLICANT)

- Request `{ roomId, dayPartCode, startsAt, endsAt, attendeeCount, equipment: EquipmentNeed[] }`.
- Response `201 Hold`. Dùng `holdExpiresAt` để hiển thị thời gian còn lại. Hạn được tính từ thời gian giữ chỗ cấu hình trên server. Mỗi người chỉ giữ một phòng cùng lúc: giữ chỗ mới thành công thì chỗ giữ tạm cũ được nhả; thất bại thì chỗ cũ giữ nguyên.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT` (`ROOM_UNSUITABLE`, `ROOM_BUSY`), `422 UNDETERMINED`.

## PATCH /api/holds/:id (APPLICANT)

- Request `{ version, roomId?, dayPartCode?, startsAt?, endsAt?, attendeeCount?, equipment?: EquipmentNeed[] }`. Gửi phiên bản hiện tại và các trường cần cập nhật. Khi cập nhật `equipment`, gửi toàn bộ danh sách mới.
- Response `200 Hold`. Giữ nguyên hạn `holdExpiresAt`. Quy tắc 7–14 ngày vẫn dùng ngày tạo chỗ giữ ban đầu.
- Errors `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN` (chỗ giữ của người khác), `404 NOT_FOUND`, `409 STALE_VERSION`, `409 CONFLICT` (`HOLD_EXPIRED`, `ROOM_UNSUITABLE`, `ROOM_BUSY`), `422 UNDETERMINED`.

## DELETE /api/holds/:id (APPLICANT)

- Request không có body.
- Response `204`, không có body. Giải phóng chỗ giữ của mình, trả `204` cả khi gửi lại yêu cầu đã thành công.
- Errors `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT` (`HOLD_SUBMITTED` khi chỗ giữ đã gửi thành hồ sơ).
