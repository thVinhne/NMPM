CREATE TABLE room (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  building_id bigint NOT NULL REFERENCES building (id),
  code varchar(100) NOT NULL UNIQUE,
  name varchar(100) NOT NULL,
  floor int NOT NULL,
  capacity int NOT NULL CHECK (capacity > 0),
  status varchar(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'OUT_OF_SERVICE')),
  out_of_service_reason varchar(100),
  version int NOT NULL DEFAULT 1 CHECK (version > 0),
  -- Ngừng hoạt động bắt buộc có lý do không rỗng.
  CHECK (status <> 'OUT_OF_SERVICE' OR length(btrim(coalesce(out_of_service_reason, ''))) > 0)
);
CREATE INDEX room_building_floor_capacity_idx ON room (building_id, floor, capacity);

CREATE TABLE equipment (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name varchar(100) NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE room_equipment (
  room_id bigint NOT NULL REFERENCES room (id),
  equipment_id bigint NOT NULL REFERENCES equipment (id),
  quantity int NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (room_id, equipment_id)
);
CREATE INDEX room_equipment_equipment_quantity_idx ON room_equipment (equipment_id, quantity);

CREATE TABLE day_part (
  code varchar(20) PRIMARY KEY CHECK (code IN ('MORNING', 'AFTERNOON')),
  start_time time(0) NOT NULL,
  end_time time(0) NOT NULL,
  CHECK (end_time > start_time)
);

CREATE TABLE schedule_coverage (
  room_id bigint NOT NULL REFERENCES room (id),
  date date NOT NULL,
  class_complete boolean NOT NULL DEFAULT false,
  exam_complete boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, date)
);

CREATE TABLE class_exam_schedule (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id bigint NOT NULL REFERENCES room (id),
  kind varchar(20) NOT NULL CHECK (kind IN ('CLASS', 'EXAM')),
  content varchar(100) NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT true,
  version int NOT NULL DEFAULT 1 CHECK (version > 0),
  CHECK (ends_at > starts_at),
  CHECK (extract(second FROM starts_at) = 0 AND extract(second FROM ends_at) = 0),
  -- Cùng ngày theo múi giờ địa phương.
  CHECK ((starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = (ends_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)
);
CREATE INDEX class_exam_schedule_room_time_idx
  ON class_exam_schedule (room_id, starts_at, ends_at) WHERE active;

CREATE TABLE incident (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id bigint NOT NULL REFERENCES room (id),
  -- Vai trò STAFF và phạm vi chứa phòng do Service kiểm tra trước khi ghi.
  reporter_id bigint NOT NULL REFERENCES account (id),
  description varchar(500) NOT NULL CHECK (length(btrim(description)) > 0),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  status varchar(20) NOT NULL DEFAULT 'UNRESOLVED' CHECK (status IN ('UNRESOLVED', 'RESOLVED')),
  resolved_at timestamptz,
  version int NOT NULL DEFAULT 1 CHECK (version > 0),
  CHECK (status <> 'RESOLVED' OR resolved_at IS NOT NULL)
);
CREATE INDEX incident_room_status_idx ON incident (room_id, status);

CREATE TABLE room_block (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id bigint NOT NULL REFERENCES room (id),
  incident_id bigint REFERENCES incident (id),
  block_type varchar(20) NOT NULL CHECK (block_type IN ('INCIDENT', 'MAINTENANCE', 'OTHER')),
  reason varchar(100) NOT NULL CHECK (length(btrim(reason)) > 0),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT true,
  version int NOT NULL DEFAULT 1 CHECK (version > 0),
  CHECK (ends_at > starts_at)
);
CREATE INDEX room_block_room_time_idx ON room_block (room_id, starts_at, ends_at) WHERE active;

CREATE FUNCTION room_block_same_room_incident() RETURNS trigger AS $$
BEGIN
  IF NEW.incident_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM incident WHERE id = NEW.incident_id AND room_id = NEW.room_id
  ) THEN
    RAISE EXCEPTION 'room_block.incident_id must reference an incident of the same room'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER room_block_same_room_incident
  BEFORE INSERT OR UPDATE OF room_id, incident_id ON room_block
  FOR EACH ROW EXECUTE FUNCTION room_block_same_room_incident();

CREATE TABLE app_config (
  key varchar(100) PRIMARY KEY CHECK (key = 'HOLD_MINUTES'),
  value_minutes int NOT NULL DEFAULT 15 CHECK (value_minutes > 0),
  -- Vai trò ADMIN do Service kiểm tra.
  updated_by bigint NOT NULL REFERENCES account (id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version int NOT NULL DEFAULT 1 CHECK (version > 0)
);
