import { Box, Typography } from '@mui/material';

export function PageHeader({ title, subtitle, children }) {
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', justifyContent: 'space-between', mb: 3 }}>
      <div>
        <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>{title}</Typography>
        {subtitle && <Typography color="text.secondary">{subtitle}</Typography>}
      </div>
      {children}
    </Box>
  );
}
