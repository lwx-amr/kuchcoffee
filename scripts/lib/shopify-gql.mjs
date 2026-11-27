// Shared Admin GraphQL client for store scripts, backed by `shopify store execute`.
// Retries transient network failures and turns CLI spinner noise into readable errors.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const MAX_ATTEMPTS = 4;
const RETRY_BASE_MS = 3000;
const TRANSIENT_ERROR = /abort|timed? ?out|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|socket hang up|fetch failed|network|throttled|429|50[234]/i;

// Strips ANSI codes and spinner frames so CLI failures read as plain text.
export function cleanCliOutput(text = '') {
  return text
    .replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')
    .split('\n')
    .filter((line) => line.trim() && !/[▁▂▃▄▅▆▇█]/.test(line) && !/^(Loading stored store auth|Executing GraphQL operation) \.\.\.$/.test(line.trim()))
    .join('\n');
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function runCli(args) {
  // On Windows the CLI is a .cmd shim, which Node can only launch through a shell.
  const isWindows = process.platform === 'win32';
  return execFileSync('shopify', isWindows ? args.map((a) => `"${a}"`) : args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: isWindows,
    env: { ...process.env, CI: '1', NO_COLOR: '1' },
  });
}

function runCliWithRetry(args) {
  for (let attempt = 1; ; attempt++) {
    try {
      return runCli(args);
    } catch (err) {
      const detail = cleanCliOutput(`${err.stderr ?? ''}\n${err.stdout ?? ''}`) || err.message;
      if (attempt >= MAX_ATTEMPTS || !TRANSIENT_ERROR.test(detail)) throw new Error(detail);
      const delay = RETRY_BASE_MS * attempt;
      console.warn(`    network hiccup (attempt ${attempt}/${MAX_ATTEMPTS}), retrying in ${delay / 1000}s ...`);
      sleepSync(delay);
    }
  }
}

export function assertStoreDomain(store, usage) {
  if (!store || !store.endsWith('.myshopify.com')) {
    console.error(`Usage: ${usage}`);
    process.exit(1);
  }
}

export function assertNoUserErrors(label, payload) {
  const errors = payload?.userErrors ?? [];
  if (errors.length) throw new Error(`${label}: ${JSON.stringify(errors)}`);
}

// Returns { gql, close }. Call close() when done to remove temp files.
export function createClient(store) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-gql-'));

  function gql(query, variables = {}) {
    const queryFile = path.join(tmpDir, 'q.graphql');
    const varFile = path.join(tmpDir, 'v.json');
    fs.writeFileSync(queryFile, query);
    fs.writeFileSync(varFile, JSON.stringify(variables));
    const args = ['store', 'execute', '--store', store, '--query-file', queryFile, '--variable-file', varFile, '--allow-mutations', '--json'];
    const out = runCliWithRetry(args);
    const json = JSON.parse(out.slice(out.indexOf('{')));
    if (json.errors) throw new Error(JSON.stringify(json.errors));
    return json.data ?? json;
  }

  function close() {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  return { gql, close };
}
