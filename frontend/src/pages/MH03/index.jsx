import { useRef, useState } from 'react';
import { Alert, Box, Button, Paper, Stack, TextField, Typography } from '@mui/material';
import { Link, Navigate } from 'react-router-dom';
import { apiFetch } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { PasswordField } from '../../components/PasswordField.jsx';
import { EMAIL_PATTERN, PASSWORD_RULE, isStrongPassword } from '../../utils/validation.js';

const EMPTY = { fullName: '', email: '', phone: '', unitName: '', password: '' };
const TEXT_FIELDS = [
  ['fullName', 'Họ tên', 'name'], ['email', 'Email', 'email'], ['phone', 'Số điện thoại', 'tel'], ['unitName', 'Đơn vị', 'organization'],
];

function validate(form) {
  const errors = {};
  for (const [name, label] of TEXT_FIELDS) {
    const value = form[name].trim();
    if (!value) errors[name] = `Nhập ${label.toLowerCase()}`;
    else if (value.length > 100) errors[name] = `${label} tối đa 100 ký tự`;
  }
  if (!errors.email && !EMAIL_PATTERN.test(form.email.trim())) errors.email = 'Email chưa đúng định dạng';
  if (!isStrongPassword(form.password)) errors.password = 'Mật khẩu chưa đạt yêu cầu';
  return errors;
}

export function RegisterPage() {
  const { user } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const inFlight = useRef(false);
  // Lần gửi trước bị mất kết nối nên chưa rõ tài khoản đã được tạo hay chưa.
  const uncertain = useRef(false);

  // PA03: trang này chỉ dành cho khách.
  if (user) return <Navigate to="/" replace />;

  const change = (name) => (event) => setForm({ ...form, [name]: event.target.value });

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    const invalid = validate(form);
    setErrors(invalid);
    setFailure('');
    if (Object.keys(invalid).length) return;

    inFlight.current = true;
    setSubmitting(true);
    try {
      const { password, ...rest } = form;
      const body = Object.fromEntries(Object.entries(rest).map(([key, value]) => [key, value.trim()]));
      await apiFetch('/api/auth/register', { method: 'POST', body: { ...body, password } });
      setDone(true);
    } catch (cause) {
      if (cause.status === 409) {
        setErrors({ email: 'EMAIL_USED' });
        if (uncertain.current) setFailure('Có thể tài khoản đã được tạo ở lần gửi trước. Hãy thử đăng nhập.');
      }
      else if (cause.status === 400) {
        // Thông báo của Zod là tiếng Anh nên chỉ dùng path để biết ô nào sai.
        setErrors(Object.fromEntries((cause.details?.fields ?? []).map(({ path }) => [path, 'Giá trị chưa hợp lệ'])));
        setFailure('Kiểm tra lại các ô được đánh dấu.');
      } else if (cause.status === 0) {
        uncertain.current = true;
        setFailure('Mất kết nối nên chưa rõ tài khoản đã được tạo chưa. Thử đăng nhập trước khi gửi lại.');
      } else setFailure(cause.message);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <Paper variant="outlined" sx={{ p: 4, maxWidth: 480, mx: 'auto' }}>
        <Alert severity="success" sx={{ mb: 2 }}>Đã tạo tài khoản {form.email.trim()}.</Alert>
        <Button variant="contained" component={Link} to="/login">Đăng nhập</Button>
      </Paper>
    );
  }

  const emailUsed = <>Email đã được sử dụng. <Link to="/login">Đăng nhập</Link></>;
  return (
    <Paper variant="outlined" sx={{ p: 4, maxWidth: 680, mx: 'auto' }}>
      <Stack component="form" noValidate spacing={2} onSubmit={handleSubmit}>
        <Typography variant="h5" component="h1">Đăng ký tài khoản</Typography>
        {failure && <Alert severity="error">{failure}</Alert>}
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          {TEXT_FIELDS.map(([name, label, autoComplete]) => (
            <TextField key={name} label={label} name={name} autoComplete={autoComplete} required
              value={form[name]} onChange={change(name)} error={Boolean(errors[name])}
              helperText={errors[name] === 'EMAIL_USED' ? emailUsed : errors[name]} />
          ))}
        </Box>
        <PasswordField label="Mật khẩu" name="password" autoComplete="new-password" required
          value={form.password} onChange={change('password')} error={Boolean(errors.password)}
          helperText={errors.password ? `${errors.password}. ${PASSWORD_RULE}` : PASSWORD_RULE} />
        <Button type="submit" variant="contained" disabled={submitting}>{submitting ? 'Đang xử lý' : 'Tạo tài khoản'}</Button>
        <Button component={Link} to="/login">Đăng nhập</Button>
      </Stack>
    </Paper>
  );
}
