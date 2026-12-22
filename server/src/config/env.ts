import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../../');

dotenv.config({ path: path.join(rootDir, '.env') });

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  corsOrigins: (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  serveClient:
    process.env.SERVE_CLIENT === 'true' || process.env.NODE_ENV === 'production',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  cookieSameSite: (process.env.COOKIE_SAME_SITE === 'none'
    ? 'none'
    : 'lax') as 'lax' | 'none',
  databaseUrl: process.env.DATABASE_URL || '',
  pgHost: process.env.PGHOST || 'localhost',
  pgPort: Number(process.env.PGPORT || 5432),
  pgUser: process.env.PGUSER || 'postgres',
  pgPassword: process.env.PGPASSWORD || 'postgres',
  pgDatabase: process.env.PGDATABASE || 'sarfraz_tyres',
  useEmbeddedPg: process.env.USE_EMBEDDED_PG === 'true',
  embeddedPgDir: path.resolve(rootDir, process.env.EMBEDDED_PG_DIR || './.pgdata'),
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  cookieName: process.env.COOKIE_NAME || 'sarfraz_auth_token',
  ownerName: process.env.OWNER_NAME || 'Sarfraz Ansari',
  ownerUsername: process.env.OWNER_USERNAME || 'owner',
  ownerEmail: process.env.OWNER_EMAIL || 'owner@sarfraztyres.local',
  ownerPassword: process.env.OWNER_PASSWORD || 'ChangeMe@123',
};
