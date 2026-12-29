import { useState } from 'react';
import { Box, Button, Checkbox, FormControlLabel, FormHelperText, Stack, Typography } from '@mui/material';
import { apiFetch } from '../../api/client.js';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { Field } from '../../components/Field.jsx';
import { PasswordField } from '../../components/PasswordField.jsx';
import { useAction } from '../../hooks/useAction.js';
import { ROLES } from '../../utils/labels.js';
import { EMAIL_PATTERN, isStrongPassword, PASSWORD_RULE } from '../../utils/validation.js';

const scopeKey = ({ campusId, buildingId }) => `${campusId}-${buildingId ?? 'all'}`;

export function scopeText({ campusId, buildingId }, catalog) {
  const campus = catalog.campuses.find(({ id }) => id === campusId)?.name ?? `Cơ sở số ${campusId}`;
  if (buildingId == null) return `Toàn bộ ${campus}`;
  return `${catalog.buildings.find(({ id }) => id === buildingId)?.name ?? `Tòa số ${buildingId}`} (${campus})`;
}

/** Chọn phạm vi cho cán bộ. Đã chọn toàn cơ sở thì không cần chọn từng tòa của cơ sở đó. */
export function ScopePicker({ scopes, onChange, error, catalog }) {
  const chosen = new Set(scopes.map(scopeKey));
  const toggle = (scope) => onChange(chosen.has(scopeKey(scope))
    ? scopes.filter((item) => scopeKey(item) !== scopeKey(scope))
    : [...scopes.filter((item) => scope.buildingId !== null || item.campusId !== scope.campusId), scope]);
  return (
    <Box component="fieldset" sx={{ border: 1, borderColor: error ? 'error.main' : 'divider', borderRadius: 1, px: 2, py: 1, m: 0 }}>
      <Typography component="legend" variant="body2" sx={{ px: 0.5 }}>Phạm vi quản lý *</Typography>
      {catalog.campuses.map((campus) => {
        const whole = { campusId: campus.id, buildingId: null };
        const all = chosen.has(scopeKey(whole));
        return (
          <Stack key={campus.id}>
            <FormControlLabel label={scopeText(whole, catalog)} control={<Checkbox checked={all} onChange={() => toggle(whole)} />} />
            <Stack direction="row" sx={{ pl: 3, flexWrap: 'wrap' }}>
              {catalog.buildings.filter(({ campusId }) => campusId === campus.id).map(({ id, name }) => {
                const scope = { campusId: campus.id, buildingId: id };
                return <FormControlLabel key={id} label={name} disabled={all}
                  control={<Checkbox checked={all || chosen.has(scopeKey(scope))} onChange={() => toggle(scope)} />} />;
              })}
            </Stack>
          </Stack>
        );
      })}
      {error && <FormHelperText error>{error}</FormHelperText>}
    </Box>
  );
}

const TEXTS = [['fullName', 'Họ tên'], ['email', 'Email'], ['phone', 'Số điện thoại'], ['defaultUnitName', 'Đơn vị (không bắt buộc)']];

