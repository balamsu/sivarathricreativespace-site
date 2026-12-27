const path = require('path');
const { spawn } = require('child_process');
const { loadEnvLocal } = require('./load-env-local');

function sanitizePortEnv() {
  const raw = process.env.PORT;
  if (raw === undefined) return;

  const trimmed = String(raw).trim();
  const port = Number.parseInt(trimmed, 10);

  if (!Number.isInteger(port) || port < 0) {
    delete process.env.PORT;
    return;
  }

  process.env.PORT = String(port);
}

function ensureRuntimeBootstrapPreload() {
  // Use forward slashes — backslashes inside NODE_OPTIONS are eaten on Windows
  // because the parser treats \" as an escape sequence.
  const runtimeBootstrapPath = path.join(__dirname, '..', 'lib', 'runtime-bootstrap.js').replace(/\\/g, '/');
  const existing = String(process.env.NODE_OPTIONS || '').trim();
  if (existing.includes('runtime-bootstrap.js')) return;

  const requireFlag = `--require "${runtimeBootstrapPath}"`;
  process.env.NODE_OPTIONS = existing ? `${existing} ${requireFlag}` : requireFlag;
}

loadEnvLocal();
// If PORT was set to a placeholder like '%PORT%' by the runtime,
// drop it and allow .env.local to supply a valid numeric port.
sanitizePortEnv();
loadEnvLocal();
sanitizePortEnv();
ensureRuntimeBootstrapPreload();

const userArgs = process.argv.slice(2);

const nextBin = path.join(__dirname, '..', 'node_modules', 'next', 'dist', 'bin', 'next');
const child = spawn(process.execPath, [nextBin, 'start', ...userArgs], {
  stdio: 'inherit',
  env: process.env,
});

child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
