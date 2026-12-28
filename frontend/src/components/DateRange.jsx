import { Stack } from '@mui/material';
import { Field } from './Field.jsx';

export function DateRange({ from, to, onChange }) {
  return (
    <Stack direction="row" spacing={1}>
      <Field size="small" label="Sử dụng từ ngày" type="date" value={from} onChange={(value) => onChange({ from: value })} />
      <Field size="small" label="Đến ngày" type="date" value={to} onChange={(value) => onChange({ to: value })}
        error={from && to && to < from ? 'Phải từ ngày bắt đầu trở đi' : ''} />
    </Stack>
  );
}
