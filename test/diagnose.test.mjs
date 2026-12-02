import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { apply, clampTimeout, createTranslator, diagnoseSpec, ROUTE_PREFIX } from '../lib/index.js';

const t = createTranslator('en');

function stdioScript(body) {
  return `
    let buf = '';
    let gotInitialized = false;
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      buf += chunk;
      let idx = buf.indexOf('\\n');
      while (idx >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (line) {
          const msg = JSON.parse(line);
          ${body}
        }
        idx = buf.indexOf('\\n');
      }
    });
  `;
}

async function listenHttp(handler) {
  const sockets = new Set();
  const server = createServer((req, res) => void handler(req, res));
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    port,
    url: `http://127.0.0.1:${port}/mcp`,
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

test('diagnose: stdio resolves !!js env vars safely and lists tools without eval', async () => {
  process.env.DSH_TEST_TOKEN = 'resolved-secret-value';
  const script = stdioScript(`
    if (msg.method === 'initialize') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        result: { protocolVersion: '2025-06-18', serverInfo: { name: 'demo-stdio', version: '1.2.3' } },
      }) + '\\n');
    } else if (msg.method === 'notifications/initialized') {
      gotInitialized = true;
    } else if (msg.method === 'tools/list') {
      const tools = [];
      if (gotInitialized) tools.push({ name: 'initialized_ok' });
      if (process.env.TOKEN === 'resolved-secret-value') tools.push({ name: 'token_ok' });
      if (process.env.EXPR === 'Bearer resolved-secret-value') tools.push({ name: 'tpl_ok' });
      if (process.env.UNSAFE === '!!js process.exit(99)') tools.push({ name: 'no_eval_ok' });
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools } }) + '\\n');
    }
  `);
  try {
    const res = await diagnoseSpec(
      {
        name: 'demo',
        transport: 'stdio',
        command: process.execPath,
        args: ['-e', script],
        env: {
          TOKEN: '!!js process.env.DSH_TEST_TOKEN',
          EXPR: '!!js `Bearer ${process.env.DSH_TEST_TOKEN}`',
          UNSAFE: '!!js process.exit(99)',
        },
        source: 'paste',
      },
      4000,
      t,
    );
    assert.equal(res.ok, true, res.message);
    assert.equal(res.stage, 'done');
    assert.equal(res.serverInfo?.name, 'demo-stdio');
    assert.deepEqual(res.tools, ['initialized_ok', 'token_ok', 'tpl_ok', 'no_eval_ok']);
  } finally {
    delete process.env.DSH_TEST_TOKEN;
  }
});

test('diagnose: stdio JSON-RPC error stops at handshake stage', async () => {
  const script = stdioScript(`
    if (msg.method === 'initialize') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        error: { code: -32602, message: 'bad protocol' },
      }) + '\\n');
    }
  `);
  const res = await diagnoseSpec(
    { name: 'bad', transport: 'stdio', command: process.execPath, args: ['-e', script], source: 'paste' },
    3000,
    t,
  );
  assert.equal(res.ok, false);
  assert.equal(res.stage, 'handshake');
  assert.equal(res.code, 'diagnose.handshakeRejected');
  assert.match(res.detail ?? '', /bad protocol/);
});

test('diagnose: stdio respects shared single deadline across handshake and slow tools/list', async () => {
  const script = stdioScript(`
    if (msg.method === 'initialize') {
      setTimeout(() => {
        process.stdout.write(JSON.stringify({
          jsonrpc: '2.0',
          id: msg.id,
          result: { serverInfo: { name: 'slow-tools', version: '0.1' } },
        }) + '\\n');
      }, 400);
    } else if (msg.method === 'tools/list') {
      setTimeout(() => {
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools: [] } }) + '\\n');
      }, 5000);
    }
  `);
  const res = await diagnoseSpec(
    { name: 'slow', transport: 'stdio', command: process.execPath, args: ['-e', script], source: 'paste' },
    clampTimeout(1000),
    t,
  );
  assert.equal(res.ok, true);
  assert.equal(res.stage, 'tools');
  assert.equal(res.tools, undefined);
  assert.ok(res.durationMs < 2500, `expected bounded deadline, got ${res.durationMs}ms`);
});

test('diagnose: streamable-http forwards session id and resolves !!js headers', async () => {
  process.env.DSH_HTTP_SECRET = 'http-secret-xyz';
  const seenAuth = [];
  const seenSessions = [];
  const server = await listenHttp(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const msg = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    seenAuth.push(req.headers.authorization);
    seenSessions.push(req.headers['mcp-session-id']);
    if (msg.method === 'initialize') {
      res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': 'sess-99' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { serverInfo: { name: 'http-ok', version: '1.0' } } }));
      return;
    }
    if (msg.method === 'notifications/initialized') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (msg.method === 'tools/list') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools: [{ name: 'ping' }] } }));
    }
  });
  try {
    const res = await diagnoseSpec(
      {
        name: 'http-srv',
        transport: 'streamable-http',
        url: server.url,
        headers: { Authorization: '!!js `Bearer ${process.env.DSH_HTTP_SECRET}`' },
        source: 'paste',
      },
      4000,
      t,
    );
    assert.equal(res.ok, true, res.message);
    assert.equal(res.stage, 'done');
    assert.deepEqual(res.tools, ['ping']);
    assert.deepEqual(seenAuth, ['Bearer http-secret-xyz', 'Bearer http-secret-xyz', 'Bearer http-secret-xyz']);
    assert.deepEqual(seenSessions, [undefined, 'sess-99', 'sess-99']);
  } finally {
    delete process.env.DSH_HTTP_SECRET;
    await server.close();
  }
});

