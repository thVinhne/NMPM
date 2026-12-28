import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack } from '@mui/material';
import { ErrorAlert } from './ErrorAlert.jsx';

/** Hộp thoại dùng chung. `onConfirm` nằm trong form nên bấm Enter cũng gửi được. */
export function ConfirmDialog({ title, confirmLabel, danger, busy, disabled, error, onConfirm, onClose, wide, children }) {
  function submit(event) {
    event.preventDefault();
    onConfirm();
  }
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth={wide ? 'md' : 'sm'} aria-labelledby="dialog-title">
      <form noValidate onSubmit={submit}>
        <DialogTitle id="dialog-title">{title}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {children}
            <ErrorAlert error={error} />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose} disabled={busy}>Quay lại</Button>
          <Button type="submit" variant="contained" color={danger ? 'error' : 'primary'} disabled={busy || disabled}>
            {busy ? 'Đang xử lý' : confirmLabel}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
