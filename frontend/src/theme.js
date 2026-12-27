import { createTheme } from '@mui/material/styles';

// Màu lấy từ các hình 6.1–6.12 của PA03.
export const theme = createTheme({
  palette: {
    primary: { main: '#075984', dark: '#183954' },
    text: { primary: '#162d40', secondary: '#455f73' },
    background: { default: '#f4f7fa', paper: '#ffffff' },
    divider: '#bccdd9',
  },
  shape: { borderRadius: 7 },
  typography: { fontFamily: '"Noto Sans", "Segoe UI", Arial, sans-serif', button: { textTransform: 'none', fontWeight: 700 } },
});
