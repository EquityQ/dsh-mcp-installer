/**
 * Pure non-React client helpers, types, and HTTP request wrappers.
 *
 * Kept free of React/JSX so `test/client.test.mjs` can exercise every rule
 * directly without stubbing React.
 */
import {
  SERVER_NAME_RE,
  acknowledgementToken,
  canConvertToExpression,
  environmentVariableName,
  errorMessage,
  hasPlaceholder,
  isJsExpression,
  isRecord,
  placeholderVariable,
  setOwnValue,
  specFingerprint,
  toEnvironmentExpression,
} from '../shared.js';
import type {
  ConflictStrategy,
  DiagnoseResponse,
  DiagnoseStage,
  InstallResponse,
  InstalledServer,
  MapPatch,
  McpServerSpec,
  ParseWarning,
  RiskAssessment,
  ServerLayer,
  ServersResponse,
  StatusResponse,
  Transport,
} from '../types.js';
import type { Translate } from './locale.js';

export {
  SERVER_NAME_RE as SERVER_NAME_RULE,
  acknowledgementToken,
  canConvertToExpression,
  environmentVariableName,
  errorMessage,
  hasPlaceholder,
  isJsExpression,
  placeholderVariable,
  specFingerprint,
  toEnvironmentExpression,
};

// Keep the public-url path prefix when DSH serves the app behind a proxy.
export const API_PREFIX = './_dsh/mcp-installer';

export type IconName =
  | 'refresh'
  | 'server'
  | 'plus'
  | 'edit'
  | 'trash'
  | 'save'
  | 'close'
  | 'search'
  | 'chevron'
  | 'check'
  | 'alert'
  | 'plug'
  | 'file'
  | 'link'
  | 'scroll'
  | 'play'
  | 'eye'
  | 'eyeOff'
  | 'key'
  | 'copy'
  | 'download'
  | 'history';

/** One previewed server plus everything the editor and installer need. */
export interface PreviewRow {
  spec: McpServerSpec;
  /** Live editor state; `spec` is always rebuilt from it before a request. */
  draft: PreviewDraft;
  risk: RiskAssessment;
  include: boolean;
  ack: boolean;
  /** The row the parser produced, kept to show what an edit changed. */
  original: McpServerSpec;
  /** Host validation error for the current draft (from `/assess`). */
  issue?: string;
}

/** One recorded probe result, keyed by server name. */
export interface DiagnoseState {
  running: boolean;
  result?: DiagnoseResponse;
  error?: string;
}

export interface StatusState {
  value?: StatusResponse;
  error?: string;
}

export interface InstalledState {
  data?: ServersResponse;
  loading: boolean;
  error?: string;
}

/** A write refused because the patch changed under us (409-style retry). */
export interface ConflictState {
  /** What the refused request was doing, for the retry button's label. */
  action: 'install' | 'restore' | 'toggle' | 'delete' | 'update';
  message: string;
  /** SHA-256 the Host reports for the current file, if it sent one. */
  currentHash?: string;
  /** Re-sends the same request against that fresh hash. */
  retry?: (currentHash?: string) => void;
}

export interface EditDraft {
  id: string;
  serverName: string;
  transport: string;
  command: string;
  args: string;
  url: string;
  existingKeys: string[];
  removeKeys: string[];
  toEnvKeys: string[];
  replaceValues: Record<string, string>;
  addedEntries: DraftEntry[];
  acknowledged: boolean;
  acknowledgementRequired: boolean;
  acknowledgementToken?: string;
  saving: boolean;
  error?: string;
}

export type InstalledLayerFilter = 'all' | ServerLayer;
export type InstalledStatusFilter = 'all' | 'active' | 'inactive' | 'disabled';

/** Post-install activation polling. */
export interface ActivationState {
  names: string[];
  waiting: boolean;
  startedAt: number;
  /** Set when the poll gave up; the UI explains why. */
  timedOut: boolean;
  missing: string[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly payload: Record<string, unknown>,
  ) {
    super(message);
  }
}

function payloadError(payload: Record<string, unknown>, status: number): string {
  if (typeof payload.error === 'string') return payload.error;
  if (typeof payload.message === 'string') return payload.message;
  return `HTTP ${status}`;
}

