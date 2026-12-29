import { Alert, Button } from '@mui/material';
import { messageOf } from '../api/messages.js';

export function ErrorAlert({ error, onReload, sx }) {
  if (!error) return null;
  return (
    <Alert severity="error" sx={sx} action={onReload && <Button color="inherit" onClick={onReload}>Tải lại</Button>}>
      {messageOf(error)}
    </Alert>
  );
}
