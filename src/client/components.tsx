/**
 * Presentational and sub-panel components used by `src/client/page.tsx`.
 */
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  BackupDiffResponse,
  BackupEntry,
  BackupsResponse,
  ConflictStrategy,
  DiagnoseResponse,
  ExportResponse,
  InstallResponse,
  InstalledServer,
  McpServerSpec,
  RiskFinding,
  RiskLevel,
} from '../types.js';
import type { Translate } from './locale.js';
import {
  ApiError,
  CONFLICT_STRATEGIES,
  canProbe,
  diagnoseStageIndex,
  diagnoseStageLabelKey,
  diagnoseStageList,
  errorMessage,
  fill,
  formatBytes,
  formatTarget,
  formatTimestamp,
  getJson,
  hasPlaceholder,
  installOutcome,
  isJsExpression,
  isSensitiveValue,
  layerCountSummary,
  nameIssueKey,
  pinPackageInArgs,
  request,
  sourceLabel,
  strategyHintKey,
  strategyLabelKey,
  upgradeUrlToHttps,
} from './helpers.js';
import type {
  ActivationState,
  ConflictState,
  DiagnoseState,
  DraftEntry,
  IconName,
  NameIssue,
  PreviewDraft,
  PreviewRow,
  StatusState,
} from './helpers.js';

/** The enabled/disabled switch of one installed row. */
export function EnableSwitch({
  t,
  server,
  busy,
  onToggle,
}: {
  t: Translate;
  server: InstalledServer;
  busy: boolean;
  onToggle: () => void;
}) {
  const enabled = !server.disabled;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={enabled ? t('disableAction') : t('enableAction')}
      title={
        server.editable
          ? enabled
            ? t('disableAction')
            : t('enableAction')
          : t('readOnlyLayer')
      }
      className={`mcpi-switch${enabled ? ' mcpi-switchOn' : ''}`}
      disabled={busy || !server.editable}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
    >
      <span className="mcpi-switchTrack">
        <span className="mcpi-switchThumb" />
      </span>
    </button>
  );
}

// ── backups ────────────────────────────────────────────────────────────────

