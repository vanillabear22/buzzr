import Fastify from 'fastify';
import { registerStaticClient } from './transport/http.ts';
import { registerSocket } from './transport/socket.ts';

const port = Number(process.env['PORT'] ?? 3000);
const clientDir = process.env['CLIENT_DIR'] ?? 'dist/client';

const app = Fastify({ logger: true });
const io = registerSocket(app.server);

app.addHook('preClose', () => {
  io.local.disconnectSockets(true);
});

await registerStaticClient(app, clientDir);
await app.listen({ host: '0.0.0.0', port });
