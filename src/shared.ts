/**
 * Pure utilities shared by both the Host and Client halves.
 *
 * Must stay free of Node built-ins (`node:*`) and React imports so the
 * browser Client bundle can import from it without pulling Node polyfills.
 */
import type { McpServerSpec } from './types.js';

/** DSH server-name grammar: 1–32 ASCII word/hyphen characters. */
export const SERVER_NAME_RE = /^[A-Za-z0-9_-]{1,32}$/;

/** Prefix marking an env/header value that must be written as a `!!js` expression. */
export const JS_EXPRESSION_PREFIX = '!!js ';

/** Key names that indicate an env/header entry holds a credential. */
export const CREDENTIAL_KEY_RE = /(?:key|token|secret|password|passwd|credential|auth)/iu;

/** Well-known provider credential prefixes; long enough to rule out prose. */
export const SECRET_VALUE_PATTERNS: readonly RegExp[] = [
  /^sk-(?:ant-|proj-|live-)?[A-Za-z0-9_-]{16,}$/,
  /^(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}$/,
  /^github_pat_[A-Za-z0-9_]{20,}$/,
  /^xox[baprs]-[A-Za-z0-9-]{10,}$/,
  /^(?:AKIA|ASIA)[A-Z0-9]{16}$/,
  /^ey[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/,
  /^Bearer\s+[A-Za-z0-9._~+/=-]{20,}$/i,
];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Define an own enumerable property so `__proto__` never mutates a prototype. */
export function setOwnValue<T>(record: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(record, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}

/** Shannon entropy in bits per character. */
export function shannonEntropy(value: string): number {
  if (value === '') return 0;
  const counts = new Map<string, number>();
  for (const char of value) counts.set(char, (counts.get(char) ?? 0) + 1);
  let entropy = 0;
  for (const count of counts.values()) {
    const probability = count / value.length;
    entropy -= probability * Math.log2(probability);
  }
  return entropy;
}

/**
 * A long, high-entropy string: length ≥ 32, at least two character classes and
 * ≥ 3.5 bits/char. URLs and Windows paths are excluded so ordinary configuration
 * values are not reported as credentials.
 */
export function looksLikeRandomToken(value: string): boolean {
  if (value.length < 32) return false;
  if (/\s/.test(value)) return false;
  if (/:\/\//.test(value) || /^[A-Za-z]:[\\/]/.test(value) || value.includes('\\')) return false;
  let classes = 0;
  if (/[a-z]/.test(value)) classes += 1;
  if (/[A-Z]/.test(value)) classes += 1;
  if (/[0-9]/.test(value)) classes += 1;
  if (classes < 2) return false;
  return shannonEntropy(value) >= 3.5;
}

/** Does this env/header value look like a live credential rather than a literal? */
export function looksLikeSecretValue(value: string): boolean {
  if (value === '') return false;
  for (const pattern of SECRET_VALUE_PATTERNS) {
    if (pattern.test(value)) return true;
  }
  return looksLikeRandomToken(value);
}

/** A whole-value `${VAR}`, `$env:VAR`, `%VAR%` or `<...>` placeholder safe to export. */
export function isExactPlaceholder(value: string): boolean {
  const trimmed = value.trim();
  return (
    /^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/u.test(trimmed) ||
    /^\$env:[A-Za-z_][A-Za-z0-9_]*$/iu.test(trimmed) ||
    /^%[A-Za-z_][A-Za-z0-9_]*%$/u.test(trimmed) ||
    /^<[^<>]*>$/u.test(trimmed)
  );
}

/** Does this env/header value still hold a placeholder instead of a real value? */
export function looksLikePlaceholder(value: string): boolean {
  const text = value.trim();
  if (text === '') return false;
  // Shell / PowerShell / cmd / VS Code expansions.
  if (/\$\{[A-Za-z_][A-Za-z0-9_.-]*\}/.test(text)) return true;
  if (/\$env:[A-Za-z_][A-Za-z0-9_]*/i.test(text)) return true;
  if (/^%[A-Za-z_][A-Za-z0-9_]*%$/.test(text)) return true;
  // A bare `$VAR` reference is just as unresolved as `${VAR}`.
  if (/(?:^|[^\\])\$[A-Za-z_][A-Za-z0-9_]*$/.test(text)) return true;
  // Documentation placeholders.
  if (/^<[^<>]{2,}>$/.test(text)) return true;
  const lower = text.toLowerCase();
  if (/^(?:your|my)[_-][a-z0-9_-]+$/.test(lower)) return true;
  if (/^replace[-_ ]?me$/.test(lower)) return true;
  if (/^change[-_ ]?me$/.test(lower)) return true;
  if (/^x{3,}$/.test(lower)) return true;
  if (lower === 'todo' || lower === 'tbd' || lower === 'placeholder') return true;
  return false;
}

// ── !!js env-expression helpers (shared by Host & Client) ──────────────────

const EMBEDDED_PLACEHOLDER_RE = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/gu;

/** True when the value already is a `!!js` expression. */
export function isJsExpression(value: string): boolean {
  return value.startsWith(JS_EXPRESSION_PREFIX);
}

/**
 * Extract the variable name when the *whole* value is a placeholder:
 * `${TOKEN}`, `$env:TOKEN` or `%TOKEN%`. Returns `undefined` otherwise.
 */
export function placeholderVariable(value: string): string | undefined {
  const trimmed = value.trim();
  const patterns = [
    /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/u,
    /^\$env:([A-Za-z_][A-Za-z0-9_]*)$/iu,
    /^%([A-Za-z_][A-Za-z0-9_]*)%$/u,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(trimmed);
    if (match) return match[1];
  }
  return undefined;
}

/** True when the value embeds at least one `${VAR}` placeholder. */
export function hasPlaceholder(value: string): boolean {
  return placeholderVariable(value) !== undefined || hasEmbeddedPlaceholder(value);
}

function hasEmbeddedPlaceholder(value: string): boolean {
  EMBEDDED_PLACEHOLDER_RE.lastIndex = 0;
  return EMBEDDED_PLACEHOLDER_RE.test(value);
}

/**
 * Derive a legal environment-variable name from an env/header key.
 *
 * `Authorization` → `AUTHORIZATION`, `x-api-key` → `X_API_KEY`,
 * `1password` → `ENV_1PASSWORD`.
 */
export function environmentVariableName(source: string): string {
  const cleaned = source
    .trim()
    .replace(/[^A-Za-z0-9_]+/gu, '_')
    .replace(/^_+|_+$/gu, '')
    .toUpperCase();
  if (cleaned === '') return 'MCP_SECRET';
  return /^[0-9]/.test(cleaned) ? `ENV_${cleaned}` : cleaned;
}

function escapeTemplateLiteral(text: string): string {
  return text.replace(/\\/gu, '\\\\').replace(/`/gu, '\\`');
}

/**
 * Convert one env/header value into a `!!js` expression.
 *
 *  - `${TOKEN}` / `$env:TOKEN` / `%TOKEN%` → `!!js process.env.TOKEN`
 *  - `Bearer ${TOKEN}` → ``!!js `Bearer ${process.env.TOKEN}` ``
 *  - any literal (`sk-…`, `replace-me`) → `!!js process.env.<KEY_DERIVED_NAME>`
 *  - an existing `!!js` expression is returned unchanged
 */
export function toEnvironmentExpression(value: string, key: string): string {
  if (isJsExpression(value)) return value;
  const exact = placeholderVariable(value);
  if (exact) return `${JS_EXPRESSION_PREFIX}process.env.${exact}`;

  if (hasEmbeddedPlaceholder(value)) {
    let out = '';
    let last = 0;
    EMBEDDED_PLACEHOLDER_RE.lastIndex = 0;
    for (const match of value.matchAll(EMBEDDED_PLACEHOLDER_RE)) {
      const index = match.index ?? 0;
      out += escapeTemplateLiteral(value.slice(last, index));
      out += `\${process.env.${match[1]}}`;
      last = index + match[0].length;
    }
    out += escapeTemplateLiteral(value.slice(last));
    return `${JS_EXPRESSION_PREFIX}\`${out}\``;
  }

  return `${JS_EXPRESSION_PREFIX}process.env.${environmentVariableName(key)}`;
}

/** True when the one-click conversion would change the value. */
export function canConvertToExpression(value: string): boolean {
  return !isJsExpression(value);
}

/**
 * Resolve safe `!!js` environment expressions without `eval`:
 *   - `!!js process.env.VAR`
 *   - ``!!js `...${process.env.VAR}...` ``
 *
 * Arbitrary JS expressions are left untouched rather than evaluated.
 */
export function resolveJsEnvValue(
  value: string,
  env: Record<string, string | undefined>,
): string {
  if (!value.startsWith(JS_EXPRESSION_PREFIX)) return value;
  const expr = value.slice(JS_EXPRESSION_PREFIX.length).trim();
  const direct = /^process\.env\.([A-Za-z_][A-Za-z0-9_]*)$/u.exec(expr);
  if (direct) return env[direct[1]] ?? '';

  if (expr.length >= 2 && expr.startsWith('`') && expr.endsWith('`')) {
    const inner = expr.slice(1, -1);
    let out = '';
    for (let index = 0; index < inner.length; index += 1) {
      const char = inner[index];
      if (char === '`') return value;
      if (char === '\\') {
        const next = inner[index + 1];
        if (next === undefined) return value;
        if (next === 'n') out += '\n';
        else if (next === 'r') out += '\r';
        else if (next === 't') out += '\t';
        else out += next;
        index += 1;
        continue;
      }
      if (char === '$' && inner[index + 1] === '{') {
        const close = inner.indexOf('}', index + 2);
        if (close < 0) return value;
        const body = inner.slice(index + 2, close);
        const match = /^process\.env\.([A-Za-z_][A-Za-z0-9_]*)$/u.exec(body);
        if (!match) return value;
        out += env[match[1]] ?? '';
        index = close;
        continue;
      }
      out += char;
    }
    return out;
  }
  return value;
}

// ── pure-JS SHA-256 + content-bound spec fingerprints ──────────────────────

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_INIT = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

/** Deterministic FIPS 180-4 SHA-256 hex digest over UTF-8 text (zero Node deps). */
export function sha256HexSync(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const bitLen = bytes.length * 8;
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  const hash = SHA256_INIT.slice();
  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    hash[0] = (hash[0] + a) >>> 0;
    hash[1] = (hash[1] + b) >>> 0;
    hash[2] = (hash[2] + c) >>> 0;
    hash[3] = (hash[3] + d) >>> 0;
    hash[4] = (hash[4] + e) >>> 0;
    hash[5] = (hash[5] + f) >>> 0;
    hash[6] = (hash[6] + g) >>> 0;
    hash[7] = (hash[7] + h) >>> 0;
  }

  return hash.map((word) => word.toString(16).padStart(8, '0')).join('');
}

function sortedPairs(map: Record<string, string> | undefined): Array<[string, string]> {
  if (!map) return [];
  return Object.keys(map)
    .sort()
    .map((key) => [key, map[key]]);
}

export type SpecFingerprintInput = Pick<
  McpServerSpec,
  'name' | 'transport' | 'command' | 'args' | 'url' | 'env' | 'headers'
>;

/** Content-bound SHA-256 fingerprint of a normalized server specification. */
export function specFingerprint(spec: SpecFingerprintInput): string {
  const canonical = JSON.stringify({
    name: spec.name,
    transport: spec.transport,
    command: spec.command ?? '',
    args: spec.args ?? [],
    url: spec.url ?? '',
    env: sortedPairs(spec.env),
    headers: sortedPairs(spec.headers),
  });
  return sha256HexSync(canonical);
}

/** Signed/bound high-risk acknowledgement token `<serverName>:<sha256>`. */
export function acknowledgementToken(spec: SpecFingerprintInput): string {
  return `${spec.name}:${specFingerprint(spec)}`;
}
