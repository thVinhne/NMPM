export const name = 'email';
export async function run(ctx) {
  ctx.started();
  await new Promise(resolve => setTimeout(resolve, 5000));
  ctx.finished();
}
