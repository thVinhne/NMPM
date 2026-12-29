import { useState } from 'react';
import { Alert, Button, Typography } from '@mui/material';

/** Kết quả lưu. Lịch lặp nhiều tuần có thể sinh nhiều sự kiện, mỗi sự kiện có mã và liên kết riêng cho cán bộ phụ trách. */
export function SavedNotice({ text, eventIds, onClose }) {
  return (
    <Alert severity="success" onClose={onClose}>
      {text}
      {eventIds.length > 0 && <Typography>Có hồ sơ bị ảnh hưởng. Chuyển cán bộ xử lý bằng mã sự kiện hoặc liên kết:</Typography>}
      {eventIds.map((eventId) => <EventLink key={eventId} eventId={eventId} />)}
    </Alert>
  );
}

function EventLink({ eventId }) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/staff/incidents?eventId=${eventId}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch { /* trình duyệt chặn: người dùng vẫn chọn được dòng liên kết bên trên */ }
  }

  return (
    <>
      <Typography sx={{ mt: 1 }}>Mã sự kiện: <strong>{eventId}</strong></Typography>
      <Typography component="code" sx={{ display: 'block', overflowWrap: 'anywhere' }}>{link}</Typography>
      <Button size="small" onClick={copy}>{copied ? 'Đã sao chép' : 'Sao chép liên kết'}</Button>
    </>
  );
}
