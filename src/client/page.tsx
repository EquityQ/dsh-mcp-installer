/**
 * Minimalist Settings → "dsh-mcp-installer" page.
 *
 * Two views:
 *  - Installed: live MCP servers with search, filters, inline details,
 *    connection probing, enable/disable, editing, backups and export.
 *  - Install: paste / file / URL → editable safety preview → write.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type {
  AssessResponse,
  ConflictStrategy,
  InstallResponse,
  InstalledServer,
  McpServerSpec,
  ParseResponse,
  ParseWarning,
  ServersResponse,
  SourceKind,
  StatusResponse,
} from '../types.js';
import type { Translate } from './locale.js';
import { CSS } from './styles.js';
import {
  ApiError,
  acknowledgementToken,
  argsFromText,
  buildMapPatch,
  canProbe,
  checkServerName,
  draftFromSpec,
  errorMessage,
  fill,
  filterInstalledServers,
  formatTarget,
  isRiskAssessment,
  nameWasNormalized,
  request,
  sourceLabel,
  specFingerprint,
  specFromDraft,
  specFromInstalled,
  toEnvironmentExpression,
} from './helpers.js';
import type {
  ActivationState,
  ConflictState,
  DraftEntry,
  EditDraft,
  InstalledLayerFilter,
  InstalledState,
  InstalledStatusFilter,
  NameIssue,
  PreviewDraft,
  PreviewRow,
  StatusState,
} from './helpers.js';
import {
  BackupsPanel,
  ChipRow,
  ConflictBanner,
  DetailItem,
  EnableSwitch,
  EntryTable,
  ExportPanel,
  Icon,
  LayerBadge,
  PreviewTableRow,
  ProbePanel,
  ResultCard,
  StatusPill,
  StatusStrip,
  StepBar,
  StrategyPicker,
  TransportBadge,
} from './components.js';

type Tab = 'installed' | 'install';
type Phase = 'idle' | 'parsing' | 'preview' | 'installing' | 'done' | 'error';

export interface McpInstallerPageProps {
  t?: Translate;
  close?: () => void;
}

export function McpInstallerPage(props: McpInstallerPageProps) {
  const t: Translate = typeof props.t === 'function' ? props.t : (key) => key;

  const [tab, setTab] = useState<Tab>('installed');
  const [phase, setPhase] = useState<Phase>('idle');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [warningDetails, setWarningDetails] = useState<ParseWarning[]>([]);
  const [source, setSource] = useState<SourceKind>('paste');
  const [error, setError] = useState('');
  const [result, setResult] = useState<InstallResponse | undefined>();
  const [status, setStatus] = useState<StatusState>({});
  const [installed, setInstalled] = useState<InstalledState>({ loading: true });
  const [strategy, setStrategy] = useState<ConflictStrategy>('skip');
  const [conflict, setConflict] = useState<ConflictState | undefined>();
  const [reassessing, setReassessing] = useState(false);
  const [activation, setActivation] = useState<ActivationState | undefined>();
  const [probeSeed, setProbeSeed] = useState<
    { spec: McpServerSpec; key: string; installed?: { id: string; serverName: string } } | undefined
  >();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const expectHash = useRef<string | undefined>(undefined);

  const loadStatus = useCallback(() => {
    request<StatusResponse>('status')
      .then((value) => {
        expectHash.current = value.hash;
        setStatus({ value });
      })
      .catch((reason: unknown) => setStatus({ error: errorMessage(reason) }));
  }, []);

  const loadServers = useCallback(async () => {
    setInstalled((current) => ({ ...current, loading: true, error: undefined }));
    try {
      const data = await request<ServersResponse>('servers');
      setInstalled({ data, loading: false });
      return data;
    } catch (reason) {
      setInstalled((current) => ({
        ...current,
        loading: false,
        error: errorMessage(reason),
      }));
      return undefined;
    }
  }, []);

  const refreshAll = useCallback(() => {
    loadStatus();
    void loadServers();
  }, [loadServers, loadStatus]);

  useEffect(() => {
    refreshAll();
    return () => {
      if (refreshTimer.current !== undefined) clearTimeout(refreshTimer.current);
      if (pollTimer.current !== undefined) clearTimeout(pollTimer.current);
    };
  }, [refreshAll]);

  const applyPreview = useCallback(
    (payload: ParseResponse) => {
      if (!payload.risks || typeof payload.risks !== 'object' || Array.isArray(payload.risks)) {
        throw new Error(t('invalidRiskAssessment'));
      }
      const nextRows = payload.specs.map((spec) => {
        if (!Object.hasOwn(payload.risks, spec.name)) {
          throw new Error(fill(t, 'missingRiskAssessment', { name: spec.name }));
        }
        const risk: unknown = payload.risks[spec.name];
        if (!isRiskAssessment(risk)) throw new Error(t('invalidRiskAssessment'));
        return {
          spec,
          draft: draftFromSpec(spec),
          risk,
          include: risk.installable,
          ack: false,
          original: spec,
        };
      });
      setRows(nextRows);
      setWarnings(payload.warnings);
      setWarningDetails(payload.warningDetails ?? []);
      setSource(payload.source);
      setError('');
      setConflict(undefined);
      setResult(undefined);
      setActivation(undefined);
      setPhase('preview');
    },
    [t],
  );

  const fail = useCallback((reason: unknown) => {
    setError(errorMessage(reason));
    setPhase('error');
  }, []);

  const parseText = useCallback(async () => {
    if (!text.trim()) {
      setError(t('emptyInput'));
      setPhase('error');
      return;
    }
    setPhase('parsing');
    try {
      applyPreview(await request<ParseResponse>('parse', { raw: text, type: 'text' }));
    } catch (reason) {
      fail(reason);
    }
  }, [applyPreview, fail, t, text]);

  const parseUrl = useCallback(async () => {
    if (!url.trim()) {
      setError(t('invalidUrl'));
      setPhase('error');
      return;
    }
    setPhase('parsing');
    try {
      applyPreview(await request<ParseResponse>('parse', { url: url.trim(), type: 'url' }));
    } catch (reason) {
      fail(reason);
    }
  }, [applyPreview, fail, t, url]);

  const pickFile = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      setFileName(file.name);
      try {
        setText(await file.text());
        setError('');
      } catch {
        setError(t('readFileFailed'));
        setPhase('error');
      }
    },
    [t],
  );

  const toggleInclude = useCallback((index: number) => {
    setRows((current) =>
      current.map((row, rowIndex) =>
        rowIndex === index && row.risk.installable ? { ...row, include: !row.include } : row,
      ),
    );
  }, []);

  const toggleAck = useCallback((index: number) => {
    setRows((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, ack: !row.ack } : row)),
    );
  }, []);

  const setAllIncluded = useCallback((include: boolean) => {
    setRows((current) =>
      current.map((row) => ({ ...row, include: include && row.risk.installable })),
    );
  }, []);

  const assessSpecs = useCallback(
    async (specs: McpServerSpec[]) => {
      setReassessing(true);
      try {
        const payload = await request<AssessResponse>('assess', { specs });
        const invalidByName = new Map<string, string>();
        const invalidByIndex = new Map<number, string>();
        for (const item of payload.invalid ?? []) {
          invalidByIndex.set(item.index, item.error);
          if (item.name) invalidByName.set(item.name, item.error);
        }
        setRows((current) =>
          current.map((row, index) => {
            const issue =
              invalidByIndex.get(index) ?? invalidByName.get(row.spec.name) ?? undefined;
            const risk: unknown = Object.hasOwn(payload.risks ?? {}, row.spec.name)
              ? payload.risks[row.spec.name]
              : undefined;
            if (!isRiskAssessment(risk)) {
              return {
                ...row,
                issue: issue ?? t('invalidRiskAssessment'),
                include: false,
                ack: false,
                risk: {
                  ...row.risk,
                  level: 'blocked',
                  installable: false,
                  requiresAcknowledgement: false,
                },
              };
            }
            return {
              ...row,
              risk,
              issue,
              include: risk.installable ? row.include : false,
              ack: risk.requiresAcknowledgement ? row.ack : false,
            };
          }),
        );
      } catch (reason) {
        setError(errorMessage(reason));
      } finally {
        setReassessing(false);
      }
    },
    [t],
  );

  const assessTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const scheduleAssess = useCallback(
    (specs: McpServerSpec[]) => {
      if (assessTimer.current !== undefined) clearTimeout(assessTimer.current);
      assessTimer.current = setTimeout(() => {
        assessTimer.current = undefined;
        void assessSpecs(specs);
      }, 400);
    },
    [assessSpecs],
  );
  useEffect(
    () => () => {
      if (assessTimer.current !== undefined) clearTimeout(assessTimer.current);
    },
    [],
  );

  const reassess = useCallback(() => assessSpecs(rows.map((row) => row.spec)), [assessSpecs, rows]);

  const updateDraft = useCallback(
    (index: number, draft: PreviewDraft) => {
      let nextSpecs: McpServerSpec[] = [];
      setRows((current) => {
        const next = current.map((row, rowIndex) => {
          if (rowIndex !== index) return row;
          const spec = specFromDraft(row.original, draft);
          const changed = specFingerprint(spec) !== specFingerprint(row.spec);
          return {
            ...row,
            draft,
            spec,
            ack: changed ? false : row.ack,
          };
        });
        nextSpecs = next.map((row) => row.spec);
        return next;
      });
      scheduleAssess(nextSpecs);
    },
    [scheduleAssess],
  );

  const convertRowValue = useCallback(
    (index: number, section: 'env' | 'headers', entryIndex: number) => {
      let nextSpecs: McpServerSpec[] = [];
      setRows((current) => {
        const next = current.map((row, rowIndex) => {
          if (rowIndex !== index) return row;
          const entries = row.draft[section].map((entry, position) =>
            position === entryIndex
              ? { ...entry, value: toEnvironmentExpression(entry.value, entry.key) }
              : entry,
          );
          const draft: PreviewDraft = { ...row.draft, [section]: entries };
          const spec = specFromDraft(row.original, draft);
          const changed = specFingerprint(spec) !== specFingerprint(row.spec);
          return { ...row, draft, spec, ack: changed ? false : row.ack };
        });
        nextSpecs = next.map((row) => row.spec);
        return next;
      });
      scheduleAssess(nextSpecs);
    },
    [scheduleAssess],
  );

  const included = useMemo(
    () => rows.filter((row) => row.include && row.risk.installable),
    [rows],
  );
  const blockedIncluded = useMemo(
    () => rows.filter((row) => row.include && !row.risk.installable),
    [rows],
  );
  const pendingAck = useMemo(
    () => included.filter((row) => row.risk.requiresAcknowledgement && !row.ack),
    [included],
  );
  const nameIssues = useMemo(() => {
    const names = rows.map((row) => row.spec.name);
    const issues = new Map<number, NameIssue>();
    rows.forEach((row, index) => {
      const others = names.filter((_, otherIndex) => otherIndex !== index);
      const issue = checkServerName(row.draft.name, others);
      if (issue !== undefined) issues.set(index, issue);
    });
    return issues;
  }, [rows]);
  const invalidDraftCount = nameIssues.size;
  const highRiskCount = useMemo(
    () => rows.filter((row) => row.risk.level === 'high').length,
    [rows],
  );
  const blockedCount = useMemo(
    () => rows.filter((row) => !row.risk.installable).length,
    [rows],
  );
  const canInstall =
    included.length > 0 &&
    blockedIncluded.length === 0 &&
    pendingAck.length === 0 &&
    invalidDraftCount === 0;

  const pollActivation = useCallback(
    (names: string[]) => {
      if (pollTimer.current !== undefined) clearTimeout(pollTimer.current);
      const startedAt = Date.now();
      const activeNames = new Set(names);
      setActivation({ names, waiting: true, startedAt, timedOut: false, missing: names });

      const tick = async () => {
        const data = await loadServers();
        if (data) {
          const rowsForNames = data.servers.filter((server) => activeNames.has(server.serverName));
          const missing = names.filter(
            (name) => !rowsForNames.some((server) => server.serverName === name && server.active),
          );
          const elapsed = Date.now() - startedAt;
          if (missing.length === 0) {
            setActivation(undefined);
            pollTimer.current = undefined;
            return;
          }
          setActivation({ names, waiting: elapsed < 15_000, startedAt, timedOut: false, missing });
          if (elapsed >= 15_000) {
            setActivation({ names, waiting: false, startedAt, timedOut: true, missing });
            pollTimer.current = undefined;
            return;
          }
        } else if (Date.now() - startedAt >= 15_000) {
          setActivation({ names, waiting: false, startedAt, timedOut: true, missing: names });
          pollTimer.current = undefined;
          return;
        }
        pollTimer.current = setTimeout(() => void tick(), 1200);
      };

      pollTimer.current = setTimeout(() => void tick(), 1200);
    },
    [loadServers],
  );

  const noteConflict = useCallback(
    (reason: unknown, action: ConflictState['action']): boolean => {
      if (!(reason instanceof ApiError)) return false;
      if (reason.payload.conflict !== true) return false;
      const currentHash =
        typeof reason.payload.currentHash === 'string' ? reason.payload.currentHash : undefined;
      expectHash.current = currentHash;
      setConflict({ action, message: reason.message, currentHash });
      loadStatus();
      return true;
    },
    [loadStatus],
  );

  const install = useCallback(
    async (retryHash?: string) => {
      if (!canInstall) {
        setError(t('nothingSelected'));
        setPhase('error');
        return;
      }
      setPhase('installing');
      setConflict(undefined);
      const writes = included.map((row) => row.spec);
      try {
        const payload = await request<InstallResponse>('install', {
          specs: writes,
          acknowledged: included
            .filter((row) => row.risk.requiresAcknowledgement && row.ack)
            .map((row) => acknowledgementToken(row.spec)),
          strategy,
          expectHash: retryHash ?? expectHash.current,
        });
        setResult(payload);
        setPhase('done');
        loadStatus();
        const written = [...(payload.installed ?? []), ...(payload.updated ?? [])];
        if (written.length > 0) {
          pollActivation(written);
        } else if ((payload.skipped?.length ?? 0) === 0 && writes.length > 0) {
          pollActivation(writes.map((spec) => spec.name));
        } else {
          refreshTimer.current = setTimeout(() => void loadServers(), 1500);
        }
      } catch (reason) {
        if (noteConflict(reason, 'install')) {
          setPhase('preview');
          return;
        }
        fail(reason);
      }
    },
    [
      canInstall,
      fail,
      included,
      loadServers,
      loadStatus,
      noteConflict,
      pollActivation,
      strategy,
      t,
    ],
  );

  const resetWizard = useCallback(() => {
    setText('');
    setUrl('');
    setFileName('');
    setRows([]);
    setWarnings([]);
    setWarningDetails([]);
    setError('');
    setResult(undefined);
    setConflict(undefined);
    setActivation(undefined);
    setPhase('idle');
    if (pollTimer.current !== undefined) {
      clearTimeout(pollTimer.current);
      pollTimer.current = undefined;
    }
  }, []);

  const backToInstalled = useCallback(() => {
    void loadServers();
    setTab('installed');
  }, [loadServers]);

  const wizardStep: number =
    phase === 'done' ? 2 : phase === 'preview' || phase === 'installing' || phase === 'error' ? 1 : 0;

  return (
    <div className="mcpi-root">
      <style>{CSS}</style>
      <header className="mcpi-topBar">
        <div className="mcpi-titleGroup">
          <h2 className="mcpi-title">
            <Icon name="plug" className="mcpi-titleIcon" />
            {t('title')}
          </h2>
          {status.value?.profile && (
            <span className="mcpi-profilePill">{status.value.profile}</span>
          )}
        </div>
        <div className="mcpi-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'installed'}
            className={`mcpi-tab${tab === 'installed' ? ' mcpi-tabActive' : ''}`}
            onClick={() => setTab('installed')}
          >
            <span>{t('tabsInstalled')}</span>
            <span className="mcpi-tabBadge">{installed.data?.servers.length ?? '·'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'install'}
            className={`mcpi-tab${tab === 'install' ? ' mcpi-tabActive' : ''}`}
            onClick={() => setTab('install')}
          >
            <Icon name="plus" />
            <span>{t('tabsInstall')}</span>
          </button>
        </div>
      </header>

      <StatusStrip t={t} status={status} />

      {tab === 'installed' ? (
        <InstalledPanel
          t={t}
          state={installed}
          status={status}
          onRefresh={refreshAll}
          onGoInstall={() => setTab('install')}
        />
      ) : (
        <>
          {phase === 'idle' && (
            <div className="mcpi-card">
              <div className="mcpi-toolbar">
                <StepBar t={t} step={wizardStep} />
                {text.length > 0 && (
                  <span className="mcpi-charCount">{fill(t, 'charCount', { n: text.length })}</span>
                )}
              </div>
              <textarea
                className="mcpi-textarea"
                spellCheck={false}
                placeholder={t('pastePlaceholder')}
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
              <div className="mcpi-inline">
                <button
                  type="button"
                  className="mcpi-button mcpi-small"
                  onClick={() => fileRef.current?.click()}
                >
                  <Icon name="file" />
                  {t('fileButton')}
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,.yaml,.yml,.toml,.md,.markdown,.txt"
                  className="mcpi-fileInput"
                  onChange={pickFile}
                />
                {fileName && <span className="mcpi-hint">{fileName}</span>}
                <span className="mcpi-spacer" />
                <button type="button" className="mcpi-button mcpi-primary" onClick={parseText}>
                  {t('parseText')}
                </button>
              </div>

              <div className="mcpi-divider" />

              <div className="mcpi-urlRow">
                <Icon name="link" />
                <input
                  className="mcpi-input"
                  type="url"
                  spellCheck={false}
                  placeholder={t('urlPlaceholder')}
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void parseUrl();
                  }}
                />
                <button type="button" className="mcpi-button" onClick={parseUrl}>
                  {t('parseUrl')}
                </button>
              </div>
            </div>
          )}

          {phase === 'parsing' && (
            <div className="mcpi-card mcpi-center">
              <span className="mcpi-spinner" aria-hidden="true" />
              <span>{t('parsing')}</span>
            </div>
          )}

          {(phase === 'preview' || phase === 'installing') && (
            <div className="mcpi-card">
              <div className="mcpi-toolbar">
                <div className="mcpi-toolbarLeft">
                  <StepBar t={t} step={wizardStep} />
                  <span className="mcpi-statLine">
                    {fill(t, 'previewSummary', {
                      n: rows.length,
                      h: highRiskCount,
                      b: blockedCount,
                    })}
                  </span>
                  <span className="mcpi-stat mcpi-statMuted">{sourceLabel(t, source)}</span>
                </div>
                {rows.length > 0 && (
                  <div className="mcpi-toolbarRight">
                    <button
                      type="button"
                      className="mcpi-button mcpi-small"
                      onClick={() => setAllIncluded(true)}
                    >
                      {t('selectAll')}
                    </button>
                    <button
                      type="button"
                      className="mcpi-button mcpi-small"
                      onClick={() => setAllIncluded(false)}
                    >
                      {t('clearAll')}
                    </button>
                    <button
                      type="button"
                      className="mcpi-iconButton mcpi-tinyButton"
                      onClick={() => {
                        void reassess();
                      }}
                      disabled={phase === 'installing' || reassessing}
                      title={reassessing ? t('reassessing') : t('reassess')}
                      aria-label={t('reassess')}
                    >
                      <Icon name="refresh" className={reassessing ? 'mcpi-spin' : undefined} />
                    </button>
                  </div>
                )}
              </div>

              {conflict && (
                <ConflictBanner
                  t={t}
                  conflict={conflict}
                  onRetry={() => {
                    setConflict(undefined);
                    void install(conflict.currentHash);
                  }}
                  onDismiss={() => setConflict(undefined)}
                />
              )}

              {warnings.length > 0 && (
                <details className="mcpi-warnBox">
                  <summary className="mcpi-warnTitle">
                    {fill(t, 'warningsMore', { n: warnings.length })}
                  </summary>
                  <ul className="mcpi-warnList">
                    {warnings.map((warning, index) => (
                      <li key={`${index}-${warning.slice(0, 24)}`}>{warning}</li>
                    ))}
                  </ul>
                </details>
              )}

              {rows.length === 0 ? (
                <div className="mcpi-empty">
                  <Icon name="alert" className="mcpi-emptyIcon" />
                  <div className="mcpi-emptyTitle">{t('noSpecs')}</div>
                  <p className="mcpi-hint">{t('noSpecsHint')}</p>
                </div>
              ) : (
                <>
                  {blockedIncluded.length > 0 && (
                    <p className="mcpi-errorText">{t('blockedHint')}</p>
                  )}
                  {pendingAck.length > 0 && <p className="mcpi-warnText">{t('highRiskHint')}</p>}
                  {invalidDraftCount > 0 && (
                    <p className="mcpi-errorText">{t('nameIssuesHint')}</p>
                  )}
                  <div className="mcpi-tableWrap">
                    <table className="mcpi-table mcpi-previewTable">
                      <thead>
                        <tr>
                          <th className="mcpi-colInclude">{t('colInclude')}</th>
                          <th>{t('colName')}</th>
                          <th>{t('colTarget')}</th>
                          <th>{t('colRisk')}</th>
                          <th className="mcpi-colChevron" />
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row, index) => (
                          <PreviewTableRow
                            key={`${index}-${row.original.name}`}
                            t={t}
                            index={index}
                            row={row}
                            nameIssue={nameIssues.get(index)}
                            disabled={phase === 'installing'}
                            normalized={nameWasNormalized(
                              row.original.name,
                              warnings,
                              warningDetails,
                            )}
                            onToggleInclude={() => toggleInclude(index)}
                            onToggleAck={() => toggleAck(index)}
                            onDraftChange={(draft) => updateDraft(index, draft)}
                            onConvert={(section, entryIndex) =>
                              convertRowValue(index, section, entryIndex)
                            }
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <div className="mcpi-previewFooter">
                {rows.length > 0 ? (
                  <StrategyPicker t={t} value={strategy} onChange={setStrategy} />
                ) : (
                  <span />
                )}
                <div className="mcpi-actions">
                  <button
                    type="button"
                    className="mcpi-button"
                    onClick={resetWizard}
                    disabled={phase === 'installing'}
                  >
                    {t('backToEdit')}
                  </button>
                  <button
                    type="button"
                    className="mcpi-button mcpi-primary"
                    onClick={() => void install()}
                    disabled={!canInstall || phase === 'installing'}
                  >
                    {phase === 'installing' ? (
                      <>
                        <span className="mcpi-spinner mcpi-spinnerSmall" aria-hidden="true" />
                        {t('installing')}
                      </>
                    ) : (
                      t('installButton')
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {phase === 'done' && result && (
            <ResultCard
              t={t}
              result={result}
              activation={activation}
              onInstallAnother={resetWizard}
              onViewInstalled={backToInstalled}
              onProbeMissing={(name) => {
                const server = installed.data?.servers.find((item) => item.serverName === name);
                const spec = server ? specFromInstalled(server) : undefined;
                if (spec && server) {
                  setProbeSeed({
                    spec,
                    key: `activation-${name}`,
                    installed: { id: server.id, serverName: server.serverName },
                  });
                }
              }}
            />
          )}

          {probeSeed && (
            <ProbePanel
              key={probeSeed.key}
              t={t}
              spec={probeSeed.spec}
              installed={probeSeed.installed}
              onClose={() => setProbeSeed(undefined)}
            />
          )}

          {phase === 'error' && (
            <div className="mcpi-card mcpi-error">
              <div className="mcpi-inline">
                <Icon name="alert" />
                <strong className="mcpi-errorText">{t('errorTitle')}</strong>
              </div>
              <p className="mcpi-errorText mcpi-preWrap">{error}</p>
              <div className="mcpi-actions">
                <button
                  type="button"
                  className="mcpi-button"
                  onClick={() => {
                    setError('');
                    setPhase(rows.length > 0 ? 'preview' : 'idle');
                  }}
                >
                  {t('retry')}
                </button>
                <button type="button" className="mcpi-button" onClick={resetWizard}>
                  {t('dismiss')}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── installed servers view ─────────────────────────────────────────────────

function InstalledPanel({
  t,
  state,
  status,
  onRefresh,
  onGoInstall,
}: {
  t: Translate;
  state: InstalledState;
  status: StatusState;
  onRefresh: () => void;
  onGoInstall: () => void;
}) {
  const [query, setQuery] = useState('');
  const [layerFilter, setLayerFilter] = useState<InstalledLayerFilter>('all');
  const [statusFilter, setStatusFilter] = useState<InstalledStatusFilter>('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [editing, setEditing] = useState<EditDraft | undefined>();
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [deleting, setDeleting] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [conflict, setConflict] = useState<ConflictState | undefined>();
  const [probe, setProbe] = useState<
    { spec: McpServerSpec; key: string; installed: { id: string; serverName: string } } | undefined
  >();
  const [subPanel, setSubPanel] = useState<'none' | 'backups' | 'export'>('none');
  const currentHash = status.value?.hash;
  const backupCount = status.value?.backups.length ?? 0;

  const noteConflict = (
    reason: unknown,
    action: ConflictState['action'],
    retry: (hash?: string) => void,
  ): boolean => {
    if (!(reason instanceof ApiError) || reason.payload.conflict !== true) return false;
    setConflict({
      action,
      message: reason.message,
      currentHash:
        typeof reason.payload.currentHash === 'string' ? reason.payload.currentHash : undefined,
      retry,
    });
    return true;
  };

  const startEdit = (server: InstalledServer) => {
    setDeleteError('');
    setRevealed({});
    setEditing({
      id: server.id,
      serverName: server.serverName,
      transport: server.transport,
      command: server.command ?? '',
      args: (server.args ?? []).join('\n'),
      url: server.url ?? '',
      existingKeys: server.transport === 'stdio' ? [...server.envKeys] : [...server.headerKeys],
      removeKeys: [],
      toEnvKeys: [],
      replaceValues: {},
      addedEntries: [],
      acknowledged: false,
      acknowledgementRequired: false,
      acknowledgementToken: undefined,
      saving: false,
    });
  };

  const mutateEditing = (patch: Partial<EditDraft>) => {
    setEditing((current) =>
      current
        ? {
            ...current,
            ...patch,
            acknowledged: false,
            acknowledgementRequired: false,
            acknowledgementToken: undefined,
            error: undefined,
          }
        : undefined,
    );
  };

  const saveEdit = async (retryHash?: string) => {
    if (!editing) return;
    const spec: McpServerSpec =
      editing.transport === 'stdio'
        ? {
            name: editing.serverName,
            transport: 'stdio',
            command: editing.command.trim(),
            args: argsFromText(editing.args),
            source: 'paste',
          }
        : {
            name: editing.serverName,
            transport: 'streamable-http',
            url: editing.url.trim(),
            source: 'paste',
          };
    const mapPatch = buildMapPatch(editing);
    setEditing({ ...editing, saving: true, error: undefined });
    try {
      await request<InstallResponse>('update', {
        id: editing.id,
        serverName: editing.serverName,
        spec,
        acknowledged:
          editing.acknowledged && editing.acknowledgementToken
            ? [editing.acknowledgementToken]
            : [],
        expectHash: retryHash ?? currentHash,
        ...(mapPatch ? { mapPatch } : {}),
      });
      setEditing(undefined);
      setConflict(undefined);
      onRefresh();
    } catch (reason) {
      if (reason instanceof ApiError && reason.payload.acknowledgementRequired === true) {
        const token =
          typeof reason.payload.acknowledgementToken === 'string'
            ? reason.payload.acknowledgementToken
            : undefined;
        setEditing({
          ...editing,
          acknowledgementRequired: true,
          acknowledgementToken: token,
          acknowledged: false,
          error: t('editAckRequired'),
          saving: false,
        });
        return;
      }
      if (
        noteConflict(reason, 'update', (nextHash) => {
          onRefresh();
          void saveEdit(nextHash);
        })
      ) {
        setEditing({ ...editing, saving: false, error: undefined });
        return;
      }
      setEditing({
        ...editing,
        error: errorMessage(reason),
        saving: false,
      });
    }
  };

  const deleteServer = async (server: InstalledServer, retryHash?: string) => {
    if (retryHash === undefined) {
      if (!window.confirm(fill(t, 'confirmDelete', { name: server.serverName }))) return;
    }
    setDeleting(server.id);
    setDeleteError('');
    setConflict(undefined);
    try {
      await request<InstallResponse>('delete', {
        id: server.id,
        serverName: server.serverName,
        expectHash: retryHash ?? currentHash,
      });
      setExpanded(null);
      setEditing(undefined);
      onRefresh();
    } catch (reason) {
      if (
        noteConflict(reason, 'delete', (nextHash) => {
          onRefresh();
          void deleteServer(server, nextHash);
        })
      ) {
        setDeleting(null);
        return;
      }
      setDeleteError(errorMessage(reason));
    } finally {
      setDeleting(null);
    }
  };

  const toggleServer = async (server: InstalledServer, retryHash?: string) => {
    setToggling(server.id);
    setDeleteError('');
    setConflict(undefined);
    try {
      await request<InstallResponse>('toggle', {
        id: server.id,
        serverName: server.serverName,
        disabled: !server.disabled,
        expectHash: retryHash ?? currentHash,
      });
      onRefresh();
    } catch (reason) {
      if (
        noteConflict(reason, 'toggle', (nextHash) => {
          onRefresh();
          void toggleServer(server, nextHash);
        })
      ) {
        setToggling(null);
        return;
      }
      setDeleteError(errorMessage(reason));
    } finally {
      setToggling(null);
    }
  };

  const probeServer = (server: InstalledServer) => {
    const spec = specFromInstalled(server);
    if (!spec || !canProbe(spec)) return;
    setProbe({
      spec,
      key: `${server.id}:${Date.now()}`,
      installed: { id: server.id, serverName: server.serverName },
    });
  };

  const servers = state.data?.servers ?? [];
  const filtered = useMemo(
    () =>
      filterInstalledServers(servers, {
        query,
        layer: layerFilter,
        status: statusFilter,
      }),
    [layerFilter, query, servers, statusFilter],
  );

  const activeCount = servers.filter((server) => server.active).length;
  const toolTotal = servers.reduce((sum, server) => sum + server.toolCount, 0);
  const distinctLayers = useMemo(() => new Set(servers.map((server) => server.layer)).size, [servers]);

  const statSummary = useMemo(() => {
    if (servers.length === 0) return '';
    const parts = [fill(t, 'summaryActive', { n: activeCount })];
    if (state.data?.toolsAvailable && toolTotal > 0) {
      parts.push(fill(t, 'summaryTools', { n: toolTotal }));
    }
    return parts.join(' · ');
  }, [activeCount, servers.length, state.data?.toolsAvailable, t, toolTotal]);

  return (
    <section className="mcpi-card">
      <div className="mcpi-toolbar">
        <div className="mcpi-toolbarLeft">
          {servers.length > 0 && (
            <>
              <label className="mcpi-search">
                <Icon name="search" />
                <input
                  type="search"
                  value={query}
                  spellCheck={false}
                  placeholder={t('searchPlaceholder')}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              {(distinctLayers > 1 || layerFilter !== 'all') && (
                <select
                  className="mcpi-select"
                  aria-label={t('colLayer')}
                  value={layerFilter}
                  onChange={(event) => setLayerFilter(event.target.value as InstalledLayerFilter)}
                >
                  <option value="all">{t('filterLayerAll')}</option>
                  <option value="profile">{t('layerProfile')}</option>
                  <option value="home">{t('layerHome')}</option>
                  <option value="bundle">{t('layerBundle')}</option>
                </select>
              )}
              <select
                className="mcpi-select"
                aria-label={t('colStatus')}
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as InstalledStatusFilter)}
              >
                <option value="all">{t('filterStatusAll')}</option>
                <option value="active">{t('filterStatusActive')}</option>
                <option value="inactive">{t('filterStatusInactive')}</option>
                <option value="disabled">{t('filterStatusDisabled')}</option>
              </select>
            </>
          )}
          {statSummary && <span className="mcpi-statLine">{statSummary}</span>}
        </div>
        <div className="mcpi-toolbarRight">
          <button
            type="button"
            className={`mcpi-iconButton${subPanel === 'backups' ? ' mcpi-iconButtonActive' : ''}`}
            onClick={() => setSubPanel((current) => (current === 'backups' ? 'none' : 'backups'))}
            title={t('backupTitle')}
            aria-label={t('backupTitle')}
            aria-expanded={subPanel === 'backups'}
          >
            <Icon name="history" />
            <span>
              {t('backupButton')}
              {backupCount > 0 ? ` (${backupCount})` : ''}
            </span>
          </button>
          <button
            type="button"
            className={`mcpi-iconButton${subPanel === 'export' ? ' mcpi-iconButtonActive' : ''}`}
            onClick={() => setSubPanel((current) => (current === 'export' ? 'none' : 'export'))}
            title={t('exportTitle')}
            aria-label={t('exportTitle')}
            aria-expanded={subPanel === 'export'}
          >
            <Icon name="download" />
            <span>{t('exportButton')}</span>
          </button>
          <button
            type="button"
            className="mcpi-iconButton"
            onClick={onRefresh}
            disabled={state.loading}
            title={t('refresh')}
            aria-label={t('refresh')}
          >
            <Icon name="refresh" className={state.loading ? 'mcpi-spin' : undefined} />
          </button>
        </div>
      </div>

      {subPanel === 'backups' && (
        <BackupsPanel
          t={t}
          hash={currentHash}
          onClose={() => setSubPanel('none')}
          onChanged={onRefresh}
        />
      )}
      {subPanel === 'export' && <ExportPanel t={t} onClose={() => setSubPanel('none')} />}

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

      {state.error && (
        <p className="mcpi-errorText">
          {t('installedError')}: {state.error}
        </p>
      )}
      {state.data && state.data.warnings.length > 0 && (
        <details className="mcpi-warnBox">
          <summary className="mcpi-warnTitle">
            {fill(t, 'warningsMore', { n: state.data.warnings.length })}
          </summary>
          <ul className="mcpi-warnList">
            {state.data.warnings.map((warning, index) => (
              <li key={`${index}-${warning.slice(0, 24)}`}>{warning}</li>
            ))}
          </ul>
        </details>
      )}

      {state.loading && !state.data && (
        <div className="mcpi-center">
          <span className="mcpi-spinner" aria-hidden="true" />
          <span>{t('installedLoading')}</span>
        </div>
      )}

      {state.data && servers.length === 0 && !state.error && (
        <div className="mcpi-empty">
          <Icon name="server" className="mcpi-emptyIcon" />
          <div className="mcpi-emptyTitle">{t('emptyInstalled')}</div>
          <button type="button" className="mcpi-button mcpi-primary" onClick={onGoInstall}>
            <Icon name="plus" />
            {t('goInstall')}
          </button>
        </div>
      )}

      {servers.length > 0 && filtered.length === 0 && (
        <p className="mcpi-hint">{t('filterEmpty')}</p>
      )}

      {filtered.length > 0 && (
        <div className="mcpi-tableWrap mcpi-tableWrapTall">
          <table className="mcpi-table mcpi-installedTable">
            <thead>
              <tr>
                <th className="mcpi-colNameSticky">{t('colName')}</th>
                <th>{t('colTarget')}</th>
                <th>{t('colLayer')}</th>
                <th className="mcpi-colNum">{t('colTools')}</th>
                <th>{t('colStatus')}</th>
                <th className="mcpi-colSwitch">{t('colEnabled')}</th>
                <th className="mcpi-colChevron" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((server) => {
                const isOpen = expanded === server.id;
                const dimmed = !server.active || server.disabled;
                const probeSpec = specFromInstalled(server);
                const targetText = formatTarget(server);
                const shortTools = (server.tools ?? []).map((name) =>
                  name.startsWith(`mcp__${server.serverName}__`)
                    ? name.slice(`mcp__${server.serverName}__`.length)
                    : name,
                );
                return (
                  <Fragment key={server.id}>
                    <tr
                      className={`mcpi-clickRow${isOpen ? ' mcpi-rowOpen' : ''}${
                        dimmed ? ' mcpi-rowDim' : ''
                      }${server.disabled ? ' mcpi-rowDisabled' : ''}`}
                      tabIndex={0}
                      aria-expanded={isOpen}
                      onClick={() => setExpanded(isOpen ? null : server.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setExpanded(isOpen ? null : server.id);
                        }
                      }}
                    >
                      <td className="mcpi-colNameSticky">
                        <div className="mcpi-name">
                          {server.serverName}
                          {server.disabled && (
                            <span className="mcpi-badge mcpi-badgeMuted">{t('disabledBadge')}</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="mcpi-targetCell" title={targetText}>
                          <TransportBadge transport={server.transport} />
                          <span className="mcpi-target">{targetText}</span>
                        </div>
                      </td>
                      <td>
                        <LayerBadge t={t} layer={server.layer} />
                      </td>
                      <td className="mcpi-colNum">
                        {state.data?.toolsAvailable ? (
                          <span
                            className={`mcpi-toolCount${
                              server.toolCount > 0 ? ' mcpi-toolCountOn' : ''
                            }`}
                          >
                            {server.toolCount}
                          </span>
                        ) : (
                          <span className="mcpi-muted">–</span>
                        )}
                      </td>
                      <td>
                        <StatusPill t={t} active={server.active} />
                      </td>
                      <td className="mcpi-colSwitch">
                        <EnableSwitch
                          t={t}
                          server={server}
                          busy={toggling === server.id}
                          onToggle={() => void toggleServer(server)}
                        />
                      </td>
                      <td className="mcpi-colChevron">
                        <Icon
                          name="chevron"
                          className={`mcpi-chevron${isOpen ? ' mcpi-chevronOpen' : ''}`}
                        />
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="mcpi-detailRow">
                        <td colSpan={7}>
                          <div className="mcpi-detailGrid">
                            <DetailItem label={t('serverId')}>
                              <code className="mcpi-code">{server.id}</code>
                            </DetailItem>
                            {server.transport === 'stdio' ? (
                              <>
                                {server.command && (
                                  <DetailItem label={t('commandLabel')}>
                                    <code className="mcpi-code">{server.command}</code>
                                  </DetailItem>
                                )}
                                {server.args && server.args.length > 0 && (
                                  <DetailItem label={t('argsLabel')}>
                                    <ChipRow values={server.args} empty={t('noArgs')} mono />
                                  </DetailItem>
                                )}
                                {server.envKeys.length > 0 && (
                                  <DetailItem label={t('envKeysLabel')}>
                                    <ChipRow values={server.envKeys} empty={t('noEnv')} />
                                  </DetailItem>
                                )}
                              </>
                            ) : (
                              <>
                                {server.url && (
                                  <DetailItem label={t('urlField')}>
                                    <code className="mcpi-code mcpi-breakable">{server.url}</code>
                                  </DetailItem>
                                )}
                                {server.headerKeys.length > 0 && (
                                  <DetailItem label={t('headerKeysLabel')}>
                                    <ChipRow values={server.headerKeys} empty={t('noHeaders')} />
                                  </DetailItem>
                                )}
                              </>
                            )}
                            {shortTools.length > 0 && (
                              <DetailItem label={t('toolsLabel')}>
                                <ChipRow values={shortTools} empty={t('noTools')} tone="tool" />
                              </DetailItem>
                            )}
                          </div>
                          {!server.active && !server.disabled && (
                            <p className="mcpi-hint mcpi-hintWarn" style={{ marginTop: 8 }}>
                              {t('inactiveHint')}
                            </p>
                          )}
                          {!server.editable && (
                            <p className="mcpi-hint" style={{ marginTop: 6 }}>
                              {t('readOnlyLayer')}
                            </p>
                          )}
                          <div className="mcpi-editActions">
                            <button
                              type="button"
                              className="mcpi-button mcpi-small"
                              onClick={(event) => {
                                event.stopPropagation();
                                probeServer(server);
                              }}
                              title={t('testConnection')}
                              aria-label={t('testConnection')}
                              disabled={probeSpec === undefined || !canProbe(probeSpec)}
                            >
                              <Icon name="play" />
                              {t('testConnection')}
                            </button>
                            {server.editable &&
                              server.layer === 'profile' &&
                              (server.transport === 'stdio' ||
                                server.transport === 'streamable-http') && (
                                <>
                                  {editing?.id === server.id ? (
                                    <button
                                      type="button"
                                      className="mcpi-button mcpi-small"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        setEditing(undefined);
                                      }}
                                      disabled={editing.saving}
                                    >
                                      <Icon name="close" />
                                      {t('cancel')}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="mcpi-button mcpi-small"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        startEdit(server);
                                      }}
                                    >
                                      <Icon name="edit" />
                                      {t('edit')}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="mcpi-button mcpi-small mcpi-dangerButton"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      void deleteServer(server);
                                    }}
                                    disabled={deleting === server.id}
                                  >
                                    <Icon name="trash" />
                                    {deleting === server.id ? t('deleting') : t('delete')}
                                  </button>
                                </>
                              )}
                          </div>
                          {server.editable &&
                            server.layer === 'profile' &&
                            editing?.id === server.id &&
                            (server.transport === 'stdio' ||
                              server.transport === 'streamable-http') && (
                              <div className="mcpi-editForm">
                                <div className="mcpi-editHeading">
                                  <strong>
                                    {t('editTitle')}: {server.serverName}
                                  </strong>
                                  <TransportBadge transport={server.transport} />
                                </div>
                                {server.transport === 'stdio' ? (
                                  <>
                                    <label className="mcpi-field">
                                      <span>{t('commandLabel')}</span>
                                      <input
                                        value={editing.command}
                                        onChange={(event) =>
                                          mutateEditing({ command: event.target.value })
                                        }
                                        disabled={editing.saving}
                                      />
                                    </label>
                                    <label className="mcpi-field">
                                      <span>{t('draftArgs')}</span>
                                      <textarea
                                        value={editing.args}
                                        onChange={(event) =>
                                          mutateEditing({ args: event.target.value })
                                        }
                                        disabled={editing.saving}
                                        rows={2}
                                      />
                                    </label>
                                  </>
                                ) : (
                                  <label className="mcpi-field">
                                    <span>{t('urlField')}</span>
                                    <input
                                      value={editing.url}
                                      onChange={(event) =>
                                        mutateEditing({ url: event.target.value })
                                      }
                                      disabled={editing.saving}
                                    />
                                  </label>
                                )}
                                <div className="mcpi-mapManage">
                                  <div className="mcpi-entryHead">
                                    <span>
                                      {editing.transport === 'stdio'
                                        ? t('draftEnv')
                                        : t('draftHeaders')}
                                    </span>
                                    {editing.existingKeys.length > 0 && (
                                      <span className="mcpi-hint">{t('editMapHint')}</span>
                                    )}
                                  </div>
                                  {editing.existingKeys.map((key) => {
                                    const removed = editing.removeKeys.includes(key);
                                    const toEnv = editing.toEnvKeys.includes(key);
                                    const replacing = Object.hasOwn(editing.replaceValues, key);
                                    const replaceVal = editing.replaceValues[key] ?? '';
                                    const omitReplace = () =>
                                      Object.fromEntries(
                                        Object.entries(editing.replaceValues).filter(
                                          ([k]) => k !== key,
                                        ),
                                      );
                                    return (
                                      <div key={key} className="mcpi-mapRow">
                                        <code
                                          className={`mcpi-code${
                                            removed ? ' mcpi-mapRowRemoved' : ''
                                          }`}
                                        >
                                          {key}
                                        </code>
                                        {removed ? (
                                          <button
                                            type="button"
                                            className="mcpi-button mcpi-small"
                                            disabled={editing.saving}
                                            onClick={() =>
                                              mutateEditing({
                                                removeKeys: editing.removeKeys.filter(
                                                  (item) => item !== key,
                                                ),
                                              })
                                            }
                                          >
                                            {t('editMapUndo')}
                                          </button>
                                        ) : toEnv ? (
                                          <>
                                            <span className="mcpi-meta mcpi-metaOk">
                                              {t('editMapToEnv')}
                                            </span>
                                            <button
                                              type="button"
                                              className="mcpi-button mcpi-small"
                                              disabled={editing.saving}
                                              onClick={() =>
                                                mutateEditing({
                                                  toEnvKeys: editing.toEnvKeys.filter(
                                                    (item) => item !== key,
                                                  ),
                                                })
                                              }
                                            >
                                              {t('editMapUndo')}
                                            </button>
                                          </>
                                        ) : replacing ? (
                                          <>
                                            <input
                                              className="mcpi-input mcpi-miniInput"
                                              type={
                                                revealed[`replace:${key}`] ? 'text' : 'password'
                                              }
                                              value={replaceVal}
                                              placeholder={t('editMapNewPlaceholder')}
                                              spellCheck={false}
                                              disabled={editing.saving}
                                              aria-label={key}
                                              onChange={(event) =>
                                                mutateEditing({
                                                  replaceValues: Object.fromEntries([
                                                    ...Object.entries(editing.replaceValues),
                                                    [key, event.target.value],
                                                  ]),
                                                })
                                              }
                                            />
                                            <button
                                              type="button"
                                              className="mcpi-iconButton mcpi-tinyButton"
                                              disabled={editing.saving}
                                              title={
                                                revealed[`replace:${key}`]
                                                  ? t('hideValue')
                                                  : t('showValue')
                                              }
                                              aria-label={
                                                revealed[`replace:${key}`]
                                                  ? t('hideValue')
                                                  : t('showValue')
                                              }
                                              onClick={() =>
                                                setRevealed({
                                                  ...revealed,
                                                  [`replace:${key}`]: !revealed[`replace:${key}`],
                                                })
                                              }
                                            >
                                              <Icon
                                                name={
                                                  revealed[`replace:${key}`] ? 'eyeOff' : 'eye'
                                                }
                                              />
                                            </button>
                                            <button
                                              type="button"
                                              className="mcpi-button mcpi-small"
                                              disabled={editing.saving}
                                              onClick={() =>
                                                mutateEditing({ replaceValues: omitReplace() })
                                              }
                                            >
                                              {t('editMapUndo')}
                                            </button>
                                          </>
                                        ) : (
                                          <>
                                            <span className="mcpi-hint">{t('editMapKeep')}</span>
                                            <button
                                              type="button"
                                              className="mcpi-button mcpi-small"
                                              disabled={editing.saving}
                                              onClick={() =>
                                                mutateEditing({
                                                  toEnvKeys: [...editing.toEnvKeys, key],
                                                  replaceValues: omitReplace(),
                                                })
                                              }
                                            >
                                              <Icon name="key" />
                                              {t('editMapToEnv')}
                                            </button>
                                            <button
                                              type="button"
                                              className="mcpi-button mcpi-small"
                                              disabled={editing.saving}
                                              onClick={() =>
                                                mutateEditing({
                                                  replaceValues: Object.fromEntries([
                                                    ...Object.entries(editing.replaceValues),
                                                    [key, ''],
                                                  ]),
                                                })
                                              }
                                            >
                                              {t('editMapReplace')}
                                            </button>
                                          </>
                                        )}
                                        {!removed && (
                                          <button
                                            type="button"
                                            className="mcpi-button mcpi-small mcpi-dangerButton"
                                            disabled={editing.saving}
                                            onClick={() =>
                                              mutateEditing({
                                                removeKeys: [...editing.removeKeys, key],
                                                toEnvKeys: editing.toEnvKeys.filter(
                                                  (item) => item !== key,
                                                ),
                                                replaceValues: omitReplace(),
                                              })
                                            }
                                          >
                                            {t('editMapRemove')}
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })}
                                  <EntryTable
                                    t={t}
                                    title={t('editMapAdded')}
                                    section={editing.transport === 'stdio' ? 'env' : 'headers'}
                                    entries={editing.addedEntries}
                                    disabled={editing.saving}
                                    revealed={revealed}
                                    revealKey={(section, position) =>
                                      `edit-${section}:${position}`
                                    }
                                    onReveal={(revealKey_) =>
                                      setRevealed({
                                        ...revealed,
                                        [revealKey_]: !revealed[revealKey_],
                                      })
                                    }
                                    onEdit={(position, patch: Partial<DraftEntry>) =>
                                      mutateEditing({
                                        addedEntries: editing.addedEntries.map((entry, idx) =>
                                          idx === position ? { ...entry, ...patch } : entry,
                                        ),
                                      })
                                    }
                                    onAdd={() =>
                                      mutateEditing({
                                        addedEntries: [
                                          ...editing.addedEntries,
                                          { key: '', value: '' },
                                        ],
                                      })
                                    }
                                    onRemove={(position) =>
                                      mutateEditing({
                                        addedEntries: editing.addedEntries.filter(
                                          (_, idx) => idx !== position,
                                        ),
                                      })
                                    }
                                    onConvert={(position) =>
                                      mutateEditing({
                                        addedEntries: editing.addedEntries.map((entry, idx) =>
                                          idx === position
                                            ? {
                                                ...entry,
                                                value: toEnvironmentExpression(
                                                  entry.value,
                                                  entry.key,
                                                ),
                                              }
                                            : entry,
                                        ),
                                      })
                                    }
                                  />
                                </div>
                                {editing.acknowledgementRequired && (
                                  <label className="mcpi-ack">
                                    <input
                                      type="checkbox"
                                      checked={editing.acknowledged}
                                      onChange={(event) =>
                                        setEditing({
                                          ...editing,
                                          acknowledged: event.target.checked,
                                        })
                                      }
                                    />
                                    {t('ack')}
                                  </label>
                                )}
                                {editing.error && (
                                  <p className="mcpi-errorText">{editing.error}</p>
                                )}
                                <div className="mcpi-editActions">
                                  <button
                                    type="button"
                                    className="mcpi-button mcpi-small mcpi-primary"
                                    onClick={() => void saveEdit()}
                                    disabled={
                                      editing.saving ||
                                      (editing.acknowledgementRequired && !editing.acknowledged)
                                    }
                                  >
                                    <Icon name="save" />
                                    {editing.saving ? t('saving') : t('save')}
                                  </button>
                                </div>
                              </div>
                            )}
                          {probe && expanded === server.id && (
                            <ProbePanel
                              key={probe.key}
                              t={t}
                              spec={probe.spec}
                              installed={probe.installed}
                              onClose={() => setProbe(undefined)}
                            />
                          )}
                          {deleteError && <p className="mcpi-errorText">{deleteError}</p>}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
