import { Paper } from '@mui/material';

export function FilterBar({ children }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 3, display: 'grid', gap: 2, alignItems: 'start', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))' }}>
      {children}
    </Paper>
  );
}