/**
 * Send a request and return the payload whatever its own `ok` flag says.
 *
 * Only the transport itself can fail here: a non-2xx answer still throws,
 * because that is a protocol error, while `ok: false` in a 200 body is data
 * the caller renders (used by `/diagnose`).
 */
export async function getJson<T>(route: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_PREFIX}/${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new ApiError(payloadError(payload, response.status), payload);
  return payload as T;
}

/**
 * Throw on non-2xx / `ok: false` so the component has one error path.
 */
export async function request<T>(route: string, body?: unknown): Promise<T> {
  const payload = await getJson<Record<string, unknown>>(route, body);
  if (payload.ok === false) throw new ApiError(payloadError(payload, 200), payload);
  return payload as T;
}

/** Replace `{n}` / `{h}` / `{b}` placeholders in a localized string. */
export function fill(t: Translate, key: string, values: Record<string, number | string>): string {
  let text = t(key);
  for (const [name, value] of Object.entries(values)) {
    text = text.replace(`{${name}}`, String(value));
  }
  return text;
}

export function isRiskAssessment(value: unknown): value is RiskAssessment {
  if (!isRecord(value)) return false;
  return (
    (value.level === 'none' ||
      value.level === 'warning' ||
      value.level === 'high' ||
      value.level === 'blocked') &&
    Array.isArray(value.reasons) &&
    value.reasons.every((reason) => typeof reason === 'string') &&
    typeof value.requiresAcknowledgement === 'boolean' &&
    typeof value.installable === 'boolean' &&
    typeof value.networkAccess === 'boolean' &&
    Array.isArray(value.credentialKeys) &&
    value.credentialKeys.every((key) => typeof key === 'string')
  );
}

// ── validation and draft conversion ────────────────────────────────────────

/** Why a typed server name cannot be used; `undefined` means it is fine. */
export type NameIssue = 'empty' | 'invalid' | 'duplicate' | undefined;

/**
 * Validate a server name the way `/install` will validate it.
 *
 * `siblings` are the other rows' current names: the Host refuses a batch with
 * two rows of the same name, so the editor reports it before installing.
 */
export function checkServerName(raw: string, siblings: readonly string[]): NameIssue {
  const name = raw.trim();
  if (name === '') return 'empty';
  if (!SERVER_NAME_RE.test(name)) return 'invalid';
  return siblings.includes(name) ? 'duplicate' : undefined;
}

/** The locale key for one name problem. */
export function nameIssueKey(issue: NonNullable<NameIssue>): string {
  switch (issue) {
    case 'empty':
      return 'nameEmpty';
    case 'duplicate':
      return 'nameDuplicate';
    default:
      return 'nameInvalid';
  }
}

/** One editable key/value pair of an env or headers map. */
export interface DraftEntry {
  key: string;
  value: string;
}

/** The editable text behind one preview row (the row's form state). */
export interface PreviewDraft {
  name: string;
  command: string;
  args: string;
  url: string;
  env: DraftEntry[];
  headers: DraftEntry[];
}

/** Turn a map into ordered editor rows. */
export function entriesFromMap(map: Record<string, string> | undefined): DraftEntry[] {
  return Object.entries(map ?? {}).map(([key, value]) => ({ key, value }));
}

/**
 * Turn editor rows back into a map.
 *
 * Blank keys are dropped (an empty row is "not filled in yet"), a later
 * duplicate key wins, and `__proto__` is defined as an own property so an
 * edit can never mutate a prototype.
 */
export function mapFromEntries(entries: readonly DraftEntry[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of entries) {
    const key = entry.key.trim();
    if (key === '') continue;
    setOwnValue(out, key, entry.value);
  }
  return out;
}

/** One argument per line; blank lines are ignored. */
export function argsFromText(text: string): string[] {
  return text
    .split(/\r?\n/u)
    .filter((line) => line.trim() !== '');
}

/** Seed the editor with the parsed spec. */
export function draftFromSpec(spec: McpServerSpec): PreviewDraft {
  return {
    name: spec.name,
    command: spec.command ?? '',
    args: (spec.args ?? []).join('\n'),
    url: spec.url ?? '',
    env: entriesFromMap(spec.env),
    headers: entriesFromMap(spec.headers),
  };
}

