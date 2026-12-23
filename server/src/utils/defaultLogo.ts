import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let cachedLogoDataUrl: string | null = null;

/**
 * Returns the built-in default shop logo as a base64 PNG data URI.
 * Cached in memory after first read so PDF generation and settings queries are fast.
 */
export function getDefaultShopLogoDataUrl(): string | null {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;

  const candidates = [
    path.resolve(__dirname, '../assets/shop-logo.png'),
    path.resolve(__dirname, '../../src/assets/shop-logo.png'),
    path.resolve(process.cwd(), 'server/src/assets/shop-logo.png'),
    path.resolve(process.cwd(), 'src/assets/shop-logo.png'),
  ];

  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      const base64 = fs.readFileSync(filePath).toString('base64');
      cachedLogoDataUrl = `data:image/png;base64,${base64}`;
      return cachedLogoDataUrl;
    }
  }

  return null;
}

/**
 * Resolves the active shop logo: returns the stored DB logo when present,
 * or falls back to the built-in shop logo unless the owner explicitly removed it.
 */
export function resolveShopLogoDataUrl(row: {
  logo_data_url?: string | null;
  logo_removed?: boolean | null;
} | null | undefined): string | null {
  if (!row) return getDefaultShopLogoDataUrl();
  if (row.logo_data_url) return row.logo_data_url;
  if (row.logo_removed) return null;
  return getDefaultShopLogoDataUrl();
}
