export const name = 'email';

export async function run({ services, workerId }) {
  await services.notifications.processDueEmails({ workerId });
}