/**
 * Assemble the spec that is actually sent to `/assess` and `/install`.
 *
 * Transport and source are taken from the parsed spec: changing the transport
 * in the preview would mean re-interpreting the source, so the UI keeps it
 * read-only. `disabled` survives an edit so a row never silently re-enables.
 */
export function specFromDraft(base: McpServerSpec, draft: PreviewDraft): McpServerSpec {
  const spec: McpServerSpec = {
    name: draft.name.trim(),
    transport: base.transport,
    source: base.source,
  };
  if (base.disabled !== undefined) spec.disabled = base.disabled;
  if (base.transport === 'stdio') {
    spec.command = draft.command.trim();
    spec.args = argsFromText(draft.args);
  } else {
    spec.url = draft.url.trim();
  }
  const env = mapFromEntries(draft.env);
  if (Object.keys(env).length > 0) spec.env = env;
  const headers = mapFromEntries(draft.headers);
  if (Object.keys(headers).length > 0) spec.headers = headers;
  return spec;
}

/**
 * Assemble a probe spec from an installed row.
 *
 * The Host never sends env/header *values* to the browser (only their names),
 * so an installed row is probed with empty values: enough to prove the command
 * exists and the endpoint answers, not enough to prove the credentials work.
 */
export function specFromInstalled(server: InstalledServer): McpServerSpec | undefined {
  const transport: Transport | undefined =
    server.transport === 'stdio' || server.transport === 'streamable-http' || server.transport === 'sse'
      ? server.transport
      : undefined;
  if (!transport) return undefined;
  const spec: McpServerSpec = { name: server.serverName, transport, source: 'paste' };
  if (transport === 'stdio') {
    spec.command = server.command ?? '';
    spec.args = server.args ?? [];
  } else {
    spec.url = server.url ?? '';
  }
  const env: Record<string, string> = {};
  for (const key of server.envKeys) setOwnValue(env, key, '');
  if (Object.keys(env).length > 0) spec.env = env;
  const headers: Record<string, string> = {};
  for (const key of server.headerKeys) setOwnValue(headers, key, '');
  if (Object.keys(headers).length > 0) spec.headers = headers;
  if (server.disabled) spec.disabled = true;
  return spec;
}

// ── `!!js` expression & quick-fix helpers ──────────────────────────────────

/**
 * Assemble a Host `MapPatch` payload from installed-server edit state, or
 * return `undefined` when no env/header changes were requested.
 */
export function buildMapPatch(
  draft: Pick<EditDraft, 'removeKeys' | 'toEnvKeys' | 'replaceValues' | 'addedEntries'>,
): MapPatch | undefined {
  const removeSet = new Set(draft.removeKeys);
  const remove = [...removeSet];
  const toEnv = [...new Set(draft.toEnvKeys.filter((key) => !removeSet.has(key)))];
  const set: Record<string, string> = {};
  for (const [key, value] of Object.entries(draft.replaceValues)) {
    if (!removeSet.has(key) && !toEnv.includes(key)) {
      setOwnValue(set, key, value);
    }
  }
  for (const entry of draft.addedEntries) {
    const key = entry.key.trim();
    if (key === '') continue;
    setOwnValue(set, key, entry.value);
  }
  const hasSet = Object.keys(set).length > 0;
  if (!hasSet && remove.length === 0 && toEnv.length === 0) return undefined;
  const patch: MapPatch = {};
  if (hasSet) patch.set = set;
  if (remove.length > 0) patch.remove = remove;
  if (toEnv.length > 0) patch.toEnv = toEnv;
  return patch;
}

/** Upgrade an `http://` URL to `https://` for the preview quick-fix button. */
export function upgradeUrlToHttps(rawUrl: string): string | undefined {
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:') return undefined;
    parsed.protocol = 'https:';
    return parsed.toString();
  } catch {
    return undefined;
  }
}

const EXACT_VERSION_RE = /^v?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/u;

function matchPackageToken(token: string, pkg: string): boolean {
  return token === pkg || token.startsWith(`${pkg}@`) || token.startsWith(`${pkg}==`);
}

