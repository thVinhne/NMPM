CREATE TABLE audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id bigint REFERENCES account (id),
  request_id bigint REFERENCES booking_request (id),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  -- Tự do, không CHECK; object_id là liên kết đa hình, không phải FK.
  object_type varchar(100) NOT NULL,
  object_id varchar(100) NOT NULL,
  action varchar(100) NOT NULL,
  reason varchar(500),
  data_before jsonb,
  data_after jsonb,
  correlation_id uuid NOT NULL
);
CREATE INDEX audit_log_request_occurred_idx ON audit_log (request_id, occurred_at);
CREATE INDEX audit_log_object_occurred_idx ON audit_log (object_type, object_id, occurred_at);
CREATE INDEX audit_log_correlation_idx ON audit_log (correlation_id);

-- Nhật ký chỉ thêm mới. Không REVOKE trong migration (file .sql không đọc được vai trò ứng dụng
-- từ biến môi trường); REVOKE UPDATE, DELETE là bước tăng cường khi triển khai (README, A9).
CREATE FUNCTION audit_log_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only (% not allowed)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();

CREATE TABLE impact_event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id bigint NOT NULL REFERENCES room (id),
  incident_id bigint REFERENCES incident (id),
  audit_log_id bigint NOT NULL REFERENCES audit_log (id),
  event_type varchar(20) NOT NULL
    CHECK (event_type IN ('INCIDENT', 'ROOM_CHANGE', 'SCHEDULE_CHANGE', 'RESTORE')),
  impact_starts_at timestamptz NOT NULL,
  -- null = chưa xác định hạn.
  impact_ends_at timestamptz,
  summary varchar(100) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (impact_ends_at IS NULL OR impact_ends_at > impact_starts_at)
);
CREATE INDEX impact_event_room_created_idx ON impact_event (room_id, created_at);

CREATE FUNCTION impact_event_same_room_incident() RETURNS trigger AS $$
BEGIN
  IF NEW.incident_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM incident WHERE id = NEW.incident_id AND room_id = NEW.room_id
  ) THEN
    RAISE EXCEPTION 'impact_event.incident_id must reference an incident of the same room'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER impact_event_same_room_incident
  BEFORE INSERT OR UPDATE OF room_id, incident_id ON impact_event
  FOR EACH ROW EXECUTE FUNCTION impact_event_same_room_incident();

CREATE TABLE request_impact (
  event_id bigint NOT NULL REFERENCES impact_event (id),
  request_id bigint NOT NULL REFERENCES booking_request (id),
  status varchar(20) NOT NULL CHECK (status IN ('MONITORING', 'RESOLVED')),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  -- null nếu do hệ thống xử lý.
  resolved_by bigint REFERENCES account (id),
  resolution varchar(100),
  PRIMARY KEY (event_id, request_id),
  CHECK (status <> 'RESOLVED' OR resolved_at IS NOT NULL)
);
CREATE INDEX request_impact_monitoring_idx ON request_impact (request_id) WHERE status = 'MONITORING';

CREATE TABLE email_outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  audit_log_id bigint NOT NULL REFERENCES audit_log (id),
  request_id bigint NOT NULL REFERENCES booking_request (id),
  kind varchar(20) NOT NULL CHECK (kind IN
    ('RECEIVED', 'APPROVED', 'REJECTED', 'CANCELLED', 'ROOM_CHANGED', 'WARNING', 'RESTORED')),
  recipient varchar(100) NOT NULL,
  content jsonb NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'SENDING', 'ACCEPTED', 'UNSENT', 'UNKNOWN')),
  attempt_count smallint NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 4),
  created_at timestamptz NOT NULL DEFAULT now(),
  next_attempt_at timestamptz,
  lease_until timestamptz,
  lease_token uuid,
  accepted_at timestamptz,
  last_error varchar(100),
  UNIQUE (audit_log_id, kind, recipient)
);
CREATE INDEX email_outbox_status_next_idx ON email_outbox (status, next_attempt_at, created_at);

CREATE TABLE email_attempt (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email_id bigint NOT NULL REFERENCES email_outbox (id),
  attempt_no smallint NOT NULL CHECK (attempt_no BETWEEN 1 AND 4),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  result varchar(20) NOT NULL CHECK (result IN ('SENDING', 'ACCEPTED', 'ERROR', 'UNKNOWN')),
  provider_request_id varchar(100),
  error varchar(100),
  UNIQUE (email_id, attempt_no)
);
-- Tối đa một lần SENDING cho mỗi email.
CREATE UNIQUE INDEX email_attempt_one_sending_key ON email_attempt (email_id) WHERE result = 'SENDING';
