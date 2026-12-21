export const name = 'broken';
export function run() {
  throw new Error('Task failed');
}
