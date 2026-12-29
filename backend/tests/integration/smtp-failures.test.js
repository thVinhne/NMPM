import net from 'node:net';
import { expect, it } from 'vitest';
import { createSmtpAdapter, EmailSendError, EmailUnknownError } from '../../src/modules/notifications/adapter.js';

const message = { to: 'b@example.test', subject: 'Thử', text: 'Thử', idempotencyKey: '1' };
const send = (port, host = '127.0.0.1') =>
  createSmtpAdapter({ host, port, from: 'a@example.test' }).send(message);

async function withServer(onSocket, run) {
  const sockets = [];
  const server = net.createServer(socket => { sockets.push(socket); onSocket(socket); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await run(server.address().port);
  } finally {
    sockets.forEach(socket => socket.destroy());
    server.close();
  }
}

it('retries when nothing listens on the port', async () => {
  await expect(send(1)).rejects.toThrow(EmailSendError);
  await expect(send(1)).rejects.toMatchObject({ cause: { code: 'ESOCKET' } });
});

it('retries when the host name cannot be resolved', async () => {
  await expect(send(25, 'khong-ton-tai.invalid')).rejects.toThrow(EmailSendError);
});

// Phải báo trước giới hạn 10 giây của email.service, nếu không sẽ thành UNKNOWN.
it('retries when the server never greets, within the 10 second send limit', async () => {
  await withServer(() => {}, async port => {
    const started = Date.now();
    await expect(send(port)).rejects.toThrow(EmailSendError);
    expect(Date.now() - started).toBeLessThan(9000);
  });
}, 15000);

it('stays unknown when the connection drops after the message was transferred', async () => {
  const accept = socket => {
    let inData = false;
    socket.write('220 test\r\n');
    socket.on('data', chunk => {
      const line = chunk.toString();
      if (inData) {
        if (line.endsWith('\r\n.\r\n')) socket.destroy();
      } else if (line.startsWith('DATA')) {
        inData = true;
        socket.write('354 go\r\n');
      } else {
        socket.write('250 ok\r\n');
      }
    });
  };
  await withServer(accept, async port => {
    await expect(send(port)).rejects.toThrow(EmailUnknownError);
  });
});
