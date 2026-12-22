import { env } from './config/env.js';
import { createApp } from './app.js';
import { checkDatabaseConnection, pool } from './db/pool.js';
import { ensurePostgresRunning, stopEmbeddedPostgres } from './db/embedded.js';
import { runMigrations } from './db/migrate.js';
import { runSeed } from './db/seed.js';

async function bootstrap() {
  await ensurePostgresRunning();
  await runMigrations();
  await runSeed();

  const dbConnected = await checkDatabaseConnection();
  if (!dbConnected) {
    throw new Error('Failed to verify PostgreSQL connection.');
  }

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(
      `SARFRAZ Tyres API running on http://localhost:${env.port} (${env.nodeEnv})`
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await pool.end();
      await stopEmbeddedPostgres();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