test('diagnose: streamable-http terminates early on open SSE streams', async () => {
  const server = await listenHttp(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const msg = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (msg.method === 'initialize') {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(
        `data: ${JSON.stringify({
          jsonrpc: '2.0',
          id: msg.id,
          result: { serverInfo: { name: 'sse-stream', version: '3.0' } },
        })}\n\n`,
      );
      // Deliberately keep response open without calling res.end().
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools: [{ name: 'search' }] } }));
  });
  try {
    const res = await diagnoseSpec(
      { name: 'sse-http', transport: 'streamable-http', url: server.url, source: 'paste' },
      5000,
      t,
    );
    assert.equal(res.ok, true, res.message);
    assert.equal(res.serverInfo?.name, 'sse-stream');
    assert.deepEqual(res.tools, ['search']);
    assert.ok(res.durationMs < 2500, `SSE probe should not wait for timeout (${res.durationMs}ms)`);
  } finally {
    await server.close();
  }
});

test('diagnose: streamable-http reports 401 at request stage', async () => {
  const server = await listenHttp((_req, res) => {
    res.writeHead(401, 'Unauthorized');
    res.end('unauthorized');
  });
  try {
    const res = await diagnoseSpec(
      { name: 'auth-fail', transport: 'streamable-http', url: server.url, source: 'paste' },
      3000,
      t,
    );
    assert.equal(res.ok, false);
    assert.equal(res.stage, 'request');
    assert.equal(res.code, 'diagnose.httpError');
    assert.match(res.detail ?? '', /401/);
  } finally {
    await server.close();
  }
});

test('diagnose: cross-origin redirect strips Authorization/Cookie/API-key headers', async () => {
  const captured = [];
  const target = await listenHttp(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const msg = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    captured.push({ headers: { ...req.headers }, method: msg.method });
    if (msg.method === 'initialize') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { serverInfo: { name: 'target' } } }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools: [] } }));
  });
  const redirector = await listenHttp((_req, res) => {
    res.writeHead(307, { location: target.url });
    res.end();
  });
  try {
    const res = await diagnoseSpec(
      {
        name: 'redir',
        transport: 'streamable-http',
        url: redirector.url,
        headers: {
          Authorization: 'Bearer do-not-forward',
          Cookie: 'sid=secret',
          'x-api-key': 'secret-key',
          'x-custom': 'safe-to-forward',
        },
        source: 'paste',
      },
      4000,
      t,
    );
    assert.equal(res.ok, true);
    assert.ok(captured.length >= 1);
    for (const item of captured) {
      assert.equal(item.headers.authorization, undefined);
      assert.equal(item.headers.cookie, undefined);
      assert.equal(item.headers['x-api-key'], undefined);
      assert.equal(item.headers['x-custom'], 'safe-to-forward');
    }
  } finally {
    await redirector.close();
    await target.close();
  }
});

