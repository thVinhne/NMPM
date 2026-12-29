import { Box, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { MENU } from '../../auth/menu.js';
import { BookingWindow } from './BookingWindow.jsx';
import { CONTENT } from './content.js';

const twoColumns = { display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } };

function TaskList({ items }) {
  return (
    <Paper variant="outlined" sx={{ p: 3 }}>
      <Typography variant="h6" component="h2" sx={{ mb: 2 }}>Chức năng của bạn</Typography>
      <Stack spacing={2}>
        {items.map((item) => (
          <div key={item.to}>
            <Typography sx={{ fontWeight: 700 }}>{item.label}</Typography>
            <Typography color="text.secondary">{item.description}</Typography>
          </div>
        ))}
      </Stack>
    </Paper>
  );
}

export function HomePage() {
  const { user, loading } = useAuth();
  // Chờ biết vai trò rồi mới vẽ, tránh nháy từ trang khách sang trang cán bộ.
  if (loading) return null;

  const role = user?.role ?? 'GUEST';
  const content = CONTENT[role];
  const actions = user ? MENU[role] : [{ to: '/login', label: 'Tra cứu và mượn phòng' }];
  const canBook = role === 'GUEST' || role === 'APPLICANT';

  return (
    <Stack spacing={{ xs: 4, md: 6 }}>
      <Box sx={{ ...twoColumns, gap: { xs: 3, md: 6 }, alignItems: 'center' }}>
        <div>
          {user && <Typography color="primary" sx={{ fontWeight: 700, mb: 1 }}>Xin chào, {user.fullName}</Typography>}
          <Typography component="h1" sx={{ fontSize: { xs: 32, md: 44 }, fontWeight: 700, lineHeight: 1.2, textWrap: 'balance' }}>
            Mượn phòng cho hoạt động
          </Typography>
          <Typography color="text.secondary" sx={{ fontSize: 18, mt: 2, mb: 3 }}>{content.intro}</Typography>
          <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: 'wrap' }}>
            {actions.map((item, index) => (
              <Button key={item.to} size="large" variant={index === 0 ? 'contained' : 'outlined'} component={Link} to={item.to}>
                {item.label}
              </Button>
            ))}
          </Stack>
        </div>
        {canBook ? <BookingWindow /> : <TaskList items={actions} />}
      </Box>

      <section>
        <Typography variant="h5" component="h2" sx={{ fontWeight: 700, mb: 2 }}>{content.stepsTitle}</Typography>
        <Box component="ol"
          sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, listStyle: 'none', p: 0, m: 0 }}>
          {content.steps.map(([title, text], index) => (
            <Paper component="li" variant="outlined" key={title} sx={{ p: 3 }}>
              <Box aria-hidden sx={{ display: 'grid', placeItems: 'center', width: 36, height: 36, mb: 2, borderRadius: '50%', bgcolor: 'primary.main', color: '#fff', fontWeight: 700 }}>
                {index + 1}
              </Box>
              <Typography variant="h6" component="h3">{title}</Typography>
              <Typography color="text.secondary">{text}</Typography>
            </Paper>
          ))}
        </Box>
      </section>

      <Box sx={twoColumns}>
        <Paper variant="outlined" component="section" sx={{ p: 3 }}>
          <Typography variant="h6" component="h2" sx={{ mb: 2 }}>{content.notesTitle}</Typography>
          <Stack spacing={2}>
            {content.notes.map(([title, text]) => (
              <div key={title}>
                <Typography sx={{ fontWeight: 700 }}>{title}</Typography>
                <Typography color="text.secondary">{text}</Typography>
              </div>
            ))}
          </Stack>
        </Paper>
        <Paper variant="outlined" component="section" sx={{ p: 3 }}>
          <Typography variant="h6" component="h2" sx={{ mb: 2 }}>{content.sideTitle}</Typography>
          <Stack spacing={2}>
            {content.side.map(([label, text, color]) => (
              <Box key={label} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '150px 1fr' }, gap: 1, alignItems: 'center' }}>
                <Chip label={label} color={color} variant="outlined" sx={{ justifySelf: 'start', fontWeight: 700 }} />
                <Typography color="text.secondary">{text}</Typography>
              </Box>
            ))}
          </Stack>
        </Paper>
      </Box>
    </Stack>
  );
}
