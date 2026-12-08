import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';

export async function registerStaticClient(app: FastifyInstance, clientDir: string): Promise<void> {
  const root = resolve(clientDir);
  if (!existsSync(root)) return;

  await app.register(fastifyStatic, { root });
  app.setNotFoundHandler((request, reply) => {
    if (request.method === 'GET' && !request.url.startsWith('/socket.io') && !request.url.startsWith('/media')) {
      return reply.sendFile('index.html');
    }
    return reply.code(404).send({ error: 'Not found' });
  });
}
