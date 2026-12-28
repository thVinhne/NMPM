import { Alert, Typography } from '@mui/material';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';

export function ImpactConfirmDialog({ title, impact, changed, busy, onConfirm, onClose }) {
  const lines = [
    [impact.invalidatedHolds, 'chỗ giữ tạm không còn dùng được'],
    [impact.pending, 'hồ sơ Chờ xử lý cần kiểm tra'],
    [impact.approved, 'hồ sơ Đã duyệt cần cán bộ xử lý'],
  ].filter(([count]) => count > 0);
  return (
    <ConfirmDialog title="Xác nhận thay đổi" confirmLabel="Xác nhận lưu" busy={busy} onConfirm={onConfirm} onClose={onClose}>
      <Typography sx={{ fontWeight: 700 }}>{title}</Typography>
      {changed && <Alert severity="warning">Số liệu vừa thay đổi. Kiểm tra lại rồi xác nhận lần nữa.</Alert>}
      {lines.map(([count, text]) => <Typography key={text}>{count} {text}</Typography>)}
      {!lines.length && <Typography>Không còn chỗ giữ hoặc hồ sơ nào bị ảnh hưởng.</Typography>}
    </ConfirmDialog>
  );
}
