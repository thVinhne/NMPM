import { setupServer } from 'msw/node';
import { authHandlers } from './handlers/auth.js';

// Chỉ dùng trong test. Mỗi nhóm API có một file trong handlers/, viết theo docs/contracts/.
export const server = setupServer(...authHandlers);
