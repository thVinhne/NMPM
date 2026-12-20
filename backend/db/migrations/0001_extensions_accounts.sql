CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE account (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email varchar(100) NOT NULL,
  password_hash text NOT NULL,
  full_name varchar(100) NOT NULL CHECK (length(btrim(full_name)) > 0),
  phone varchar(100) NOT NULL,
  default_unit_name varchar(100),
  role varchar(20) NOT NULL CHECK (role IN ('APPLICANT', 'STAFF', 'ADMIN')),
  status varchar(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LOCKED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  version int NOT NULL DEFAULT 1 CHECK (version > 0)
);
-- Email duy nhất không phân biệt hoa thường.
CREATE UNIQUE INDEX account_email_lower_key ON account (lower(email));

CREATE TABLE session (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES account (id),
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > created_at)
);
CREATE INDEX session_active_idx ON session (account_id, expires_at) WHERE revoked_at IS NULL;

CREATE TABLE campus (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code varchar(100) NOT NULL UNIQUE,
  name varchar(100) NOT NULL
);

CREATE TABLE building (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  campus_id bigint NOT NULL REFERENCES campus (id),
  code varchar(100) NOT NULL,
  name varchar(100) NOT NULL,
  UNIQUE (campus_id, code),
  UNIQUE (campus_id, id)
);

CREATE TABLE management_scope (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  staff_id bigint NOT NULL REFERENCES account (id),
  campus_id bigint NOT NULL REFERENCES campus (id),
  building_id bigint,
  -- building_id null = cả cơ sở; khi có giá trị, tòa phải thuộc đúng campus_id.
  FOREIGN KEY (campus_id, building_id) REFERENCES building (campus_id, id)
);
CREATE UNIQUE INDEX management_scope_campus_key
  ON management_scope (staff_id, campus_id) WHERE building_id IS NULL;
CREATE UNIQUE INDEX management_scope_building_key
  ON management_scope (staff_id, building_id) WHERE building_id IS NOT NULL;

CREATE FUNCTION management_scope_require_staff() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM account WHERE id = NEW.staff_id AND role = 'STAFF') THEN
    RAISE EXCEPTION 'management_scope.staff_id must reference an account with role STAFF'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER management_scope_require_staff
  BEFORE INSERT OR UPDATE OF staff_id ON management_scope
  FOR EACH ROW EXECUTE FUNCTION management_scope_require_staff();
