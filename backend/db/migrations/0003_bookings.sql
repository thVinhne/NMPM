CREATE TABLE booking_request (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code varchar(100) NOT NULL UNIQUE,
  operation_id uuid NOT NULL UNIQUE,
  request_fingerprint text NOT NULL,
  -- Vai trò APPLICANT do Service kiểm tra.
  applicant_id bigint NOT NULL REFERENCES account (id),
  initial_room_id bigint NOT NULL REFERENCES room (id),
  current_room_id bigint NOT NULL REFERENCES room (id),
  unit_name varchar(100) NOT NULL,
  activity_name varchar(100) NOT NULL CHECK (length(btrim(activity_name)) > 0),
  purpose varchar(500) NOT NULL CHECK (length(btrim(purpose)) > 0),
  attendee_count int NOT NULL CHECK (attendee_count > 0),
  day_part_code varchar(20) NOT NULL REFERENCES day_part (code),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status varchar(20) NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
  reject_reason_type varchar(20)
    CHECK (reject_reason_type IN ('INVALID_INFO', 'UNSUITABLE_ROOM', 'OTHER')),
  reject_reason varchar(500),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  version int NOT NULL DEFAULT 1 CHECK (version > 0),
  -- Phút 00/30, giây 0, ít nhất 1 giờ, cùng ngày địa phương.
  CHECK (extract(second FROM starts_at) = 0 AND extract(second FROM ends_at) = 0),
  CHECK (extract(minute FROM starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh') IN (0, 30)
     AND extract(minute FROM ends_at AT TIME ZONE 'Asia/Ho_Chi_Minh') IN (0, 30)),
  CHECK (ends_at >= starts_at + interval '1 hour'),
  CHECK ((starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = (ends_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date),
  CHECK (status <> 'REJECTED'
    OR (reject_reason_type IS NOT NULL AND length(btrim(coalesce(reject_reason, ''))) > 0))
);
CREATE INDEX booking_request_applicant_submitted_idx ON booking_request (applicant_id, submitted_at DESC);
CREATE INDEX booking_request_status_room_start_idx ON booking_request (status, current_room_id, starts_at);

CREATE TABLE room_booking (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id bigint NOT NULL REFERENCES room (id),
  -- Vai trò APPLICANT do Service kiểm tra.
  applicant_id bigint NOT NULL REFERENCES account (id),
  request_id bigint REFERENCES booking_request (id),
  day_part_code varchar(20) NOT NULL REFERENCES day_part (code),
  attendee_count int NOT NULL CHECK (attendee_count > 0),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status varchar(20) NOT NULL CHECK (status IN
    ('TEMP_HOLD', 'REQUEST_HOLD', 'APPROVED', 'RELEASED', 'EXPIRED', 'INVALIDATED')),
  -- Giữ giá trị cũ trên dòng hết hiệu lực để tra cứu.
  hold_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  CHECK (extract(second FROM starts_at) = 0 AND extract(second FROM ends_at) = 0),
  CHECK (extract(minute FROM starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh') IN (0, 30)
     AND extract(minute FROM ends_at AT TIME ZONE 'Asia/Ho_Chi_Minh') IN (0, 30)),
  CHECK (ends_at >= starts_at + interval '1 hour'),
  CHECK ((starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = (ends_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date),
  CHECK (
    (status = 'TEMP_HOLD' AND request_id IS NULL AND hold_expires_at IS NOT NULL)
    OR (status IN ('REQUEST_HOLD', 'APPROVED') AND request_id IS NOT NULL)
    OR status IN ('RELEASED', 'EXPIRED', 'INVALIDATED')
  ),
  -- Chạm biên cũng là trùng (khoảng đóng).
  EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at, '[]') WITH &&)
    WHERE (status IN ('TEMP_HOLD', 'REQUEST_HOLD', 'APPROVED'))
);
CREATE UNIQUE INDEX room_booking_request_active_key
  ON room_booking (request_id) WHERE status IN ('REQUEST_HOLD', 'APPROVED');
CREATE INDEX room_booking_hold_expires_idx ON room_booking (hold_expires_at) WHERE status = 'TEMP_HOLD';

CREATE TABLE hold_equipment (
  booking_id bigint NOT NULL REFERENCES room_booking (id),
  equipment_id bigint NOT NULL REFERENCES equipment (id),
  quantity int NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (booking_id, equipment_id)
);

CREATE TABLE request_equipment (
  request_id bigint NOT NULL REFERENCES booking_request (id),
  equipment_id bigint NOT NULL REFERENCES equipment (id),
  quantity int NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (request_id, equipment_id)
);

CREATE TABLE request_counter (
  month date PRIMARY KEY CHECK (extract(day FROM month) = 1),
  last_number bigint NOT NULL CHECK (last_number > 0)
);

-- Giờ mượn phải nằm trọn trong buổi đã khai (day_part).
CREATE FUNCTION booking_within_day_part() RETURNS trigger AS $$
DECLARE
  part day_part%ROWTYPE;
BEGIN
  SELECT * INTO part FROM day_part WHERE code = NEW.day_part_code;
  IF NOT FOUND
     OR (NEW.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::time < part.start_time
     OR (NEW.ends_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::time > part.end_time THEN
    RAISE EXCEPTION '% starts_at/ends_at must lie within day_part %', TG_TABLE_NAME, NEW.day_part_code
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER room_booking_within_day_part
  BEFORE INSERT OR UPDATE OF day_part_code, starts_at, ends_at ON room_booking
  FOR EACH ROW EXECUTE FUNCTION booking_within_day_part();
CREATE TRIGGER booking_request_within_day_part
  BEFORE INSERT OR UPDATE OF day_part_code, starts_at, ends_at ON booking_request
  FOR EACH ROW EXECUTE FUNCTION booking_within_day_part();

-- initial_room_id bất biến.
CREATE FUNCTION booking_request_initial_room_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW.initial_room_id <> OLD.initial_room_id THEN
    RAISE EXCEPTION 'booking_request.initial_room_id is immutable'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER booking_request_initial_room_immutable
  BEFORE UPDATE OF initial_room_id ON booking_request
  FOR EACH ROW EXECUTE FUNCTION booking_request_initial_room_immutable();

-- Lượt đang giữ cho hồ sơ phải khớp hồ sơ (phi chuẩn hóa có chủ đích vì EXCLUDE chỉ dùng cột của bảng).
-- Kiểm tra lúc commit để đổi phòng (hai bảng) trong một giao dịch không bị chặn giữa chừng.
CREATE FUNCTION room_booking_matches_request() RETURNS trigger AS $$
DECLARE
  rid bigint;
BEGIN
  IF TG_TABLE_NAME = 'room_booking' THEN
    rid := NEW.request_id;
  ELSE
    rid := NEW.id;
  END IF;
  IF rid IS NOT NULL AND EXISTS (
    SELECT 1
    FROM room_booking b
    JOIN booking_request r ON r.id = b.request_id
    WHERE r.id = rid
      AND b.status IN ('REQUEST_HOLD', 'APPROVED')
      AND (b.room_id <> r.current_room_id
        OR b.applicant_id <> r.applicant_id
        OR b.starts_at <> r.starts_at
        OR b.ends_at <> r.ends_at
        OR b.day_part_code <> r.day_part_code
        OR b.attendee_count <> r.attendee_count)
  ) THEN
    RAISE EXCEPTION 'room_booking does not match booking_request %', rid
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER room_booking_matches_request
  AFTER INSERT OR UPDATE ON room_booking
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION room_booking_matches_request();
CREATE CONSTRAINT TRIGGER booking_request_matches_booking
  AFTER INSERT OR UPDATE ON booking_request
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION room_booking_matches_request();
