import { spawn } from 'node:child_process';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForHealth(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await wait(500);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const children = [];

function launch(name, command, args, extraEnv = {}) {
  const child = spawn(command, args, {
    cwd: process.cwd(),
    shell: process.platform === 'win32',
    env: { ...process.env, ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => {
    process.stdout.write(`[${name}] ${chunk}`);
  });
  child.stderr.on('data', (chunk) => {
    process.stderr.write(`[${name}] ${chunk}`);
  });
  children.push(child);
  return child;
}

function shutdown() {
  for (const child of children) {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
  }
  setTimeout(() => process.exit(0), 500);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

async function main() {
  console.log('Starting Development API (http://localhost:5000) and PostgreSQL...');
  launch('DEV-API', 'npm', ['--prefix', 'server', 'run', 'dev']);

  await waitForHealth('http://localhost:5000/api/health');

  console.log('Starting Development Frontend (http://localhost:5173)...');
  launch('DEV-WEB', 'npm', ['--prefix', 'client', 'run', 'dev']);

  console.log('Starting Production Build Server (http://localhost:4000)...');
  launch('PROD-4000', 'node', ['server/dist/index.js'], {
    NODE_ENV: 'production',
    PORT: '4000',
    SERVE_CLIENT: 'true',
  });
}

main().catch((err) => {
  console.error('Launcher error:', err);
  shutdown();
  process.exit(1);
});