/** Tạo tài khoản nội bộ khi không có `account`, ngược lại sửa thông tin cơ bản. */
export function AccountForm({ account, catalog, onSaved, onClose, onStale }) {
  const [form, setForm] = useState(() => ({
    ...Object.fromEntries(TEXTS.map(([name]) => [name, account?.[name] ?? ''])), role: 'STAFF', password: '', scopes: [],
  }));
  const [errors, setErrors] = useState({});
  const { busy, error, setError, run } = useAction();
  const duplicate = error?.status === 409 && error.code === 'CONFLICT';
  const change = (name) => (value) => { setForm({ ...form, [name]: value }); setError(null); };

  function submit() {
    const found = {};
    for (const [name, label] of TEXTS) {
      const length = form[name].trim().length;
      if (!length && name !== 'defaultUnitName') found[name] = `Nhập ${label.toLowerCase()}`;
      else if (length > 100) found[name] = 'Tối đa 100 ký tự';
    }
    if (!found.email && !EMAIL_PATTERN.test(form.email.trim())) found.email = 'Email chưa đúng định dạng';
    if (!account && !isStrongPassword(form.password)) found.password = 'Mật khẩu chưa đạt yêu cầu';
    if (!account && form.role === 'STAFF' && !form.scopes.length) found.scopes = 'Chọn ít nhất một phạm vi cho cán bộ';
    setErrors(found);
    if (Object.keys(found).length) return;
    run(async () => {
      const basic = {
        fullName: form.fullName.trim(), email: form.email.trim(), phone: form.phone.trim(), defaultUnitName: form.defaultUnitName.trim() || null,
      };
      try {
        onSaved(account
          ? await apiFetch(`/api/accounts/${account.id}`, { method: 'PATCH', body: { ...basic, version: account.version } })
          : await apiFetch('/api/accounts', {
            method: 'POST', body: { ...basic, role: form.role, password: form.password, scopes: form.role === 'STAFF' ? form.scopes : [] },
          }));
      } catch (cause) {
        if (cause.code !== 'STALE_VERSION') throw cause;
        onStale();
      }
    });
  }

  return (
    <ConfirmDialog title={account ? `Sửa thông tin ${account.fullName}` : 'Tạo tài khoản nội bộ'} confirmLabel={account ? 'Lưu thông tin' : 'Tạo tài khoản'}
      busy={busy} error={duplicate ? null : error} onConfirm={submit} onClose={onClose}>
      {TEXTS.map(([name, label]) => (
        <Field key={name} label={label} required={name !== 'defaultUnitName'} value={form[name]} onChange={change(name)}
          error={errors[name] || (name === 'email' && duplicate && 'Email này đã được sử dụng')} />
      ))}
      {!account && (
        <>
          <PasswordField label="Mật khẩu ban đầu" required fullWidth autoComplete="new-password" value={form.password}
            onChange={(event) => change('password')(event.target.value)} error={Boolean(errors.password)}
            helperText={errors.password ? `${errors.password}. ${PASSWORD_RULE}` : PASSWORD_RULE} />
          <Field label="Vai trò" value={form.role} onChange={change('role')} options={['STAFF', 'ADMIN'].map((role) => [role, ROLES[role]])} />
          {form.role === 'STAFF' && <ScopePicker scopes={form.scopes} onChange={change('scopes')} error={errors.scopes} catalog={catalog} />}
        </>
      )}
    </ConfirmDialog>
  );
}

export function RoleForm({ account, catalog, onSaved, onStale }) {
  const [role, setRole] = useState(account.role);
  const [scopes, setScopes] = useState(account.scopes);
  const [problem, setProblem] = useState('');
  const [confirming, setConfirming] = useState(false);
  const { busy, error, run } = useAction();
  const staff = role === 'STAFF';
  const roleChanged = role !== account.role;
  const keys = (list) => list.map(scopeKey).sort().join();
  const changed = roleChanged || (staff && keys(scopes) !== keys(account.scopes));

  function review() {
    const missing = staff && !scopes.length;
    setProblem(missing ? 'Chọn ít nhất một phạm vi cho cán bộ' : '');
    if (!missing) setConfirming(true);
  }

  const save = () => run(async () => {
    try {
      const body = { version: account.version, role, scopes: staff ? scopes : [] };
      onSaved(await apiFetch(`/api/accounts/${account.id}`, { method: 'PATCH', body }));
      setConfirming(false);
    } catch (cause) {
      if (cause.code !== 'STALE_VERSION') throw cause;
      setConfirming(false);
      onStale();
    }
  });

  return (
    <Stack spacing={2}>
      <Field label="Vai trò" value={role} onChange={setRole} options={Object.entries(ROLES)} />
      {staff && <ScopePicker scopes={scopes} onChange={setScopes} error={problem} catalog={catalog} />}
      <div><Button variant="outlined" onClick={review} disabled={!changed}>Cập nhật quyền</Button></div>
      {confirming && (
        <ConfirmDialog title={`Cập nhật quyền của ${account.fullName}?`} confirmLabel="Xác nhận cập nhật" busy={busy} error={error}
          onConfirm={save} onClose={() => setConfirming(false)}>
          <Typography>Vai trò: {ROLES[account.role]}{roleChanged && ` → ${ROLES[role]}`}</Typography>
          {staff && <Typography>Phạm vi: {scopes.map((scope) => scopeText(scope, catalog)).join(', ')}</Typography>}
          {roleChanged && <Typography>Khi đổi vai trò, mọi phiên đăng nhập sẽ bị thu hồi.</Typography>}
        </ConfirmDialog>
      )}
    </Stack>
  );
}