/** Pin an unpinned package reference inside newline-separated `args` text. */
export function pinPackageInArgs(
  argsText: string,
  pkg: string,
  tool: string,
  version: string,
): string | undefined {
  const cleanVersion = version.trim();
  if (!EXACT_VERSION_RE.test(cleanVersion)) return undefined;
  const cleanPkg = pkg.trim();
  if (!cleanPkg) return undefined;
  const separator = tool.toLowerCase().startsWith('uv') ? '==' : '@';
  const pinned = `${cleanPkg}${separator}${cleanVersion}`;

  const lines = argsFromText(argsText);
  let replaced = false;
  const updated = lines.map((line) => {
    if (replaced) return line;
    const trimmed = line.trim();
    if (trimmed.startsWith('--package=')) {
      const value = trimmed.slice('--package='.length);
      if (matchPackageToken(value, cleanPkg)) {
        replaced = true;
        return `--package=${pinned}`;
      }
      return line;
    }
    if (matchPackageToken(trimmed, cleanPkg)) {
      replaced = true;
      return pinned;
    }
    return line;
  });
  return replaced ? updated.join('\n') : undefined;
}

/** Filter installed servers by search text, config layer, and connection status. */
export function filterInstalledServers(
  servers: readonly InstalledServer[],
  filters: {
    query: string;
    layer: InstalledLayerFilter;
    status: InstalledStatusFilter;
  },
): InstalledServer[] {
  const needle = filters.query.trim().toLowerCase();
  return servers.filter((server) => {
    if (filters.layer !== 'all' && server.layer !== filters.layer) return false;
    if (filters.status === 'active' && (!server.active || server.disabled)) return false;
    if (filters.status === 'inactive' && (server.active || server.disabled)) return false;
    if (filters.status === 'disabled' && !server.disabled) return false;
    if (!needle) return true;
    return [server.serverName, server.id, server.command ?? '', server.url ?? '', server.transport]
      .join(' ')
      .toLowerCase()
      .includes(needle);
  });
}

/**
 * Whether a value should start hidden in the editor.
 *
 * Keeps relaxed prefix lengths (`{8,}` / `{12,}`) and broader key hints
 * (`pwd|bearer|cookie|session`) for UI masking without altering Host risk gates.
 */
export function isSensitiveValue(key: string, value: string): boolean {
  if (isJsExpression(value)) return false;
  if (value === '') return false;
  const KEY_RE = /(?:key|token|secret|password|passwd|pwd|credential|auth|bearer|cookie|session)/iu;
  if (KEY_RE.test(key)) return true;
  const MASK_PATTERNS: readonly RegExp[] = [
    /^sk-[A-Za-z0-9_-]{8,}/u,
    /^sk-ant-[A-Za-z0-9_-]{8,}/u,
    /^gh[pousr]_[A-Za-z0-9]{8,}/u,
    /^github_pat_[A-Za-z0-9_]{8,}/u,
    /^xox[abprs]-[A-Za-z0-9-]{8,}/u,
    /^(?:AKIA|ASIA)[A-Z0-9]{12,}/u,
    /^eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/u,
    /^Bearer\s+\S{8,}/iu,
  ];
  return MASK_PATTERNS.some((pattern) => pattern.test(value.trim()));
}

// ── conflict strategy + install outcome ────────────────────────────────────

/** The conflict strategies, in the order the segmented control shows them. */
export const CONFLICT_STRATEGIES: readonly ConflictStrategy[] = ['skip', 'overwrite', 'fail'];

/** The locale key holding a strategy's label. */
export function strategyLabelKey(strategy: ConflictStrategy): string {
  switch (strategy) {
    case 'overwrite':
      return 'strategyOverwrite';
    case 'fail':
      return 'strategyFail';
    default:
      return 'strategySkip';
  }
}

/** The locale key holding a strategy's one-line explanation. */
export function strategyHintKey(strategy: ConflictStrategy): string {
  switch (strategy) {
    case 'overwrite':
      return 'strategyOverwriteHint';
    case 'fail':
      return 'strategyFailHint';
    default:
      return 'strategySkipHint';
  }
}

/** Narrow an unknown value (e.g. a persisted preference) to a strategy. */
export function isConflictStrategy(value: unknown): value is ConflictStrategy {
  return value === 'skip' || value === 'overwrite' || value === 'fail';
}

