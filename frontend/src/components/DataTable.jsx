import { Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from '@mui/material';

/** `rows` là [{ key, cells: [...] }]. Bảng rộng thì cuộn ngang trong khung, không làm tràn trang. */
export function DataTable({ label, columns, rows }) {
  return (
    <TableContainer component={Paper} variant="outlined">
      <Table aria-label={label}>
        <TableHead sx={{ bgcolor: '#e6f1f8' }}>
          <TableRow>{columns.map((name) => <TableCell key={name} sx={{ fontWeight: 700 }}>{name}</TableCell>)}</TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ key, cells }) => (
            <TableRow key={key} hover>{cells.map((cell, index) => <TableCell key={columns[index]}>{cell}</TableCell>)}</TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