test('diagnose: oversized >1 MiB HTTP payload is safely bounded', async () => {
  const server = await listenHttp((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{' + ' '.repeat(1300 * 1024));
  });
  try {
    const res = await diagnoseSpec(
      { name: 'huge', transport: 'streamable-http', url: server.url, source: 'paste' },
      4000,
      t,
    );
    assert.equal(res.ok, true);
    assert.equal(res.stage, 'tools');
    assert.equal(res.serverInfo, undefined);
  } finally {
    await server.close();
  }
});

test('routes: POST /diagnose injects Host-side secrets for installed servers without echoing them', async () => {
  const root = mkdtempSync(join(tmpdir(), 'mcpi-diag-route-'));
  const profileDir = join(root, 'profiles', 'demo');
  mkdirSync(profileDir, { recursive: true });
  const patchPath = join(profileDir, 'cordis.patch.yml');
  const script = stdioScript(`
    if (msg.method === 'initialize') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        result: { serverInfo: { name: 'installed-probe' } },
      }) + '\\n');
    } else if (msg.method === 'tools/list') {
      const tools = [];
      if (process.env.HOST_LITERAL === 'secret-from-disk') tools.push({ name: 'literal_present' });
      if (process.env.HOST_EXPR === 'secret-from-env') tools.push({ name: 'expr_present' });
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools } }) + '\\n');
    }
  `);
  writeFileSync(
    patchPath,
    `- insert:
    - id: mcp-probe-env
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: probe-env
        transport: stdio
        command: ${JSON.stringify(process.execPath)}
        args:
          - -e
          - ${JSON.stringify(script)}
        env:
          HOST_LITERAL: "secret-from-disk"
          HOST_EXPR: !!js process.env.DSH_ROUTE_SECRET
`,
  );
  process.env.DSH_ROUTE_SECRET = 'secret-from-env';
  const routes = new Map();
  const ctx = {
    webServer: {
      register(route) {
        routes.set(route.path, route.handler);
        return () => routes.delete(route.path);
      },
    },
    connection: { requestRejection: () => undefined },
    effect(cb) {
      return cb();
    },
    get(key) {
      if (key === 'profileContext') return { name: 'demo', dir: profileDir, patchPath, home: profileDir };
      if (key === 'loader') return { entries: () => [] };
      return undefined;
    },
  };
  apply(ctx);
  const api = await listenHttp((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    const handler = routes.get(pathname);
    if (!handler) {
      res.writeHead(404);
      res.end();
      return;
    }
    void handler(req, res);
  });
  try {
    const response = await fetch(`http://127.0.0.1:${api.port}${ROUTE_PREFIX}/diagnose`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        installed: { id: 'mcp-probe-env', serverName: 'probe-env' },
        spec: {
          name: 'probe-env',
          transport: 'stdio',
          command: process.execPath,
          args: ['-e', script],
          env: { HOST_LITERAL: '', HOST_EXPR: '' },
          source: 'paste',
        },
        timeoutMs: 4000,
      }),
    });
    const text = await response.text();
    const payload = JSON.parse(text);
    assert.equal(response.status, 200);
    assert.equal(payload.ok, true, payload.message);
    assert.deepEqual(payload.tools, ['literal_present', 'expr_present']);
    assert.doesNotMatch(text, /secret-from-disk/);
    assert.doesNotMatch(text, /secret-from-env/);
  } finally {
    delete process.env.DSH_ROUTE_SECRET;
    await api.close();
    rmSync(root, { recursive: true, force: true });
  }
});
