export function formatRequestCode(year, month, sequence) {
  return `HS-${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(sequence).padStart(5, '0')}`;
}
