/**
 * server.ts — Entry point. Builds the app and starts listening.
 *
 * Keep this file minimal. All application logic lives in app.ts and below.
 * Separating buildApp() from listen() enables testing without a real port.
 */
import { buildApp } from './app.js';
import { config } from './lib/config.js';
import { prisma } from './db/prisma.js';

async function main() {
  const app = await buildApp();

  try {
    await app.listen({ port: config.PORT, host: config.HOST });
    app.log.info(`🚀 Server running at http://${config.HOST}:${config.PORT}`);
  } catch (err) {
    app.log.error(err, 'Failed to start server');
    await prisma.$disconnect();
    process.exit(1);
  }

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main();
