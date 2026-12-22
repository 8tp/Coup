/**
 * Smoke test for the production build: start `dist/server.js`, check that it
 * answers, stop it. Typecheck, tests and build all pass without ever starting
 * the built server, so this is what catches a crash at startup.
 *
 *   npm run build && npm run smoke            # port 3201
 *   npm run smoke -- --port 4000
 *
 * Exits 1 and prints the server's log if any check fails.
 */
import { spawn, type ChildProcess } from 'child_process';
import { existsSync } from 'fs';
import { connect } from 'net';
import path from 'path';

const DEFAULT_PORT = 3201;
const START_TIMEOUT_MS = 30_000;
const REQUEST_TIMEOUT_MS = 10_000;
/** The server forces its own exit after 5 seconds, so anything longer is stuck. */
const STOP_TIMEOUT_MS = 8_000;
const POLL_MS = 100;

const SERVER = path.resolve(__dirname, '..', 'dist', 'server.js');
/** `server.ts` logs these and stays alive, so a crash at startup shows here and not as an exit. */
const CRASH_LINE = /^(?:Unhandled rejection|Uncaught exception):/m;

interface Check {
  name: string;
  path: string;
  expect: RegExp;
}

const CHECKS: Check[] = [
  { name: 'home page', path: '/', expect: /<html[^>]*\blang="en"/ },
  { name: 'Spanish page', path: '/es', expect: /<html[^>]*\blang="es"/ },
  { name: 'socket.io polling', path: '/socket.io/?EIO=4&transport=polling', expect: /^0\{"sid":"/ },
];

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function parsePort(args: string[]): number {
  const flag = args.indexOf('--port');
  const port = flag === -1 ? DEFAULT_PORT : Number(args[flag + 1]);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('Usage: npm run smoke -- [--port N]');
  return port;
}

/** Whether something already listens on the port; its answers would hide a server that never started. */
function portInUse(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const socket = connect({ port, host: 'localhost' });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

async function get(url: string): Promise<{ status: number; body: string }> {
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  return { status: res.status, body: await res.text() };
}

const hasExited = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null;

async function waitForHealth(base: string, child: ChildProcess, log: () => string): Promise<void> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (hasExited(child)) throw new Error(`the server exited (${child.signalCode ?? child.exitCode}) before /health answered`);
    if (CRASH_LINE.test(log())) throw new Error('the server crashed while starting');
    try {
      if ((await get(`${base}/health`)).status === 200) return;
    } catch {
      // Not listening yet.
    }
    await sleep(POLL_MS);
  }
  throw new Error(`/health did not answer within ${START_TIMEOUT_MS / 1000}s`);
}

async function stop(child: ChildProcess): Promise<void> {
  if (hasExited(child)) return;
  const exited = new Promise<void>(resolve => child.once('exit', () => resolve()));
  child.kill('SIGTERM');
  const timer = setTimeout(() => child.kill('SIGKILL'), STOP_TIMEOUT_MS);
  await exited;
  clearTimeout(timer);
}

async function main(): Promise<void> {
  const port = parsePort(process.argv.slice(2));
  if (!existsSync(SERVER)) throw new Error('dist/server.js is missing; run `npm run build` first');
  if (await portInUse(port)) throw new Error(`port ${port} is already in use; pass --port N`);

  // Never touch a database from here, whatever the shell has set.
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'production', PORT: String(port) };
  delete env.DATABASE_URL;

  let log = '';
  const child = spawn(process.execPath, [SERVER], { cwd: path.dirname(path.dirname(SERVER)), env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', chunk => { log += String(chunk); });
  child.stderr.on('data', chunk => { log += String(chunk); });
  child.once('error', err => { log += `${err.message}\n`; });
  process.once('exit', () => child.kill('SIGKILL'));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => process.exit(1));

  try {
    const base = `http://localhost:${port}`;
    await waitForHealth(base, child, () => log);
    console.log('ok  /health');
    for (const check of CHECKS) {
      const { status, body } = await get(base + check.path);
      if (status !== 200 || !check.expect.test(body)) {
        throw new Error(`${check.name} (${check.path}) answered ${status}: ${body.slice(0, 200)}`);
      }
      console.log(`ok  ${check.name} (${check.path})`);
    }
    if (CRASH_LINE.test(log)) throw new Error('the server logged an unhandled error');
    await stop(child);
    if (child.exitCode !== 0) throw new Error(`the server did not stop cleanly (${child.signalCode ?? child.exitCode})`);
    console.log('ok  clean shutdown');
  } catch (err) {
    await stop(child);
    console.error(`\nServer log:\n${log || '(empty)\n'}`);
    throw err;
  }
}

main().catch((err: unknown) => {
  console.error(`Smoke test failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
