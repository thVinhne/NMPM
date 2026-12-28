import { Box, Paper, Stack, Typography } from '@mui/material';
import { SLOTS, bookableDays } from '../../utils/bookingRules.js';

/** Cho người dùng thấy ngay hôm nay đặt được những ngày nào. */
export function BookingWindow() {
  return (
    <Paper variant="outlined" sx={{ p: 3 }}>
      <Typography variant="h6" component="h2">Hôm nay bạn đặt được phòng cho</Typography>
      <Box component="ul" aria-label="Các ngày đặt được"
        sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 1, p: 0, my: 2, listStyle: 'none' }}>
        {bookableDays().map((day) => (
          <Box component="li" key={day.iso} sx={{ bgcolor: '#e6f1f8', borderRadius: 1, py: 1, textAlign: 'center' }}>
            <Typography variant="body2" color="text.secondary">{day.weekday}</Typography>
            <Typography color="primary" sx={{ fontWeight: 700 }}>{day.short}</Typography>
          </Box>
        ))}
      </Box>
      <Stack direction="row" spacing={4}>
        {SLOTS.map((slot) => (
          <div key={slot.code}>
            <Typography variant="body2" color="text.secondary">{slot.label}</Typography>
            <Typography sx={{ fontWeight: 700 }}>{slot.from}–{slot.to}</Typography>
          </div>
        ))}
      </Stack>
    </Paper>
  );
}
