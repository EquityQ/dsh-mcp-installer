/**
 * Unit tests for source parsing (`src/parse.ts`), URL hardening, shellSplit,
 * and `parse.*` localization completeness.
 *
 * Run with `npm test` (builds lib/ first, then runs this file with Node's test runner).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  catalogKeys,
  createTranslator,
  messageEntry,
  parseSourceText,
  parseUrlSource,
} from '../lib/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u;

const isParseKey = (key) => key.startsWith('parse.');

function parseKeys(outcome) {
  return outcome.warningDetails.map((detail) => detail.key);
}

async function withFetch(stub, run) {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  try {
    return await run();
  } finally {
    globalThis.fetch = original;
  }
}

const wasRateLimited = (outcome) =>
  outcome.warningDetails.some((detail) => detail.key === 'parse.tooManyRequests');

async function drainGates(gates, promise) {
  let settled = false;
  const track = promise.then(
    () => {
      settled = true;
    },
    () => {
      settled = true;
    },
  );
  for (let round = 0; round < 400 && !settled; round += 1) {
    await new Promise((tick) => setImmediate(tick));
    const gate = gates.shift();
    if (gate) gate();
  }
  assert.equal(settled, true, 'the fetch queue must drain, not hang');
  await track;
}

// ── structured formats ──────────────────────────────────────────────────────

const claudeDesktopJson = JSON.stringify(
  {
    mcpServers: {
      filesystem: {
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-filesystem', 'C:\\work'],
        env: { ALLOWED_DIRS: 'C:\\work' },
      },
      'remote-docs': {
        type: 'http',
        url: 'https://mcp.example.com/mcp',
        headers: { Authorization: 'Bearer ${DOCS_TOKEN}' },
      },
    },
  },
  null,
  2,
);

test('parses Claude Desktop / Claude Code JSON', () => {
  const outcome = parseSourceText(claudeDesktopJson);
  assert.equal(outcome.specs.length, 2);
  const filesystem = outcome.specs.find((spec) => spec.name === 'filesystem');
  assert.deepEqual(filesystem, {
    name: 'filesystem',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem', 'C:\\work'],
    env: { ALLOWED_DIRS: 'C:\\work' },
    source: 'paste',
  });
  const remote = outcome.specs.find((spec) => spec.name === 'remote-docs');
  assert.equal(remote.transport, 'streamable-http');
  assert.equal(remote.url, 'https://mcp.example.com/mcp');
  assert.deepEqual(remote.headers, { Authorization: 'Bearer ${DOCS_TOKEN}' });
});

test('parses VS Code style `servers` map', () => {
  const outcome = parseSourceText(
    JSON.stringify({
      servers: {
        fetch: { type: 'stdio', command: 'uvx', args: ['mcp-server-fetch'] },
      },
    }),
  );
  assert.equal(outcome.specs.length, 1);
  assert.equal(outcome.specs[0].name, 'fetch');
  assert.equal(outcome.specs[0].command, 'uvx');
});

test('parses a YAML configuration body', () => {
  const outcome = parseSourceText(`mcpServers:
  github:
    command: npx
    args: ["-y", "@modelcontextprotocol/server-github"]
    env:
      GITHUB_TOKEN: "\${GITHUB_TOKEN}"
`);
  assert.equal(outcome.specs.length, 1);
  assert.equal(outcome.specs[0].name, 'github');
  assert.deepEqual(outcome.specs[0].args, ['-y', '@modelcontextprotocol/server-github']);
  assert.equal(outcome.specs[0].env.GITHUB_TOKEN, '${GITHUB_TOKEN}');
});

test('parses Codex TOML [mcp_servers.<name>] tables', () => {
  const outcome = parseSourceText(`[mcp_servers.local-tools]
command = "npx"
args = ["-y", "@modelcontextprotocol/server-memory"]
env = { MEMORY_FILE = "C:\\\\work\\\\memory.json" }

[mcp_servers.remote]
url = "https://mcp.example.com/mcp"
http_headers = { Authorization = "Bearer token" }
`);
  assert.equal(outcome.specs.length, 2);
  const local = outcome.specs.find((spec) => spec.name === 'local-tools');
  assert.equal(local.transport, 'stdio');
  assert.deepEqual(local.args, ['-y', '@modelcontextprotocol/server-memory']);
  assert.equal(local.env.MEMORY_FILE, 'C:\\work\\memory.json');
  const remote = outcome.specs.find((spec) => spec.name === 'remote');
  assert.equal(remote.transport, 'streamable-http');
  assert.deepEqual(remote.headers, { Authorization: 'Bearer token' });
});

test('parses a TOML server named `__proto__` without changing object prototypes', () => {
  const outcome = parseSourceText(
    '[mcp_servers.__proto__]\ncommand = "node"\nenv = { "__proto__" = "polluted" }\n',
  );
  assert.equal(outcome.specs.length, 1);
  assert.equal(outcome.specs[0].name, '__proto__');
  assert.equal(outcome.specs[0].command, 'node');
  assert.equal(Object.getPrototypeOf(outcome.specs[0].env), Object.prototype);
  assert.equal(Object.hasOwn(outcome.specs[0].env, '__proto__'), true);
  assert.equal(outcome.specs[0].env.__proto__, 'polluted');
  assert.equal(({}).polluted, undefined);
});

test('parses Markdown by scanning fenced code blocks', () => {
  const markdown = `# MCP servers

Some prose that must not become a server.

\`\`\`json
{
  "mcpServers": {
    "filesystem": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem"] }
  }
}
\`\`\`

\`\`\`toml
[mcp_servers.memory]
command = "uvx"
args = ["mcp-server-memory"]
\`\`\`
`;
  const outcome = parseSourceText(markdown);
  assert.equal(outcome.source, 'markdown');
  assert.deepEqual(
    outcome.specs.map((spec) => spec.name).sort(),
    ['filesystem', 'memory'],
  );
});

test('parses untagged fenced code blocks containing Codex TOML', () => {
  const markdown = `\`\`\`
[mcp_servers.docs]
url = "https://mcp.example.com/mcp"
\`\`\`
`;
  const outcome = parseSourceText(markdown);
  assert.equal(outcome.source, 'markdown');
  assert.equal(outcome.specs.length, 1);
  assert.equal(outcome.specs[0].name, 'docs');
  assert.equal(outcome.specs[0].transport, 'streamable-http');
});

test('ignores out-of-range numeric HTML entities without crashing', () => {
  const outcome = parseSourceText('<html><pre>&#999999999;</pre></html>');
  assert.equal(outcome.specs.length, 0);
  assert.ok(outcome.warnings.some((warning) => warning.includes('未找到 MCP 配置')));
});

test('parses `claude mcp add` shell commands', () => {
  const markdown = `## Add the server

\`\`\`bash
claude mcp add --transport stdio --env API_KEY=sk-test my-server -- npx -y @acme/mcp-server
\`\`\`
`;
  const outcome = parseSourceText(markdown);
  assert.equal(outcome.specs.length, 1);
  assert.equal(outcome.specs[0].name, 'my-server');
  assert.equal(outcome.specs[0].command, 'npx');
  assert.deepEqual(outcome.specs[0].args, ['-y', '@acme/mcp-server']);
  assert.deepEqual(outcome.specs[0].env, { API_KEY: 'sk-test' });
});

test('parses `codex mcp add --url` shell commands', () => {
  const outcome = parseSourceText(`
    codex mcp add docs --url https://mcp.example.com/mcp
  `);
  assert.equal(outcome.specs.length, 1);
  assert.equal(outcome.specs[0].name, 'docs');
  assert.equal(outcome.specs[0].transport, 'streamable-http');
  assert.equal(outcome.specs[0].url, 'https://mcp.example.com/mcp');
});

test('reports a missing configuration instead of inventing servers', () => {
  const outcome = parseSourceText('Just some prose with no MCP data.');
  assert.equal(outcome.specs.length, 0);
  assert.ok(outcome.warnings.some((warning) => warning.includes('未找到 MCP 配置')));
});

test('parses single-spec objects that carry name + command', () => {
  const outcome = parseSourceText(
    JSON.stringify({ name: 'solo', command: 'node', args: ['server.mjs'] }),
  );
  assert.equal(outcome.specs.length, 1);
  assert.equal(outcome.specs[0].name, 'solo');
});

// ── warningDetails plumbing ────────────────────────────────────────────────

test('warningDetails mirrors warnings one-for-one, with stable keys', () => {
  const outcome = parseSourceText('Just some prose with no MCP data.');
  assert.equal(outcome.warningDetails.length, outcome.warnings.length);
  assert.deepEqual(
    outcome.warningDetails.map((detail) => detail.message),
    outcome.warnings,
    'detail.message must be the same localized text pushed into warnings',
  );
  const notFound = outcome.warningDetails.find((detail) => detail.key === 'parse.notFound');
  assert.ok(notFound, 'a failed parse must carry the parse.notFound key');
  assert.ok(notFound.params.checked.includes('JSON'), 'the note must list what was inspected');
  assert.ok(notFound.message.includes('未找到 MCP 配置'));
});

test('parseSourceText and parseUrlSource take an optional trailing translator', async () => {
  const zh = parseSourceText('no mcp here');
  const en = parseSourceText('no mcp here', createTranslator('en'));
  assert.notDeepEqual(zh.warnings, en.warnings, 'English must render different text');
  assert.match(en.warnings[0], /No MCP configuration was found/u);
  assert.doesNotMatch(en.warnings[0], HAN);
  assert.deepEqual(parseKeys(zh), parseKeys(en));
  assert.ok(zh.warnings[0].includes('未找到 MCP 配置'));

  const refused = await parseUrlSource('http://127.0.0.1/x', createTranslator('en'));
  assert.equal(refused.specs.length, 0);
  assert.ok(refused.warnings.some((warning) => /private|reserved/iu.test(warning)));
});

test('translator parameters are interpolated, not left as placeholders', () => {
  const markdown = `\`\`\`json
{"mcpServers":{"dup":{"command":"node"}}}
\`\`\`

\`\`\`json
{"mcpServers":{"dup":{"command":"node"}}}
\`\`\`
`;
  const outcome = parseSourceText(markdown);
  const detail = outcome.warningDetails.find((item) => item.key === 'parse.duplicateName');
  assert.ok(detail, 'a repeated server name must be reported');
  assert.equal(detail.params.name, 'dup');
  assert.ok(detail.message.includes('"dup"'), 'the name must be interpolated into the text');
  assert.doesNotMatch(detail.message, /\{name\}/u);
  assert.equal(outcome.specs.length, 1, 'only the first duplicate is kept');
});

// ── shellSplit: Windows paths and quoting ──────────────────────────────────

function cliSpec(line) {
  const outcome = parseSourceText(line);
  assert.equal(outcome.specs.length, 1, `expected one spec from: ${line}`);
  return outcome.specs[0];
}

test('shellSplit keeps backslashes in Windows paths', () => {
  const spec = cliSpec('claude mcp add fs -- npx -y server C:\\work\\bin');
  assert.deepEqual(spec.args, ['-y', 'server', 'C:\\work\\bin']);

  const trailing = cliSpec('claude mcp add fs -- npx C:\\work\\bin\\');
  assert.deepEqual(trailing.args, ['C:\\work\\bin\\']);

  const quoted = cliSpec("claude mcp add fs -- node 'C:\\work\\bin\\'");
  assert.deepEqual(quoted.args, ['C:\\work\\bin\\']);

  const unc = cliSpec("claude mcp add fs -- node '\\\\server\\share\\file.js'");
  assert.deepEqual(unc.args, ['\\\\server\\share\\file.js']);
});

test('a trailing backslash only continues a command when another line follows', () => {
  const continued = cliSpec('claude mcp add fs -- npx \\\n  -y server');
  assert.deepEqual(continued.args, ['-y', 'server']);
});

test('shellSplit still honours quotes and real escapes', () => {
  const quoted = cliSpec('claude mcp add fs -- node "C:\\Program Files\\tool.exe"');
  assert.deepEqual(quoted.args, ['C:\\Program Files\\tool.exe']);

  const single = cliSpec("claude mcp add fs -- node 'C:\\raw\\path'");
  assert.deepEqual(single.args, ['C:\\raw\\path'], 'single quotes are fully literal');

  const escapedSpace = cliSpec('claude mcp add fs -- node C:\\work\\my\\ tool');
  assert.deepEqual(escapedSpace.args, ['C:\\work\\my tool'], 'backslash-space still escapes');

  const escapedQuote = cliSpec('claude mcp add fs -- node "a\\"b"');
  assert.deepEqual(escapedQuote.args, ['a"b'], 'backslash-quote still escapes inside quotes');

  const literalBackslash = cliSpec('claude mcp add fs -- node "a\\nb"');
  assert.deepEqual(literalBackslash.args, ['a\\nb'], 'a non-escapable pair keeps its backslash');

  const documented = cliSpec(
    'claude mcp add --transport stdio --env API_KEY=sk-test my-server -- npx -y @acme/mcp-server',
  );
  assert.equal(documented.name, 'my-server');
  assert.equal(documented.command, 'npx');
  assert.deepEqual(documented.args, ['-y', '@acme/mcp-server']);
  assert.deepEqual(documented.env, { API_KEY: 'sk-test' });
});

test('shellSplit keeps empty quoted arguments without dropping neighbours', () => {
  const spec = cliSpec('claude mcp add fs -- node a "" b');
  assert.deepEqual(spec.args, ['a', '', 'b']);
});

// ── URL fetching: stream bounds, redirects, deadline, concurrency ──────────

test('bounds URL response reads and cancels the oversized stream', async () => {
  let canceled = false;
  const body = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(2 * 1024 * 1024 + 1).fill(32));
    },
    cancel() {
      canceled = true;
    },
  });
  await withFetch(
    async () => new Response(body, { headers: { 'content-type': 'text/plain' } }),
    async () => {
      const outcome = await parseUrlSource('https://93.184.216.34/config');
      assert.equal(outcome.source, 'web');
      assert.ok(outcome.warnings.some((warning) => warning.includes('已截断')));
      assert.ok(outcome.warningDetails.some((item) => item.key === 'parse.truncated'));
      assert.equal(canceled, true);
    },
  );
});

test('rejects private URL targets before fetching', async () => {
  let called = false;
  await withFetch(
    async () => {
      called = true;
      return new Response('unexpected');
    },
    async () => {
      const outcome = await parseUrlSource('http://127.0.0.1:8080/config');
      assert.equal(outcome.specs.length, 0);
      assert.ok(outcome.warnings.some((warning) => warning.includes('目标地址属于')));
      assert.equal(called, false);
      const mapped = await parseUrlSource('http://[::ffff:127.0.0.1]:8080/config');
      assert.equal(mapped.specs.length, 0);
      assert.ok(mapped.warnings.some((warning) => warning.includes('目标地址属于')));
    },
  );
});

test('validates redirect targets instead of following into private networks', async () => {
  const requested = [];
  await withFetch(
    async (url) => {
      requested.push(String(url));
      return new Response(null, { status: 302, headers: { location: 'http://10.0.0.5/config' } });
    },
    async () => {
      const outcome = await parseUrlSource('https://93.184.216.34/config');
      assert.equal(outcome.specs.length, 0);
      assert.ok(outcome.warnings.some((warning) => warning.includes('重定向目标不允许')));
      assert.ok(outcome.warnings.some((warning) => warning.includes('目标地址属于')));
      assert.deepEqual(requested, ['https://93.184.216.34/config']);
    },
  );
});

test('the whole redirect chain shares one deadline instead of per-hop timeouts', async () => {
  const signals = [];
  await withFetch(
    async (url, init) => {
      signals.push(init?.signal);
      return new Response(null, {
        status: 302,
        headers: { location: `https://93.184.216.34/hop-${signals.length}` },
      });
    },
    async () => {
      const outcome = await parseUrlSource('https://93.184.216.34/config');
      assert.equal(outcome.specs.length, 0);
      assert.ok(
        outcome.warnings.some((warning) => warning.includes('重定向次数超过上限')),
        'the redirect cap must trip before the deadline',
      );
    },
  );
  assert.equal(signals.length, 6, 'expected the initial request plus five redirect hops');
  assert.ok(
    signals.every((signal) => signal instanceof AbortSignal),
    'every hop must carry an abort signal so the shared deadline can fire',
  );
});

test('IP-literal targets skip the DNS re-check and still fetch exactly once', async () => {
  const requested = [];
  await withFetch(
    async (url) => {
      requested.push(String(url));
      return new Response('{"mcpServers":{"a":{"command":"node"}}}', {
        headers: { 'content-type': 'application/json' },
      });
    },
    async () => {
      const outcome = await parseUrlSource('https://93.184.216.34/config');
      assert.equal(outcome.source, 'web');
      assert.equal(outcome.specs.length, 1);
      assert.equal(outcome.specs[0].source, 'web');
    },
  );
  assert.deepEqual(requested, ['https://93.184.216.34/config']);
});

test('the user-agent follows the packaged version and is sent on every hop', async () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const agents = [];
  await withFetch(
    async (url, init) => {
      agents.push(init?.headers?.['user-agent']);
      return new Response('nothing here', { headers: { 'content-type': 'text/plain' } });
    },
    async () => {
      await parseUrlSource('https://93.184.216.34/config');
    },
  );
  assert.equal(agents.length, 1);
  assert.equal(agents[0], `dsh-mcp-installer/${pkg.version}`);
});

test('the fetch limiter is queue-based and never exceeds two concurrent fetches', async () => {
  let concurrent = 0;
  let peak = 0;
  const gates = [];
  await withFetch(
    async () => {
      concurrent += 1;
      peak = Math.max(peak, concurrent);
      await new Promise((resolveGate) => gates.push(resolveGate));
      concurrent -= 1;
      return new Response('nothing here', { headers: { 'content-type': 'text/plain' } });
    },
    async () => {
      const calls = Array.from({ length: 6 }, () => parseUrlSource('https://93.184.216.34/config'));
      await drainGates(gates, Promise.all(calls));
      const outcomes = await Promise.all(calls);
      assert.equal(outcomes.length, 6);
      assert.ok(peak <= 2, `at most 2 fetches may run at once, saw ${peak}`);
      assert.equal(
        outcomes.filter(wasRateLimited).length,
        0,
        'queued callers must be admitted, not refused',
      );
    },
  );
  assert.equal(concurrent, 0, 'every slot must be released');
});

test('an overflowing fetch queue returns a readable note instead of hanging', async () => {
  const gates = [];
  await withFetch(
    async () => {
      await new Promise((resolveGate) => gates.push(resolveGate));
      return new Response('nothing here', { headers: { 'content-type': 'text/plain' } });
    },
    async () => {
      const calls = Array.from({ length: 11 }, () => parseUrlSource('https://93.184.216.34/config'));
      const refused = await calls[10];
      assert.equal(refused.specs.length, 0);
      assert.equal(wasRateLimited(refused), true, 'an overflowing queue must say so');
      assert.ok(
        refused.warnings.some((warning) => warning.includes('请求过于频繁')),
        'the refusal must be readable in Chinese',
      );

      await drainGates(gates, Promise.all(calls.slice(0, 10)));
      const admitted = await Promise.all(calls.slice(0, 10));
      assert.equal(
        admitted.filter(wasRateLimited).length,
        0,
        'admitted callers must not be refused',
      );
    },
  );
});

// ── unrepresentable VS Code / Codex fields ─────────────────────────────────

test('VS Code `inputs` are reported but do not block parsing', () => {
  const outcome = parseSourceText(
    JSON.stringify(
      {
        inputs: [{ id: 'token', type: 'promptString', description: 'API token' }],
        servers: {
          docs: {
            type: 'http',
            url: 'https://mcp.example.com/mcp',
            headers: { Authorization: '${input:token}' },
          },
        },
      },
      null,
      2,
    ),
  );
  assert.equal(outcome.specs.length, 1, 'the spec must still parse');
  const detail = outcome.warningDetails.find((item) => item.key === 'parse.vscodeInputs');
  assert.ok(detail, 'inputs must be reported');
  assert.ok(detail.message.includes('token'), 'the referenced input id must be listed');
});

test('a declared-but-unreferenced VS Code `inputs` block is still reported', () => {
  const outcome = parseSourceText(
    JSON.stringify({
      inputs: [{ id: 'token', type: 'promptString' }],
      servers: { docs: { command: 'npx', args: ['-y', 'server'] } },
    }),
  );
  assert.equal(outcome.specs.length, 1);
  assert.equal(
    parseKeys(outcome).includes('parse.vscodeInputsDeclared'),
    true,
    'an inputs block must never be silently ignored',
  );
});

test('VS Code ${...} variables are reported with their names', () => {
  const outcome = parseSourceText(
    JSON.stringify({
      servers: {
        fs: {
          type: 'stdio',
          command: 'node',
          args: ['${workspaceFolder}/server.js'],
          env: { HOME_DIR: '${env:HOME}', ROOT: '${workspaceFolderBasename}' },
        },
      },
    }),
  );
  assert.equal(outcome.specs.length, 1);
  const detail = outcome.warningDetails.find((item) => item.key === 'parse.vscodeVariables');
  assert.ok(detail, 'VS Code variables must be reported');
  for (const variable of ['${workspaceFolder}', '${env:HOME}', '${workspaceFolderBasename}']) {
    assert.ok(detail.message.includes(variable), `${variable} must appear in the note`);
  }
});

test('Codex env_file is reported so the user can add env by hand', () => {
  const outcome = parseSourceText('[mcp_servers.docs]\ncommand = "npx"\nenv_file = ".env.local"\n');
  assert.equal(outcome.specs.length, 1);
  const detail = outcome.warningDetails.find((item) => item.key === 'parse.envFileUnsupported');
  assert.ok(detail, 'env_file must be reported');
  assert.equal(detail.params.file, '.env.local');
  assert.equal(detail.params.name, 'docs');
});

test('unrepresentable-field hints stay quiet on plain configurations', () => {
  const outcome = parseSourceText(
    JSON.stringify({ mcpServers: { fs: { command: 'npx', args: ['-y', 'server'] } } }),
  );
  assert.equal(outcome.specs.length, 1);
  assert.deepEqual(outcome.warnings, [], 'a clean config must produce no notes');
  assert.deepEqual(outcome.warningDetails, []);
});

// ── catalog completeness ───────────────────────────────────────────────────

test('every parse.* catalog key is complete in both languages', () => {
  const keys = catalogKeys().filter(isParseKey);
  assert.ok(keys.length > 0, 'the parse catalog must not be empty');
  for (const key of keys) {
    const entry = messageEntry(key);
    assert.ok(entry, `${key} is missing`);
    assert.notEqual(entry.zh.trim(), '', `${key} needs zh`);
    assert.notEqual(entry.en.trim(), '', `${key} needs en`);
    assert.doesNotMatch(entry.en, HAN, `${key}'s English text must not contain Chinese`);
    assert.notEqual(entry.zh, entry.en, `${key} looks untranslated`);
  }
});

test('the notes a failed parse reports are all real catalog keys', () => {
  const deepInlineTable = '{a='.repeat(5000) + '1' + '}'.repeat(5000);
  const sources = [
    '',
    'no mcp here',
    '```json\n{bad json\n```',
    '```toml\n[mcp_servers.x]\nenv = ' + deepInlineTable + '\n```',
    '```yaml\nmcpServers: [\n```',
    'claude mcp add\n',
    'claude mcp add --transport\n',
    'claude mcp add ok\n',
    'claude mcp add-json bad {oops\n',
    'claude mcp add ok --bearer-token-env-var TOKEN -- node main.js\n',
    'claude mcp add --env novalue ok -- node main.js\n',
    '```json\n{"mcpServers":{"dup":{"command":"node"}}}\n```\n\n```json\n{"mcpServers":{"dup":{"command":"node"}}}\n```\n',
    JSON.stringify({ mcpServers: {} }),
    JSON.stringify({ servers: {} }),
    JSON.stringify({ mcpServers: { 'bad name!': { command: 'node' } } }),
    JSON.stringify({ mcpServers: { ok: { args: ['x'] } } }),
    JSON.stringify({
      mcpServers: { ok: { command: 'node c:\\a b', cwd: '/tmp', autoApprove: [] } },
    }),
    JSON.stringify({ mcpServers: { ok: { command: 'node', transport: 'pigeon' } } }),
    JSON.stringify({ mcpServers: { ok: { command: 'node', env: 'A=1\nB' } } }),
    JSON.stringify({ mcpServers: { ok: { command: 'node', env: ['no-pair'] } } }),
    JSON.stringify({ mcpServers: { ok: { command: 'node', env: { A: { deep: 1 } } } } }),
    JSON.stringify({ mcpServers: { ok: { command: 'node', env: 5 } } }),
    JSON.stringify({ mcpServers: { ok: { command: 'node', args: [{ a: 1 }] } } }),
    JSON.stringify({ mcpServers: { ok: { command: 'node', args: 'a b' } } }),
    JSON.stringify({ mcpServers: { ok: { command: 'node', args: 5 } } }),
    '[mcp_servers.docs]\ncommand = "npx"\nenv_file = ".env"\n',
    JSON.stringify({ servers: { a: { command: 'node', args: ['${workspaceFolder}/x'] } } }),
    JSON.stringify({ inputs: [{ id: 't' }], servers: { a: { command: 'node' } } }),
    JSON.stringify({
      servers: { a: { command: 'node', env: { T: '${input:tok}' } } },
      inputs: [{ id: 'tok' }],
    }),
  ];

  const emitted = new Set();
  for (const source of sources) {
    const outcome = parseSourceText(source);
    assert.equal(outcome.warningDetails.length, outcome.warnings.length);
    for (const key of parseKeys(outcome)) emitted.add(key);
  }

  const expected = [
    'parse.notFound',
    'parse.emptyInput',
    'parse.duplicateName',
    'parse.blockInvalidJson',
    'parse.blockInvalidYaml',
    'parse.blockInvalidToml',
    'parse.emptyContainer',
    'parse.argsUnsupported',
    'parse.argsSerialized',
    'parse.argsSplit',
    'parse.mapUnsupported',
    'parse.mapNoPairs',
    'parse.mapValueSerialized',
    'parse.unknownTransport',
    'parse.nameSanitized',
    'parse.commandSplit',
    'parse.cwdIgnored',
    'parse.autoApproveIgnored',
    'parse.cliMissingName',
    'parse.cliNoTarget',
    'parse.envFileUnsupported',
    'parse.vscodeVariables',
  ];
  const missing = expected.filter((key) => !emitted.has(key));
  assert.deepEqual(missing, [], 'these notes were never produced by the corpus');

  for (const key of emitted) {
    assert.ok(isParseKey(key), `${key} must live in the parse namespace`);
    const entry = messageEntry(key);
    assert.ok(entry, `${key} is missing from the catalog`);
    assert.notEqual(entry.zh.trim(), '', `${key} needs Chinese text`);
    assert.notEqual(entry.en.trim(), '', `${key} needs English text`);
  }
});

test('parse: multiline TOML arrays, inline tables, and triple-quoted strings', () => {
  const toml = `
[mcp_servers.fs]
command = "npx"
args = [
  "-y", # trailing comment inside multiline array
  "@modelcontextprotocol/server-filesystem",
  ".",
]
env = {
  ROOT_DIR = '''
C:\\work\\mcp
line2
''',
  GREETING = """
hello \\
world"""
}
`;
  const result = parseSourceText(toml);
  assert.equal(result.specs.length, 1);
  assert.deepEqual(result.specs[0], {
    name: 'fs',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
    env: {
      ROOT_DIR: 'C:\\work\\mcp\nline2\n',
      GREETING: 'hello world',
    },
    source: 'paste',
  });
});

test('parse: DSH cordis.patch.yml paste preserves !!js expressions', () => {
  const patch = `
- insert:
    - id: mcp-github
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: github
        transport: stdio
        command: npx
        args:
          - -y
          - "@modelcontextprotocol/server-github"
        env:
          GITHUB_TOKEN: !!js process.env.GITHUB_TOKEN
`;
  const result = parseSourceText(patch);
  assert.equal(result.specs.length, 1);
  assert.deepEqual(result.specs[0], {
    name: 'github',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-github'],
    env: { GITHUB_TOKEN: '!!js process.env.GITHUB_TOKEN' },
    source: 'paste',
  });
});

test('parse: Zed context_servers object and nested command.path shape', () => {
  const zed = JSON.stringify({
    context_servers: {
      postgres: {
        command: {
          path: 'npx',
          args: ['-y', '@modelcontextprotocol/server-postgres'],
          env: { DATABASE_URL: 'postgresql://localhost/db' },
        },
        settings: {},
      },
      docs: {
        url: 'https://docs.example.com/mcp',
      },
    },
  });
  const result = parseSourceText(zed);
  assert.equal(result.specs.length, 2);
  assert.deepEqual(result.specs[0], {
    name: 'postgres',
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-postgres'],
    env: { DATABASE_URL: 'postgresql://localhost/db' },
    source: 'paste',
  });
  assert.equal(result.specs[1].url, 'https://docs.example.com/mcp');
});
