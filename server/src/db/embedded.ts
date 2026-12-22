import net from 'node:net';
import fs from 'node:fs';
import { Client } from 'pg';
import { env } from '../config/env.js';

type EmbeddedPostgresInstance = {
  initialise: () => Promise<void>;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  createDatabase: (name: string) => Promise<void>;
};

let embeddedInstance: EmbeddedPostgresInstance | null = null;

function isPortOpen(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(1000);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

async function ensureDatabaseExists(): Promise<void> {
  const adminClient = new Client({
    host: env.pgHost,
    port: env.pgPort,
    user: env.pgUser,
    password: env.pgPassword,
    database: 'postgres',
  });
  await adminClient.connect();
  try {
    const res = await adminClient.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [env.pgDatabase]
    );
    if (res.rowCount === 0) {
      await adminClient.query(
        `CREATE DATABASE "${env.pgDatabase.replace(/"/g, '')}" WITH ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0`
      );
      console.log(`Created PostgreSQL database "${env.pgDatabase}" (UTF8)`);
    }
  } finally {
    await adminClient.end();
  }
}

export async function ensurePostgresRunning(): Promise<void> {
  if (!env.useEmbeddedPg) {
    return;
  }

  const alreadyListening = await isPortOpen(env.pgHost, env.pgPort);
  if (alreadyListening) {
    try {
      await ensureDatabaseExists();
    } catch {
      // External DB may already be configured directly via DATABASE_URL
    }
    return;
  }

  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const isInitialized = fs.existsSync(`${env.embeddedPgDir}/PG_VERSION`);

  embeddedInstance = new EmbeddedPostgres({
    databaseDir: env.embeddedPgDir,
    user: env.pgUser,
    password: env.pgPassword,
    port: env.pgPort,
    persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: (msg: string) => {
      if (msg.toLowerCase().includes('error') || msg.toLowerCase().includes('fatal')) {
        console.error('[embedded-pg]', msg.trim());
      }
    },
  });

  if (!isInitialized) {
    console.log(`Initializing local PostgreSQL data directory at ${env.embeddedPgDir}...`);
    await embeddedInstance.initialise();
  }

  console.log(`Starting local PostgreSQL on port ${env.pgPort}...`);
  await embeddedInstance.start();
  await ensureDatabaseExists();
}

export async function stopEmbeddedPostgres(): Promise<void> {
  if (embeddedInstance) {
    const instance = embeddedInstance;
    embeddedInstance = null;
    await Promise.race([
      instance.stop().catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, 3000)),
    ]);
  }
}
