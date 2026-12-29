-- audit_log chỉ thêm mới: chặn cả TRUNCATE (trigger mức dòng của 0004 không bắt được lệnh này).
CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_append_only();