export type InstallOutcome = 'complete' | 'partial' | 'empty';

export function installOutcome(result: InstallResponse): InstallOutcome {
  const installed = result.installed?.length ?? 0;
  const updated = result.updated?.length ?? 0;
  const skipped = result.skipped?.length ?? 0;
  if (installed + updated === 0) return 'empty';
  return skipped > 0 ? 'partial' : 'complete';
}

// ── connection probing ─────────────────────────────────────────────────────

const STDIO_STAGES: readonly DiagnoseStage[] = ['validate', 'spawn', 'handshake', 'tools', 'done'];
const HTTP_STAGES: readonly DiagnoseStage[] = ['validate', 'connect', 'request', 'handshake', 'tools', 'done'];

/** The ordered stages a probe of this transport goes through. */
export function diagnoseStageList(transport: Transport): readonly DiagnoseStage[] {
  return transport === 'stdio' ? STDIO_STAGES : HTTP_STAGES;
}

/** Progress index of `stage` inside `list`; -1 when the stage is not in it. */
export function diagnoseStageIndex(list: readonly DiagnoseStage[], stage: DiagnoseStage): number {
  return list.indexOf(stage);
}

/** Locale key for one probe stage. */
export function diagnoseStageLabelKey(stage: DiagnoseStage): string {
  return `stage.${stage}`;
}

/**
 * Whether this spec can be probed at all.
 *
 * Mirrors the Host's early-validation set so the button can stay disabled with
 * an explanation instead of round-tripping a request that can only fail.
 */
export function canProbe(spec: McpServerSpec): boolean {
  if (spec.transport === 'sse') return false;
  if (spec.transport === 'stdio') return (spec.command ?? '').trim() !== '';
  return (spec.url ?? '').trim() !== '';
}

// ── misc formatting ────────────────────────────────────────────────────────

/** Human-readable byte size for the backup list. */
export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size < 0) return '—';
  if (size < 1024) return `${Math.trunc(size)} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = size / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 ? Math.round(value) : Math.round(value * 10) / 10} ${units[unit]}`;
}

/** ISO timestamp → local time, falling back to the raw string. */
export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

/** How many rows each layer contributes, as a display string. */
export function layerCountSummary(
  counts: Record<ServerLayer, number>,
  t: Translate,
): string {
  const parts: string[] = [];
  const order: ServerLayer[] = ['profile', 'home', 'bundle'];
  for (const layer of order) {
    const count = counts[layer] ?? 0;
    if (count > 0) {
      const label =
        layer === 'profile' ? t('layerProfile') : layer === 'home' ? t('layerHome') : t('layerBundle');
      parts.push(`${label} ${count}`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : t('none');
}

/**
 * True when the parser said it normalized this name.
 *
 * The stable `parse.nameSanitized` key is authoritative. The text fallback is
 * only for a Host that localized the note without emitting a detail.
 */
export function nameWasNormalized(
  name: string,
  warnings: readonly string[],
  details?: readonly ParseWarning[],
): boolean {
  const fromDetails =
    details?.some((detail) => {
      if (detail.key === 'parse.nameSanitized') {
        return detail.params?.original === name || detail.params?.cleaned === name;
      }
      const paramName = detail.params?.name ?? detail.params?.serverName;
      if (typeof paramName === 'string' && paramName !== '') return paramName === name;
      return false;
    }) ?? false;
  if (fromDetails) return true;
  const hint = /nameSanitized|归一化|normaliz|sanitiz/iu;
  return warnings.some((warning) => hint.test(warning) && warning.includes(name));
}

export function sourceLabel(t: Translate, source: string): string {
  if (source === 'markdown') return t('sourceMarkdown');
  if (source === 'web') return t('sourceWeb');
  return t('sourcePaste');
}

export function formatTarget(target: {
  transport: string;
  command?: string;
  args?: string[];
  url?: string;
}): string {
  const raw =
    target.transport === 'stdio'
      ? [target.command ?? '', ...(target.args ?? [])].join(' ').trim()
      : (target.url ?? '');
  if (raw.length <= 160) return raw;
  return `${raw.slice(0, 157)}…`;
}