export function BackupsPanel({
  t,
  hash,
  onClose,
  onChanged,
}: {
  t: Translate;
  hash?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [entries, setEntries] = useState<BackupEntry[] | undefined>();
  const [keep, setKeep] = useState<number | undefined>();
  const [error, setError] = useState('');
  const [restoring, setRestoring] = useState<string | undefined>();
  const [conflict, setConflict] = useState<ConflictState | undefined>();
  const [previewDiff, setPreviewDiff] = useState<
    | {
        entry: BackupEntry;
        loading: boolean;
        diff?: BackupDiffResponse;
        error?: string;
      }
    | undefined
  >();

  const load = useCallback(async () => {
    try {
      const data = await request<BackupsResponse>('backups');
      setEntries(data.backups);
      setKeep(data.keep);
      setError('');
    } catch (reason) {
      setError(errorMessage(reason));
      setEntries([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const inspectBackupDiff = async (entry: BackupEntry) => {
    setError('');
    setConflict(undefined);
    setPreviewDiff({ entry, loading: true });
    try {
      const diff = await request<BackupDiffResponse>('backup-diff', { name: entry.name });
      setPreviewDiff({ entry, loading: false, diff });
    } catch (reason) {
      setPreviewDiff({ entry, loading: false, error: errorMessage(reason) });
    }
  };

  const restore = async (entry: BackupEntry, retryHash?: string) => {
    setRestoring(entry.name);
    setError('');
    setConflict(undefined);
    try {
      await request<InstallResponse>('restore', {
        name: entry.name,
        expectHash: retryHash ?? hash,
      });
      setPreviewDiff(undefined);
      await load();
      onChanged();
    } catch (reason) {
      if (reason instanceof ApiError && reason.payload.conflict === true) {
        setConflict({
          action: 'restore',
          message: reason.message,
          currentHash:
            typeof reason.payload.currentHash === 'string'
              ? reason.payload.currentHash
              : undefined,
          retry: (next) => void restore(entry, next),
        });
        setRestoring(undefined);
        return;
      }
      setError(errorMessage(reason));
    } finally {
      setRestoring(undefined);
    }
  };

  return (
    <div className="mcpi-subPanel">
      <SectionHead icon="history" title={t('backupTitle')} hint={t('backupHint')} />
      {conflict && (
        <ConflictBanner
          t={t}
          conflict={conflict}
          onRetry={() => {
            const retry = conflict.retry;
            setConflict(undefined);
            retry?.(conflict.currentHash);
          }}
          onDismiss={() => setConflict(undefined)}
        />
      )}
      {error && <p className="mcpi-errorText">{error}</p>}
      {previewDiff && (
        <div className="mcpi-diffBox">
          <div className="mcpi-editHeading">
            <strong>{t('backupDiffTitle')}</strong>
            <code className="mcpi-code mcpi-breakable">{previewDiff.entry.name}</code>
          </div>
          {previewDiff.loading && (
            <div className="mcpi-inline">
              <span className="mcpi-spinner mcpi-spinnerSmall" aria-hidden="true" />
              <span className="mcpi-hint">{t('backupDiffLoading')}</span>
            </div>
          )}
          {previewDiff.error && <p className="mcpi-errorText">{previewDiff.error}</p>}
          {previewDiff.diff && (
            <>
              {previewDiff.diff.added.length === 0 &&
              previewDiff.diff.removed.length === 0 &&
              previewDiff.diff.changed.length === 0 ? (
                <p className="mcpi-hint">{t('backupDiffEmpty')}</p>
              ) : (
                <>
                  {previewDiff.diff.added.length > 0 && (
                    <div className="mcpi-kv">
                      <span className="mcpi-kvLabel">{t('backupDiffAdded')}</span>
                      <ChipRow values={previewDiff.diff.added} empty={t('none')} tone="tool" />
                    </div>
                  )}
                  {previewDiff.diff.removed.length > 0 && (
                    <div className="mcpi-kv">
                      <span className="mcpi-kvLabel">{t('backupDiffRemoved')}</span>
                      <ChipRow values={previewDiff.diff.removed} empty={t('none')} />
                    </div>
                  )}
                  {previewDiff.diff.changed.length > 0 && (
                    <div className="mcpi-kv">
                      <span className="mcpi-kvLabel">{t('backupDiffChanged')}</span>
                      <ChipRow values={previewDiff.diff.changed} empty={t('none')} />
                    </div>
                  )}
                </>
              )}
              <p className="mcpi-hint">
                {fill(t, 'backupDiffUnchanged', { n: previewDiff.diff.unchanged })}
              </p>
            </>
          )}
          <div className="mcpi-actions">
            <button
              type="button"
              className="mcpi-button mcpi-small"
              onClick={() => setPreviewDiff(undefined)}
              disabled={restoring !== undefined}
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              className="mcpi-button mcpi-small mcpi-primary"
              onClick={() => void restore(previewDiff.entry, hash)}
              disabled={
                previewDiff.loading ||
                previewDiff.error !== undefined ||
                restoring !== undefined
              }
            >
              <Icon name="history" />
              {restoring === previewDiff.entry.name ? t('backupRestoring') : t('backupDiffConfirm')}
            </button>
          </div>
        </div>
      )}
      {entries === undefined ? (
        <div className="mcpi-center">
          <span className="mcpi-spinner" aria-hidden="true" />
          <span>{t('backupLoading')}</span>
        </div>
      ) : entries.length === 0 ? (
        <p className="mcpi-hint">{t('backupEmpty')}</p>
      ) : (
        <div className="mcpi-tableWrap mcpi-tableWrapShort">
          <table className="mcpi-table mcpi-backupTable">
            <thead>
              <tr>
                <th>{t('backupTime')}</th>
                <th>{t('backupSize')}</th>
                <th>{t('backupName')}</th>
                <th className="mcpi-colAction" />
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.name}>
                  <td>{formatTimestamp(entry.createdAt)}</td>
                  <td>{formatBytes(entry.size)}</td>
                  <td>
                    <code className="mcpi-code mcpi-breakable">{entry.name}</code>
                  </td>
                  <td className="mcpi-colAction">
                    <button
                      type="button"
                      className="mcpi-button mcpi-small"
                      onClick={() => void inspectBackupDiff(entry)}
                      disabled={restoring !== undefined}
                    >
                      <Icon name="history" />
                      {restoring === entry.name ? t('backupRestoring') : t('backupRestore')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {keep !== undefined && <p className="mcpi-hint">{fill(t, 'backupKeep', { n: keep })}</p>}
      <div className="mcpi-actions">
        <button type="button" className="mcpi-button" onClick={onClose}>
          {t('cancel')}
        </button>
      </div>
    </div>
  );
}

// ── redacted export ────────────────────────────────────────────────────────

export function ExportPanel({ t, onClose }: { t: Translate; onClose: () => void }) {
  const [data, setData] = useState<ExportResponse | undefined>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const [copied, setCopied] = useState<'ok' | 'failed' | undefined>();

  useEffect(() => {
    let active = true;
    setLoading(true);
    request<ExportResponse>('export', {})
      .then((payload) => {
        if (active) {
          setData(payload);
          setError('');
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(errorMessage(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const copy = async () => {
    const text = data?.content ?? '';
    try {
      await navigator.clipboard.writeText(text);
      setCopied('ok');
    } catch {
      const area = areaRef.current;
      if (area) {
        area.focus();
        area.select();
      }
      setCopied('failed');
    }
  };

  return (
    <div className="mcpi-subPanel">
      <SectionHead icon="download" title={t('exportTitle')} hint={t('exportHint')} />
      {error && <p className="mcpi-errorText">{error}</p>}
      {loading && (
        <div className="mcpi-center">
          <span className="mcpi-spinner" aria-hidden="true" />
          <span>{t('exporting')}</span>
        </div>
      )}
      {data && (
        <>
          <textarea
            ref={areaRef}
            className="mcpi-textarea mcpi-exportArea"
            readOnly
            spellCheck={false}
            value={data.content}
            aria-label={t('exportTitle')}
          />
          <div className="mcpi-inline">
            <button type="button" className="mcpi-button mcpi-small" onClick={() => void copy()}>
              <Icon name="copy" />
              {copied === 'ok' ? t('copied') : t('copy')}
            </button>
            {copied === 'failed' && <span className="mcpi-hint">{t('copyFailed')}</span>}
            <span className="mcpi-stat">{fill(t, 'exportServers', { n: data.servers })}</span>
            <span className="mcpi-spacer" />
            <button type="button" className="mcpi-button mcpi-small" onClick={onClose}>
              {t('cancel')}
            </button>
          </div>
          <div className="mcpi-kv">
            <span className="mcpi-kvLabel">{t('exportRedacted')}</span>
            <ChipRow values={data.redacted} empty={t('exportNoneRedacted')} mono />
          </div>
          {data.file && (
            <p className="mcpi-hint">
              {t('target')}: <code className="mcpi-code mcpi-breakable">{data.file}</code>
            </p>
          )}
        </>
      )}
    </div>
  );
}

// ── connection probe ───────────────────────────────────────────────────────

export function ProbePanel({
  t,
  spec,
  installed,
  onClose,
}: {
  t: Translate;
  spec: McpServerSpec;
  installed?: { id: string; serverName: string };
  onClose: () => void;
}) {
  const [state, setState] = useState<DiagnoseState>({ running: true });
  const specRef = useRef(spec);
  specRef.current = spec;
  const installedRef = useRef(installed);
  installedRef.current = installed;

  const run = useCallback(async () => {
    setState({ running: true });
    try {
      // `ok: false` here means "the server did not connect", which is a
      // result to render, not a failed request.
      const result = await getJson<DiagnoseResponse>('diagnose', {
        spec: specRef.current,
        timeoutMs: 8000,
        ...(installedRef.current ? { installed: installedRef.current } : {}),
      });
      setState({ running: false, result });
    } catch (reason) {
      setState({
        running: false,
        error: errorMessage(reason),
      });
    }
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run();
  }, [run]);

  const stages = diagnoseStageList(spec.transport);
  const result = state.result;
  const reached = result ? diagnoseStageIndex(stages, result.stage) : -1;

  return (
    <div className="mcpi-probe">
      <div className="mcpi-probeHead">
        <strong>{t('probeTitle')}</strong>
        {state.running && <span className="mcpi-spinner mcpi-spinnerSmall" aria-hidden="true" />}
        {result && (
          <span className={`mcpi-chip ${result.ok ? 'mcpi-chip-none' : 'mcpi-chip-high'}`}>
            <span className="mcpi-dot" />
            {result.ok ? t('probeOk') : t('probeFailed')}
          </span>
        )}
        {result && (
          <span className="mcpi-meta">
            {fill(t, 'probeDuration', { ms: result.durationMs })}
          </span>
        )}
        <span className="mcpi-spacer" />
        <button
          type="button"
          className="mcpi-button mcpi-small"
          onClick={() => void run()}
          disabled={state.running}
        >
          <Icon name="refresh" className={state.running ? 'mcpi-spin' : undefined} />
          {t('probeRerun')}
        </button>
        <button
          type="button"
          className="mcpi-button mcpi-small"
          onClick={onClose}
          title={t('dismiss')}
          aria-label={t('dismiss')}
        >
          <Icon name="close" />
        </button>
      </div>

      <ol className="mcpi-stages" aria-label={t('probeTitle')}>
        {stages.map((stage, index) => {
          const state_ =
            result === undefined
              ? 'idle'
              : index < reached
                ? 'done'
                : index === reached
                  ? result.ok
                    ? 'done'
                    : 'failed'
                  : 'idle';
          return (
            <li key={stage} className={`mcpi-stage mcpi-stage-${state_}`}>
              <span className="mcpi-stageDot" />
              {t(diagnoseStageLabelKey(stage))}
            </li>
          );
        })}
      </ol>

      {state.running && <p className="mcpi-hint">{t('probeRunning')}</p>}
      {state.error && <p className="mcpi-errorText mcpi-preWrap">{state.error}</p>}
      {result && (
        <>
          <p className={result.ok ? 'mcpi-hintOk mcpi-hint' : 'mcpi-errorText'}>
            {result.ok
              ? result.message
              : fill(t, 'probeFailedAt', {
                  stage: t(diagnoseStageLabelKey(result.stage)),
                  message: result.message,
                })}
          </p>
          <div className="mcpi-detailGrid">
            <DetailItem label={t('probeServerInfo')}>
              <span>
                {result.serverInfo?.name ?? t('none')}
                {result.serverInfo?.version ? ` · ${result.serverInfo.version}` : ''}
              </span>
            </DetailItem>
            <DetailItem label={t('probeProtocol')}>
              <code className="mcpi-code">{result.protocolVersion ?? t('none')}</code>
            </DetailItem>
            <DetailItem label={t('probeCode')}>
              <code className="mcpi-code">{result.code}</code>
            </DetailItem>
            <DetailItem label={t('probeStage')}>
              <span>{t(diagnoseStageLabelKey(result.stage))}</span>
            </DetailItem>
          </div>
          {result.tools && result.tools.length > 0 && (
            <details className="mcpi-warnBox">
              <summary className="mcpi-warnTitle">
                {fill(t, 'probeTools', { n: result.tools.length })}
              </summary>
              <div className="mcpi-chipRow mcpi-toolsBox">
                {result.tools.map((tool) => (
                  <code key={tool} className="mcpi-chip mcpi-chipSoft mcpi-chipMono" title={tool}>
                    {tool}
                  </code>
                ))}
              </div>
            </details>
          )}
          {result.detail && (
            <>
              <p className="mcpi-hint">{t('probeDetailLabel')}</p>
              <pre className="mcpi-pre">{result.detail}</pre>
            </>
          )}
        </>
      )}
    </div>
  );
}

// ── preview table row ──────────────────────────────────────────────────────

export function PreviewTableRow({
  t,
  index,
  row,
  nameIssue,
  normalized,
  disabled,
  onToggleInclude,
  onToggleAck,
  onDraftChange,
  onConvert,
}: {
  t: Translate;
  index: number;
  row: PreviewRow;
  nameIssue: NameIssue;
  normalized: boolean;
  disabled: boolean;
  onToggleInclude: () => void;
  onToggleAck: () => void;
  onDraftChange: (draft: PreviewDraft) => void;
  onConvert: (section: 'env' | 'headers', entryIndex: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [probe, setProbe] = useState<{ spec: McpServerSpec; key: string } | undefined>();
  const [pinVersions, setPinVersions] = useState<Record<string, string>>({});
  const [pinErrors, setPinErrors] = useState<Record<string, boolean>>({});

  const findings: RiskFinding[] =
    row.risk.findings ??
    row.risk.reasons.map((message, idx) => ({
      code: `reason.${idx}`,
      level: row.risk.level,
      message,
    }));

  return (
    <>
      <tr
        className={`mcpi-clickRow${row.include ? ' mcpi-rowOn' : ''}${open ? ' mcpi-rowOpen' : ''}${
          row.risk.installable ? '' : ' mcpi-rowBlocked'
        }`}
      >
        <td className="mcpi-colInclude">
          <input
            type="checkbox"
            aria-label={row.spec.name}
            checked={row.include}
            disabled={!row.risk.installable || disabled || nameIssue !== undefined}
            onChange={onToggleInclude}
          />
        </td>
        <td>
          <div className="mcpi-name">{row.draft.name || row.original.name}</div>
          <div className="mcpi-meta">{sourceLabel(t, row.spec.source)}</div>
          {row.spec.name !== row.original.name && (
            <div className="mcpi-meta mcpi-metaEdited">
              {fill(t, 'nameChangedFrom', { name: row.original.name })}
            </div>
          )}
        </td>
        <td>
          <TransportBadge transport={row.spec.transport} />
        </td>
        <td>
          <code className="mcpi-code mcpi-target" title={formatTarget(row.spec)}>
            {formatTarget(row.spec)}
          </code>
        </td>
        <td>
          <RiskChip t={t} level={row.risk.level} />
          <div className="mcpi-meta">
            {row.risk.networkAccess ? `${t('network')} · ` : ''}
            {row.risk.credentialKeys.length > 0
              ? `${t('credentials')}: ${row.risk.credentialKeys.join(', ')}`
              : ''}
          </div>
          {!row.risk.installable && <div className="mcpi-errorText">{t('unsupported')}</div>}
          {nameIssue !== undefined && (
            <div className="mcpi-errorText">{t(nameIssueKey(nameIssue))}</div>
          )}
          {row.issue && <div className="mcpi-errorText">{row.issue}</div>}
          {row.risk.requiresAcknowledgement && row.risk.installable && (
            <label className="mcpi-ack">
              <input type="checkbox" checked={row.ack} disabled={disabled} onChange={onToggleAck} />
              <span>{t('ack')}</span>
            </label>
          )}
        </td>
        <td className="mcpi-colChevron">
          <button
            type="button"
            className="mcpi-chevronButton"
            aria-label={open ? t('collapseRow') : t('expandRow')}
            title={open ? t('collapseRow') : t('expandRow')}
            onClick={() => setOpen((value) => !value)}
          >
            <Icon name="chevron" className={`mcpi-chevron${open ? ' mcpi-chevronOpen' : ''}`} />
          </button>
        </td>
      </tr>
      {open && (
        <tr className="mcpi-detailRow">
          <td colSpan={6}>
            {normalized && <p className="mcpi-hint mcpi-hintWarn">{t('nameNormalizedHint')}</p>}
            <DraftEditor
              t={t}
              index={index}
              row={row}
              nameIssue={nameIssue}
              disabled={disabled}
              onChange={onDraftChange}
              onConvert={onConvert}
            />
            {findings.length > 0 && (
              <ul className="mcpi-reasons">
                {findings.map((finding, idx) => {
                  const pinKey = `${index}-${finding.code}-${idx}`;
                  const httpsUrl =
                    finding.code === 'security.plainHttpEndpoint'
                      ? upgradeUrlToHttps(row.draft.url)
                      : undefined;
                  const pkg = finding.params?.pkg;
                  const tool = finding.params?.tool;
                  const canPin =
                    finding.code === 'security.unpinnedPackage' && Boolean(pkg && tool);
                  return (
                    <li key={`${finding.code}-${idx}`}>
                      <div className="mcpi-reasonItem">
                        <span>{finding.message}</span>
                        {httpsUrl && (
                          <button
                            type="button"
                            className="mcpi-button mcpi-small"
                            disabled={disabled}
                            onClick={() => onDraftChange({ ...row.draft, url: httpsUrl })}
                          >
                            {t('quickFixHttps')}
                          </button>
                        )}
                        {canPin && pkg && tool && (
                          <span className="mcpi-quickFix">
                            <input
                              className="mcpi-input mcpi-miniInput mcpi-pinInput"
                              value={pinVersions[pinKey] ?? ''}
                              spellCheck={false}
                              disabled={disabled}
                              placeholder={t('quickFixVersionPlaceholder')}
                              aria-label={t('quickFixPin')}
                              onChange={(event) => {
                                setPinVersions({ ...pinVersions, [pinKey]: event.target.value });
                                if (pinErrors[pinKey]) {
                                  setPinErrors({ ...pinErrors, [pinKey]: false });
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="mcpi-button mcpi-small"
                              disabled={disabled}
                              onClick={() => {
                                const nextArgs = pinPackageInArgs(
                                  row.draft.args,
                                  pkg,
                                  tool,
                                  pinVersions[pinKey] ?? '',
                                );
                                if (!nextArgs) {
                                  setPinErrors({ ...pinErrors, [pinKey]: true });
                                  return;
                                }
                                setPinErrors({ ...pinErrors, [pinKey]: false });
                                onDraftChange({ ...row.draft, args: nextArgs });
                              }}
                            >
                              {t('quickFixPin')}
                            </button>
                          </span>
                        )}
                      </div>
                      {pinErrors[pinKey] && (
                        <div className="mcpi-errorText">{t('quickFixPinInvalid')}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mcpi-editActions">
              <button
                type="button"
                className="mcpi-button"
                onClick={() => setProbe({ spec: row.spec, key: `${index}:${Date.now()}` })}
                title={canProbe(row.spec) ? t('testConnection') : t('probeUnavailable')}
                aria-label={t('testConnection')}
                disabled={disabled || !canProbe(row.spec)}
              >
                <Icon name="play" />
                {t('testConnection')}
              </button>
              {!canProbe(row.spec) && (
                <span className="mcpi-hint">{t('probeUnavailable')}</span>
              )}
            </div>
            {probe && (
              <ProbePanel
                key={probe.key}
                t={t}
                spec={probe.spec}
                onClose={() => setProbe(undefined)}
              />
            )}
          </td>
        </tr>
      )}
    </>
  );
}

/** Editable form behind one preview row. */
function DraftEditor({
  t,
  index,
  row,
  nameIssue,
  disabled,
  onChange,
  onConvert,
}: {
  t: Translate;
  index: number;
  row: PreviewRow;
  nameIssue: NameIssue;
  disabled: boolean;
  onChange: (draft: PreviewDraft) => void;
  onConvert: (section: 'env' | 'headers', entryIndex: number) => void;
}) {
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const draft = row.draft;
  const fieldId = `mcpi-row-${index}`;

  const edit = (patch: Partial<PreviewDraft>) => onChange({ ...draft, ...patch });

  const editEntry = (section: 'env' | 'headers', position: number, patch: Partial<DraftEntry>) => {
    const next = draft[section].map((entry, index_) =>
      index_ === position ? { ...entry, ...patch } : entry,
    );
    edit({ [section]: next } as Partial<PreviewDraft>);
  };

  const addEntry = (section: 'env' | 'headers') => {
    edit({ [section]: [...draft[section], { key: '', value: '' }] } as Partial<PreviewDraft>);
  };

  const removeEntry = (section: 'env' | 'headers', position: number) => {
    edit({
      [section]: draft[section].filter((_, index_) => index_ !== position),
    } as Partial<PreviewDraft>);
  };

  const revealKey = (section: 'env' | 'headers', position: number) => `${section}:${position}`;

  return (
    <div className="mcpi-editForm">
      <p className="mcpi-hint">{t('previewEditHint')}</p>
      <div className="mcpi-fieldRow">
        <label className="mcpi-field mcpi-fieldWide">
          <span>{t('draftName')}</span>
          <input
            id={`${fieldId}-name`}
            value={draft.name}
            spellCheck={false}
            disabled={disabled}
            aria-invalid={nameIssue !== undefined}
            onChange={(event) => edit({ name: event.target.value })}
          />
        </label>
        <div className="mcpi-field mcpi-fieldNarrow">
          <span>{t('colTransport')}</span>
          <div>
            <TransportBadge transport={row.spec.transport} />
          </div>
          <span className="mcpi-meta">{t('transportReadonly')}</span>
        </div>
      </div>
      {nameIssue !== undefined && <p className="mcpi-errorText">{t(nameIssueKey(nameIssue))}</p>}

      {row.spec.transport === 'stdio' ? (
        <>
          <label className="mcpi-field">
            <span>{t('draftCommand')}</span>
            <input
              value={draft.command}
              spellCheck={false}
              disabled={disabled}
              onChange={(event) => edit({ command: event.target.value })}
            />
          </label>
          <label className="mcpi-field">
            <span>{t('draftArgs')}</span>
            <textarea
              value={draft.args}
              spellCheck={false}
              rows={3}
              disabled={disabled}
              onChange={(event) => edit({ args: event.target.value })}
            />
          </label>
          <p className="mcpi-hint">{t('draftArgsHint')}</p>
          <EntryTable
            t={t}
            title={t('draftEnv')}
            section="env"
            entries={draft.env}
            disabled={disabled}
            revealed={revealed}
            revealKey={revealKey}
            onReveal={(key) => setRevealed({ ...revealed, [key]: !revealed[key] })}
            onEdit={(position, patch) => editEntry('env', position, patch)}
            onAdd={() => addEntry('env')}
            onRemove={(position) => removeEntry('env', position)}
            onConvert={(position) => onConvert('env', position)}
          />
        </>
      ) : (
        <>
          <label className="mcpi-field">
            <span>{t('draftUrl')}</span>
            <input
              value={draft.url}
              spellCheck={false}
              disabled={disabled}
              onChange={(event) => edit({ url: event.target.value })}
            />
          </label>
          <EntryTable
            t={t}
            title={t('draftHeaders')}
            section="headers"
            entries={draft.headers}
            disabled={disabled}
            revealed={revealed}
            revealKey={revealKey}
            onReveal={(key) => setRevealed({ ...revealed, [key]: !revealed[key] })}
            onEdit={(position, patch) => editEntry('headers', position, patch)}
            onAdd={() => addEntry('headers')}
            onRemove={(position) => removeEntry('headers', position)}
            onConvert={(position) => onConvert('headers', position)}
          />
        </>
      )}
    </div>
  );
}

/** Add/remove/edit table for one env or headers map. */
export function EntryTable({
  t,
  title,
  section,
  entries,
  disabled,
  revealed,
  revealKey,
  onReveal,
  onEdit,
  onAdd,
  onRemove,
  onConvert,
}: {
  t: Translate;
  title: string;
  section: 'env' | 'headers';
  entries: DraftEntry[];
  disabled: boolean;
  revealed: Record<string, boolean>;
  revealKey: (section: 'env' | 'headers', position: number) => string;
  onReveal: (key: string) => void;
  onEdit: (position: number, patch: Partial<DraftEntry>) => void;
  onAdd: () => void;
  onRemove: (position: number) => void;
  onConvert: (position: number) => void;
}) {
  return (
    <div className="mcpi-entryBlock">
      <div className="mcpi-entryHead">
        <span>{title}</span>
        <span className="mcpi-spacer" />
        <button
          type="button"
          className="mcpi-button mcpi-small"
          onClick={onAdd}
          disabled={disabled}
          title={t('addEntry')}
          aria-label={t('addEntry')}
        >
          <Icon name="plus" />
          {t('addEntry')}
        </button>
      </div>
      {entries.length === 0 ? (
        <p className="mcpi-hint">{t('noEntries')}</p>
      ) : (
        <div className="mcpi-tableWrap mcpi-tableWrapShort">
          <table className="mcpi-table mcpi-entryTable">
            <thead>
              <tr>
                <th>{t('draftKey')}</th>
                <th>{t('draftValue')}</th>
                <th className="mcpi-colAction" />
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, position) => {
                const key = revealKey(section, position);
                const expression = isJsExpression(entry.value);
                const sensitive = isSensitiveValue(entry.key, entry.value);
                const show = expression || revealed[key] === true || !sensitive;
                return (
                  <tr key={`${section}-${position}`}>
                    <td>
                      <input
                        className="mcpi-input mcpi-miniInput"
                        value={entry.key}
                        spellCheck={false}
                        disabled={disabled}
                        aria-label={t('draftKey')}
                        onChange={(event) => onEdit(position, { key: event.target.value })}
                      />
                    </td>
                    <td>
                      <div className="mcpi-entryValue">
                        <input
                          className="mcpi-input mcpi-miniInput"
                          type={show ? 'text' : 'password'}
                          value={entry.value}
                          spellCheck={false}
                          disabled={disabled}
                          aria-label={t('draftValue')}
                          onChange={(event) => onEdit(position, { value: event.target.value })}
                        />
                        <button
                          type="button"
                          className="mcpi-iconButton mcpi-tinyButton"
                          onClick={() => onReveal(key)}
                          disabled={disabled || expression}
                          title={show ? t('hideValue') : t('showValue')}
                          aria-label={show ? t('hideValue') : t('showValue')}
                          aria-pressed={show}
                        >
                          <Icon name={show ? 'eyeOff' : 'eye'} />
                        </button>
                        <button
                          type="button"
                          className="mcpi-iconButton mcpi-tinyButton"
                          onClick={() => onConvert(position)}
                          disabled={disabled || expression}
                          title={t('convertToEnv')}
                          aria-label={t('convertToEnv')}
                        >
                          <Icon name="key" />
                        </button>
                      </div>
                      {expression && (
                        <div className="mcpi-meta mcpi-metaOk">{t('convertedHint')}</div>
                      )}
                      {!expression && sensitive && (
                        <div className="mcpi-meta mcpi-metaWarn">{t('secretValueHint')}</div>
                      )}
                      {!expression && !sensitive && hasPlaceholder(entry.value) && (
                        <div className="mcpi-meta">{t('placeholderHint')}</div>
                      )}
                    </td>
                    <td className="mcpi-colAction">
                      <button
                        type="button"
                        className="mcpi-iconButton mcpi-tinyButton"
                        onClick={() => onRemove(position)}
                        disabled={disabled}
                        title={t('removeEntry')}
                        aria-label={t('removeEntry')}
                      >
                        <Icon name="trash" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── conflict strategy picker ───────────────────────────────────────────────

export function StrategyPicker({
  t,
  value,
  onChange,
}: {
  t: Translate;
  value: ConflictStrategy;
  onChange: (value: ConflictStrategy) => void;
}) {
  return (
    <div className="mcpi-strategy">
      <span className="mcpi-strategyLabel">{t('strategyLabel')}</span>
      <div className="mcpi-segmented" role="radiogroup" aria-label={t('strategyLabel')}>
        {CONFLICT_STRATEGIES.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={value === option}
            className={`mcpi-segment${value === option ? ' mcpi-segmentActive' : ''}`}
            onClick={() => onChange(option)}
            title={t(strategyHintKey(option))}
          >
            {t(strategyLabelKey(option))}
          </button>
        ))}
      </div>
      <p className="mcpi-hint">{t(strategyHintKey(value))}</p>
    </div>
  );
}

// ── write-conflict banner ──────────────────────────────────────────────────

export function ConflictBanner({
  t,
  conflict,
  onRetry,
  onDismiss,
}: {
  t: Translate;
  conflict: ConflictState;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="mcpi-conflict" role="alert">
      <div className="mcpi-conflictHead">
        <Icon name="alert" />
        <strong>{t('conflictTitle')}</strong>
      </div>
      <p className="mcpi-hint">{t('conflictBody')}</p>
      <p className="mcpi-errorText mcpi-preWrap">{conflict.message}</p>
      {conflict.currentHash && (
        <p className="mcpi-hint">
          {t('conflictHash')}: <code className="mcpi-code">{conflict.currentHash.slice(0, 16)}…</code>
        </p>
      )}
      <div className="mcpi-actions">
        <button type="button" className="mcpi-button" onClick={onDismiss}>
          {t('dismiss')}
        </button>
        <button type="button" className="mcpi-button mcpi-primary" onClick={onRetry}>
          <Icon name="refresh" />
          {t('conflictRetry')}
        </button>
      </div>
    </div>
  );
}

// ── install result + activation polling ────────────────────────────────────

export function ResultCard({
  t,
  result,
  activation,
  onInstallAnother,
  onViewInstalled,
  onProbeMissing,
}: {
  t: Translate;
  result: InstallResponse;
  activation?: ActivationState;
  onInstallAnother: () => void;
  onViewInstalled: () => void;
  onProbeMissing: (name: string) => void;
}) {
  const outcome = installOutcome(result);
  const partial = outcome === 'partial' || outcome === 'empty';
  return (
    <div className={`mcpi-card ${partial ? 'mcpi-partial' : 'mcpi-done'}`}>
      <div className="mcpi-successHead">
        <span className={`mcpi-successIcon${partial ? ' mcpi-successIconWarn' : ''}`}>
          <Icon name={partial ? 'alert' : 'check'} />
        </span>
        <div>
          <h3 className="mcpi-cardTitle">
            {partial ? t('partialTitle') : t('doneTitle')}
          </h3>
          <p className="mcpi-hint">{partial ? t('partialHint') : t('reinstallHint')}</p>
        </div>
      </div>

      {result.file && (
        <div className="mcpi-kv">
          <span className="mcpi-kvLabel">{t('target')}</span>
          <code className="mcpi-code mcpi-breakable">{result.file}</code>
        </div>
      )}
      {result.installed && result.installed.length > 0 && (
        <div className="mcpi-kv">
          <span className="mcpi-kvLabel">{t('installedNames')}</span>
          <ChipRow values={result.installed} empty={t('none')} tone="tool" />
        </div>
      )}
      {result.updated && result.updated.length > 0 && (
        <div className="mcpi-kv">
          <span className="mcpi-kvLabel">{t('updatedNames')}</span>
          <ChipRow values={result.updated} empty={t('none')} />
        </div>
      )}
      {result.skipped && result.skipped.length > 0 && (
        <div className="mcpi-kv">
          <span className="mcpi-kvLabel">{t('skippedNames')}</span>
          <ul className="mcpi-warnList">
            {result.skipped.map((entry) => (
              <li key={`${entry.name}-${entry.code}`}>
                <code className="mcpi-code">{entry.name}</code> — {entry.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      {result.backupFile && (
        <div className="mcpi-kv">
          <span className="mcpi-kvLabel">{t('backupFile')}</span>
          <code className="mcpi-code mcpi-breakable">{result.backupFile}</code>
        </div>
      )}
      <p className="mcpi-doneMessage">{result.message}</p>

      {activation && (
        <div className={`mcpi-activation${activation.timedOut ? ' mcpi-activationWarn' : ''}`}>
          {activation.waiting ? (
            <>
              <span className="mcpi-spinner mcpi-spinnerSmall" aria-hidden="true" />
              <span>{t('activationWaiting')}</span>
            </>
          ) : (
            <>
              <Icon name="alert" />
              <div>
                <strong>{t('activationTimeout')}</strong>
                <p className="mcpi-hint">{t('activationTimeoutHint')}</p>
                <div className="mcpi-inline">
                  {activation.missing.map((name) => (
                    <button
                      key={name}
                      type="button"
                      className="mcpi-button mcpi-small"
                      onClick={() => onProbeMissing(name)}
                    >
                      <Icon name="play" />
                      {fill(t, 'activationTestOne', { name })}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {!activation && !partial && <p className="mcpi-hint">{t('doneTabHint')}</p>}
      <div className="mcpi-actions">
        <button type="button" className="mcpi-button" onClick={onInstallAnother}>
          {t('installAnother')}
        </button>
        <button type="button" className="mcpi-button mcpi-primary" onClick={onViewInstalled}>
          <Icon name="server" />
          {t('viewInstalled')}
        </button>
      </div>
    </div>
  );
}

// ── small presentational pieces ────────────────────────────────────────────

export function StatusStrip({ t, status }: { t: Translate; status: StatusState }) {
  if (status.error) {
    return (
      <div className="mcpi-status">
        <span className="mcpi-errorText">
          {t('statusError')}: {status.error}
        </span>
      </div>
    );
  }
  if (!status.value) {
    return <div className="mcpi-status">{t('loadingStatus')}</div>;
  }
  const { file, profile, existing, writable, hash, layerCounts, warnings, backups } = status.value;
  return (
    <div className="mcpi-status">
      <div className="mcpi-statusRow">
        <span className="mcpi-statusLabel">{t('target')}</span>
        <code className="mcpi-code mcpi-breakable">{file}</code>
        <span className={writable ? 'mcpi-okText' : 'mcpi-errorText'}>
          {writable ? t('writable') : t('readonly')}
        </span>
      </div>
      <div className="mcpi-statusRow">
        {profile && (
          <>
            <span className="mcpi-statusLabel">{t('profile')}</span>
            <span>{profile}</span>
          </>
        )}
        <span className="mcpi-statusLabel">{t('existing')}</span>
        <span>
          {existing.length > 0
            ? existing.map((server) => `${server.serverName} (${server.id})`).join(', ')
            : t('none')}
        </span>
      </div>
      <div className="mcpi-statusRow">
        <span className="mcpi-statusLabel">{t('layerCountsLabel')}</span>
        <span>{layerCountSummary(layerCounts, t)}</span>
        <span className="mcpi-statusLabel">{t('backupTitle')}</span>
        <span>{fill(t, 'summaryBackups', { n: backups.length })}</span>
        <span className="mcpi-statusLabel">{t('fileHash')}</span>
        <code className="mcpi-code" title={hash}>
          {hash === '' ? t('none') : `${hash.slice(0, 12)}…`}
        </code>
      </div>
      {warnings.length > 0 && (
        <div className="mcpi-statusRow">
          <span className="mcpi-statusLabel">{t('warnings')}</span>
          <span className="mcpi-warnText">{warnings.join('; ')}</span>
        </div>
      )}
    </div>
  );
}

export function StepBar({ t, step }: { t: Translate; step: number }) {
  const steps = [t('step1'), t('step2'), t('step3')];
  return (
    <div className="mcpi-steps" aria-label="progress">
      {steps.map((label, index) => (
        <Fragment key={label}>
          <div
            className={`mcpi-step${index === step ? ' mcpi-stepActive' : ''}${
              index < step ? ' mcpi-stepDone' : ''
            }`}
          >
            <span className="mcpi-stepDot">{index < step ? <Icon name="check" /> : index + 1}</span>
            <span className="mcpi-stepLabel">{label}</span>
          </div>
          {index < steps.length - 1 && (
            <span className={`mcpi-stepLine${index < step ? ' mcpi-stepLineDone' : ''}`} />
          )}
        </Fragment>
      ))}
    </div>
  );
}

export function SectionHead({
  icon,
  title,
  hint,
  aside,
  kind,
}: {
  icon: IconName;
  title: string;
  hint?: string;
  aside?: ReactNode;
  kind?: 'error';
}) {
  return (
    <div className="mcpi-sectionHead">
      <div className="mcpi-sectionTitleRow">
        <span className={`mcpi-sectionIcon${kind === 'error' ? ' mcpi-sectionIconError' : ''}`}>
          <Icon name={icon} />
        </span>
        <h3 className={`mcpi-cardTitle${kind === 'error' ? ' mcpi-errorText' : ''}`}>{title}</h3>
        {aside && <div className="mcpi-sectionAside">{aside}</div>}
      </div>
      {hint && <p className="mcpi-hint">{hint}</p>}
    </div>
  );
}

export function DetailItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mcpi-detail">
      <div className="mcpi-detailLabel">{label}</div>
      <div className="mcpi-detailValue">{children}</div>
    </div>
  );
}

export function ChipRow({
  values,
  empty,
  mono,
  tone,
}: {
  values: string[];
  empty: string;
  mono?: boolean;
  tone?: 'tool';
}) {
  if (values.length === 0) return <span className="mcpi-muted">{empty}</span>;
  return (
    <div className="mcpi-chipRow">
      {values.map((value) => (
        <code
          key={value}
          className={`mcpi-chip mcpi-chipSoft${mono ? ' mcpi-chipMono' : ''}${
            tone === 'tool' ? ' mcpi-chipTool' : ''
          }`}
          title={value}
        >
          {value}
        </code>
      ))}
    </div>
  );
}

export function TransportBadge({ transport }: { transport: string }) {
  const known = transport === 'stdio' || transport === 'streamable-http';
  return (
    <span className={`mcpi-transport${known ? '' : ' mcpi-transportUnknown'}`} title={transport}>
      {transport === 'streamable-http' ? 'http' : transport}
    </span>
  );
}

export function LayerBadge({ t, layer }: { t: Translate; layer: InstalledServer['layer'] }) {
  const text =
    layer === 'profile'
      ? t('layerProfile')
      : layer === 'home'
        ? t('layerHome')
        : layer === 'bundle'
          ? t('layerBundle')
          : t('layerUnknown');
  return <span className={`mcpi-layer mcpi-layer-${layer}`}>{text}</span>;
}

export function StatusPill({ t, active }: { t: Translate; active: boolean }) {
  return (
    <span className={`mcpi-statusPill${active ? ' mcpi-statusPillOn' : ''}`}>
      <span className="mcpi-dot" />
      {active ? t('connected') : t('inactive')}
    </span>
  );
}

function RiskChip({ t, level }: { t: Translate; level: RiskLevel }) {
  const label =
    level === 'blocked'
      ? t('riskBlocked')
      : level === 'high'
        ? t('riskHigh')
        : level === 'warning'
          ? t('riskWarning')
          : t('riskNone');
  return (
    <span className={`mcpi-chip mcpi-chip-${level}`}>
      <span className="mcpi-dot" />
      {label}
    </span>
  );
}

export function Icon({ name, className }: { name: IconName; className?: string }) {
  const content: Record<IconName, ReactNode> = {
    refresh: <path d="M13 8a5 5 0 1 1-1.46-3.54M13 3v3h-3" />,
    server: (
      <>
        <rect x="2.5" y="2.5" width="11" height="4.4" rx="1" />
        <rect x="2.5" y="9.1" width="11" height="4.4" rx="1" />
        <circle cx="4.9" cy="4.7" r="0.6" fill="currentColor" stroke="none" />
        <circle cx="4.9" cy="11.3" r="0.6" fill="currentColor" stroke="none" />
      </>
    ),
    plus: <path d="M8 3v10M3 8h10" />,
    edit: <path d="m3 11.8.8-3.1L10.9 1.6a1.4 1.4 0 0 1 2 2L5.8 10.7zM8.5 4l2.5 2.5M3 14h10" />,
    trash: <><path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 9h4.8l.6-9M6.5 6.5v5M9.5 6.5v5" /></>,
    save: <><path d="M3 2.5h8l2 2v9H3zM5 2.5v4h5v-4M5.5 13.5v-4h5v4" /></>,
    close: <path d="m4 4 8 8M12 4l-8 8" />,
    search: (
      <>
        <circle cx="7" cy="7" r="4" />
        <path d="m10 10 3 3" />
      </>
    ),
    chevron: <path d="m6 4 4 4-4 4" />,
    check: <path d="m3.5 8.5 3 3 6-7" />,
    alert: (
      <>
        <path d="M8 2.6 14 13H2z" />
        <path d="M8 6.6v3" />
        <circle cx="8" cy="11.4" r="0.5" fill="currentColor" stroke="none" />
      </>
    ),
    plug: <path d="M6 2v3M10 2v3M4.5 5h7v2a3.5 3.5 0 0 1-7 0zM8 10.5V14" />,
    file: <path d="M4 2h5l3 3v9H4zM9 2v3h3" />,
    link: (
      <path d="M6.5 9.5 9.5 6.5M7 4.5 8.2 3.3a2.5 2.5 0 0 1 3.5 3.5L10.5 8M5.5 8 4.3 9.2a2.5 2.5 0 0 0 3.5 3.5L9 11.5" />
    ),
    scroll: <path d="M8 2v12M5 5l3-3 3 3M5 11l3 3 3-3" />,
    play: <path d="M5 3.2 12.4 8 5 12.8z" />,
    eye: (
      <>
        <path d="M1.6 8S3.9 3.8 8 3.8 14.4 8 14.4 8 12.1 12.2 8 12.2 1.6 8 1.6 8z" />
        <circle cx="8" cy="8" r="1.9" />
      </>
    ),
    eyeOff: (
      <>
        <path d="M2.2 4.4C1.8 5.2 1.6 8 1.6 8S3.9 12.2 8 12.2c1 0 1.9-.2 2.7-.6M6.2 4c.6-.14 1.2-.2 1.8-.2 4.1 0 6.4 4.2 6.4 4.2s-.9 1.6-2.4 2.7" />
        <path d="m2.5 2.5 11 11" />
      </>
    ),
    key: (
      <>
        <circle cx="5.4" cy="10.6" r="3" />
        <path d="m7.6 8.4 5.6-5.6M11 4l1.8 1.8M9.2 5.8l1.4 1.4" />
      </>
    ),
    copy: (
      <>
        <rect x="5.5" y="5.5" width="8" height="8" rx="1.2" />
        <path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" />
      </>
    ),
    download: <path d="M8 2v8M4.8 7 8 10.2 11.2 7M2.5 12.5h11" />,
    history: (
      <>
        <path d="M2.4 8a5.6 5.6 0 1 0 1.7-4M2 2.4V6h3.6" />
        <path d="M8 5v3.3l2.2 1.3" />
      </>
    ),
  };
  return (
    <svg
      className={`mcpi-icon${className ? ` ${className}` : ''}`}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {content[name]}
    </svg>
  );
}
