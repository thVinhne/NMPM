import { useRef, useState } from 'react';
import { Alert, Button, Paper, Stack, TextField, Typography } from '@mui/material';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { PasswordField } from '../../components/PasswordField.jsx';
import { EMAIL_PATTERN } from '../../utils/validation.js';

function errorMessage(error) {
  if (error.reason === 'ACCOUNT_LOCKED') return 'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.';
  if (error.status === 401 || error.status === 400) return 'Email hoặc mật khẩu chưa đúng';
  return error.message;
}

export function LoginPage() {
  const { user, login } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [fields, setFields] = useState({});
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  // PA03 mục 6.3.1: đăng nhập thành công mở MH01 theo quyền.
  if (user) return <Navigate to="/" replace />;

  const change = (name) => (event) => setForm({ ...form, [name]: event.target.value });

  async function handleSubmit(event) {
    event?.preventDefault();
    if (inFlight.current) return;
    const invalid = {};
    if (!EMAIL_PATTERN.test(form.email.trim())) invalid.email = 'Nhập email đúng định dạng';
    if (!form.password) invalid.password = 'Nhập mật khẩu';
    setFields(invalid);
    setError(null);
    if (Object.keys(invalid).length) return;

    inFlight.current = true;
    setSubmitting(true);
    try {
      await login(form.email.trim(), form.password);
    } catch (cause) {
      setError(cause);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  const canRetry = error && (error.status === 0 || error.status >= 500);
  return (
    <Paper variant="outlined" sx={{ p: 4, maxWidth: 480, mx: 'auto' }}>
      <Stack component="form" noValidate spacing={2} onSubmit={handleSubmit}>
        <Typography variant="h5" component="h1">Đăng nhập</Typography>
        {error && (
          <Alert severity="error" action={canRetry && <Button color="inherit" onClick={handleSubmit}>Thử lại</Button>}>
            {errorMessage(error)}
          </Alert>
        )}
        <TextField label="Email" name="email" type="email" autoComplete="email" required
          value={form.email} onChange={change('email')} error={Boolean(fields.email)} helperText={fields.email} />
        <PasswordField label="Mật khẩu" name="password" autoComplete="current-password" required
          value={form.password} onChange={change('password')} error={Boolean(fields.password)} helperText={fields.password} />
        <Button type="submit" variant="contained" disabled={submitting}>{submitting ? 'Đang xử lý' : 'Đăng nhập'}</Button>
        <Button component={Link} to="/register">Tạo tài khoản</Button>
      </Stack>
    </Paper>
  );
}
