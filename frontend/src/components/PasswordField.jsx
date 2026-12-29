import { useState } from 'react';
import { Button, InputAdornment, TextField } from '@mui/material';

export function PasswordField(props) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      slotProps={{
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <Button size="small" onClick={() => setVisible(!visible)}>{visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}</Button>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}
