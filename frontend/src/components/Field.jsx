import { TextField } from '@mui/material';

/** Ô nhập có lỗi hiện ngay bên dưới. `options` là [[giá trị, nhãn], ...] thì thành ô chọn. */
export function Field({ error, helperText, options, onChange, type, slotProps = {}, ...props }) {
  const picksDate = type === 'date' || type === 'datetime-local';
  return (
    <TextField
      fullWidth
      {...props}
      type={type}
      select={Boolean(options)}
      error={Boolean(error)}
      helperText={error || helperText}
      onChange={(event) => onChange(event.target.value)}
      slotProps={{
        ...slotProps,
        ...(options && { select: { native: true } }),
        ...((picksDate || options) && { inputLabel: { shrink: true } }),
      }}
    >
      {options?.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </TextField>
  );
}
