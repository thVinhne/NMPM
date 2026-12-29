import { Alert, Box, Button, CircularProgress } from '@mui/material';
import { messageOf } from '../api/messages.js';
import { ErrorPage } from '../pages/MH13/index.jsx';

/** Hiện trạng thái tải. Có dữ liệu thì hiện `children`, kèm cảnh báo khi đó là bản cũ. */
export function LoadState({ data, error, loading, reload, children }) {
  if (error?.status === 403) return <ErrorPage code={403} />;
  if (error?.status === 404) return <ErrorPage code={404} />;
  const retry = <Button color="inherit" onClick={reload}>Tải lại</Button>;
  if (!data) {
    if (error) return <Alert severity="error" action={retry}>{messageOf(error)}</Alert>;
    if (loading) return <Box sx={{ display: 'grid', placeItems: 'center', py: 6 }}><CircularProgress aria-label="Đang tải" /></Box>;
    return null;
  }
  return (
    <>
      {error && <Alert severity="warning" action={retry} sx={{ mb: 2 }}>Không tải được dữ liệu mới. Thông tin đang hiện là bản cũ.</Alert>}
      {children}
    </>
  );
}
