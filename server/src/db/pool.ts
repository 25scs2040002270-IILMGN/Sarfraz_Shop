import { Pool, type QueryResult, type QueryResultRow } from 'pg';
import { env } from '../config/env.js';

function shouldUseSsl(connectionString: string): boolean {
  if (process.env.PGSSL === 'true') return true;
  if (process.env.PGSSL === 'false') return false;
  if (!connectionString) return false;

  if (connectionString.includes('sslmode=require')) {
    return true;
  }

  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host === '127.0.0.1') {
      return false;
    }
    // Render internal DB hostnames (e.g. dpg-xxxx-a) have no dots and do not use SSL;
    // external managed hosts (e.g. *.render.com, *.neon.tech, *.supabase.co) do.
    return host.includes('.');
  } catch {
    return false;
  }
}

const useSsl = shouldUseSsl(env.databaseUrl);

const poolConfig = env.databaseUrl
  ? {
      connectionString: env.databaseUrl,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    }
  : {
      host: env.pgHost,
      port: env.pgPort,
      user: env.pgUser,
      password: env.pgPassword,
      database: env.pgDatabase,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    };

export const pool = new Pool(poolConfig);

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err);
});

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return pool.query<T>(text, params);
}

export async function checkDatabaseConnection(): Promise<boolean> {
  const result = await pool.query('SELECT 1 AS ok');
  return result.rows[0]?.ok === 1;
}
