/** Component-local minimalist styles using DSH theme tokens. */

export const CSS = `
.mcpi-root{max-width:960px;color:var(--dsw-alias-label-primary);display:flex;flex-direction:column;gap:10px;padding-bottom:28px;line-height:1.45}
.mcpi-topBar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.mcpi-titleGroup{display:flex;align-items:center;gap:8px;min-width:0}
.mcpi-title{margin:0;font-size:17px;font-weight:600;display:flex;align-items:center;gap:7px;letter-spacing:-.01em}
.mcpi-titleIcon{width:18px;height:18px;color:var(--dsw-alias-brand-primary);flex:none}
.mcpi-profilePill{font-size:11px;padding:1px 7px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary);border:.5px solid var(--dsw-alias-border-l1)}
.mcpi-icon{width:14px;height:14px;flex:none}
.mcpi-spin{animation:mcpi-spin .9s linear infinite}
.mcpi-iconButton{display:inline-flex;align-items:center;gap:5px;font:inherit;font-size:12px;cursor:pointer;border:.5px solid var(--dsw-alias-border-l2);border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);padding:5px 9px;flex:none;transition:color .12s ease,border-color .12s ease,background .12s ease}
.mcpi-iconButton:hover:not(:disabled){color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2)}
.mcpi-iconButtonActive{color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 50%,var(--dsw-alias-border-l2));background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,transparent)}
.mcpi-iconButton:disabled{opacity:.5;cursor:default}
.mcpi-card{border:.5px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:14px;display:flex;flex-direction:column;gap:12px}
.mcpi-cardTitle{margin:0;font-size:13.5px;font-weight:600}
.mcpi-statusBar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11.5px;color:var(--dsw-alias-label-tertiary);padding:0 2px}
.mcpi-statusDot{width:6px;height:6px;border-radius:50%;flex:none}
.mcpi-statusDotOk{background:var(--dsw-alias-state-success-primary)}
.mcpi-statusDotErr{background:var(--dsw-alias-state-error-primary)}
.mcpi-pathText{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:560px}
.mcpi-code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;background:var(--dsw-alias-bg-layer-2);border-radius:4px;padding:1px 5px;word-break:break-all;color:var(--dsw-alias-label-secondary)}
.mcpi-breakable{overflow-wrap:anywhere}
.mcpi-tabs{display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l1)}
.mcpi-tab{display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:12.5px;cursor:pointer;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);padding:5px 11px;transition:color .12s ease,background .12s ease}
.mcpi-tab:hover{color:var(--dsw-alias-label-primary)}
.mcpi-tabActive{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:0 1px 2px color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent)}
.mcpi-tabBadge{font-size:11px;min-width:16px;text-align:center;border-radius:999px;padding:0 5px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 13%,transparent);color:var(--dsw-alias-brand-primary);font-variant-numeric:tabular-nums}
.mcpi-textarea{width:100%;min-height:190px;box-sizing:border-box;resize:vertical;border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.5;padding:10px 12px}
.mcpi-input{flex:1;min-width:200px;box-sizing:border-box;border:.5px solid var(--dsw-alias-border-l2);border-radius:7px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:12.5px;padding:6px 10px}
.mcpi-select{font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);border-radius:7px;padding:5px 8px;cursor:pointer}
.mcpi-select:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-secondary)}
.mcpi-textarea:focus,.mcpi-input:focus,.mcpi-select:focus,.mcpi-search:focus-within{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.mcpi-hint{margin:0;font-size:12px;color:var(--dsw-alias-label-tertiary)}
.mcpi-hintOk{color:var(--dsw-alias-state-success-primary)}
.mcpi-hintWarn{color:var(--dsw-alias-state-warn-primary)}
.mcpi-inline{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.mcpi-urlRow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:var(--dsw-alias-label-tertiary)}
.mcpi-spacer{flex:1}
.mcpi-divider{height:.5px;background:var(--dsw-alias-border-l1)}
.mcpi-fileInput{display:none}
.mcpi-charCount{font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.mcpi-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.mcpi-button{display:inline-flex;align-items:center;gap:5px;font:inherit;font-size:12.5px;cursor:pointer;border:.5px solid var(--dsw-alias-border-l2);border-radius:7px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);padding:6px 12px;transition:background .12s ease,border-color .12s ease}
.mcpi-button:hover:not(:disabled){border-color:var(--dsw-alias-label-secondary)}
.mcpi-button:disabled{opacity:.48;cursor:not-allowed}
.mcpi-dangerButton{color:var(--dsw-alias-state-error-primary)}
.mcpi-editActions{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:10px}
.mcpi-editForm{display:flex;flex-direction:column;gap:8px;margin-top:10px;padding-top:10px;border-top:.5px solid var(--dsw-alias-border-l1)}
.mcpi-editHeading{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12.5px}
.mcpi-field{display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--dsw-alias-label-tertiary);max-width:640px}
.mcpi-field input,.mcpi-field textarea{font:inherit;font-size:12.5px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l2);border-radius:6px;padding:6px 9px;min-width:0;resize:vertical}
.mcpi-field input:focus,.mcpi-field textarea:focus{outline:1px solid var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.mcpi-field input:disabled,.mcpi-field textarea:disabled{opacity:.6}
.mcpi-small{padding:4px 9px;font-size:11.5px}
.mcpi-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}
.mcpi-primary:hover:not(:disabled){filter:brightness(1.06);border-color:var(--dsw-alias-brand-primary)}
.mcpi-center{display:flex;align-items:center;justify-content:center;gap:8px;min-height:84px;color:var(--dsw-alias-label-secondary);font-size:12.5px}
.mcpi-spinner{width:14px;height:14px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2);border-top-color:var(--dsw-alias-brand-primary);animation:mcpi-spin .8s linear infinite;flex:none}
.mcpi-spinnerSmall{width:11px;height:11px;border-width:1.5px}
@keyframes mcpi-spin{to{transform:rotate(360deg)}}
.mcpi-warnBox{border-left:2px solid var(--dsw-alias-state-warn-primary);background:var(--dsw-alias-bg-layer-2);border-radius:6px;padding:7px 10px;font-size:12px}
.mcpi-warnTitle{font-weight:500;cursor:pointer;color:var(--dsw-alias-label-secondary)}
.mcpi-warnList,.mcpi-reasons{margin:6px 0 0;padding-left:16px;display:flex;flex-direction:column;gap:3px}
.mcpi-warnList{color:var(--dsw-alias-label-secondary)}
.mcpi-reasons{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:8px}
.mcpi-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.mcpi-toolbarLeft{display:flex;align-items:center;gap:6px;flex-wrap:wrap;flex:1;min-width:200px}
.mcpi-toolbarRight{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.mcpi-search{display:flex;align-items:center;gap:6px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);border-radius:7px;padding:5px 9px;min-width:180px;flex:1;max-width:280px;color:var(--dsw-alias-label-tertiary)}
.mcpi-search input{flex:1;border:0;background:transparent;color:var(--dsw-alias-label-primary);font-size:12px;outline:none;min-width:0}
.mcpi-statLine{font-size:11.5px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;white-space:nowrap}
.mcpi-stat{font-size:11.5px;border-radius:999px;padding:1px 8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);border:.5px solid var(--dsw-alias-border-l1);font-variant-numeric:tabular-nums}
.mcpi-statMuted{color:var(--dsw-alias-label-tertiary)}
.mcpi-tableWrap{border:.5px solid var(--dsw-alias-border-l1);border-radius:8px;overflow:auto;max-height:460px;background:var(--dsw-alias-bg-layer-1)}
.mcpi-tableWrapTall{max-height:520px}
.mcpi-table{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px;min-width:580px}
.mcpi-table th{position:sticky;top:0;z-index:2;text-align:left;font-size:11px;font-weight:600;color:var(--dsw-alias-label-tertiary);padding:7px 10px;background:var(--dsw-alias-bg-layer-2);border-bottom:.5px solid var(--dsw-alias-border-l1);white-space:nowrap}
.mcpi-table td{padding:8px 10px;border-bottom:.5px solid var(--dsw-alias-border-l1);vertical-align:middle}
.mcpi-table tbody tr:last-child td{border-bottom:0}
.mcpi-clickRow{cursor:pointer;transition:background .1s ease}
.mcpi-clickRow:hover td{background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 65%,transparent)}
.mcpi-rowOpen td{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 5%,var(--dsw-alias-bg-layer-1))}
.mcpi-rowDim td{opacity:.7}
.mcpi-rowBlocked td{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 5%,transparent)}
.mcpi-rowOn td{background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 40%,transparent)}
.mcpi-colNameSticky{position:sticky;left:0;z-index:1;background:var(--dsw-alias-bg-layer-1);min-width:130px}
.mcpi-table th.mcpi-colNameSticky{z-index:3;background:var(--dsw-alias-bg-layer-2)}
.mcpi-colInclude{width:44px;text-align:center}
.mcpi-colNum{width:54px;text-align:center}
.mcpi-colChevron{width:28px;text-align:center}
.mcpi-name{font-weight:600;word-break:break-word}
.mcpi-meta{font-size:11px;color:var(--dsw-alias-label-tertiary);margin-top:2px}
.mcpi-targetCell{display:flex;align-items:center;gap:6px;min-width:0;max-width:340px}
.mcpi-target{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.mcpi-transport{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10px;border:.5px solid var(--dsw-alias-border-l2);border-radius:4px;padding:0 5px;white-space:nowrap;color:var(--dsw-alias-label-tertiary);background:var(--dsw-alias-bg-layer-2);flex:none}
.mcpi-transportUnknown{border-style:dashed}
.mcpi-layer{font-size:10.5px;border-radius:4px;padding:1px 6px;white-space:nowrap}
.mcpi-layer-profile{color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent)}
.mcpi-layer-home{color:var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,transparent)}
.mcpi-layer-bundle{color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2)}
.mcpi-layer-unknown{color:var(--dsw-alias-label-tertiary);background:var(--dsw-alias-bg-layer-2)}
.mcpi-toolCount{display:inline-block;min-width:18px;text-align:center;font-size:11px;border-radius:999px;padding:0 6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.mcpi-toolCountOn{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,transparent);color:var(--dsw-alias-state-success-primary)}
.mcpi-statusPill{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}
.mcpi-statusPillOn{color:var(--dsw-alias-state-success-primary)}
.mcpi-dot{width:6px;height:6px;border-radius:50%;background:currentColor;display:inline-block;flex:none}
.mcpi-chip{display:inline-flex;align-items:center;gap:4px;font-size:11px;border-radius:999px;padding:1px 7px;white-space:nowrap;border:.5px solid currentColor}
.mcpi-chip-none{color:var(--dsw-alias-state-success-primary)}
.mcpi-chip-warning{color:var(--dsw-alias-state-warn-primary)}
.mcpi-chip-high{color:var(--dsw-alias-state-error-primary)}
.mcpi-chip-blocked{color:var(--dsw-alias-state-error-primary);border-style:dashed}
.mcpi-chipSoft{font-family:inherit;border-radius:4px;border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);padding:1px 6px;font-size:11px;max-width:260px;overflow:hidden;text-overflow:ellipsis;display:inline-block;white-space:nowrap}
.mcpi-chipMono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10.5px}
.mcpi-chipTool{color:var(--dsw-alias-brand-primary);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 30%,transparent)}
.mcpi-chipRow{display:flex;flex-wrap:wrap;gap:4px}
.mcpi-ack{display:inline-flex;align-items:center;gap:5px;margin-top:5px;font-size:11.5px;color:var(--dsw-alias-state-warn-primary);cursor:pointer}
.mcpi-errorText{color:var(--dsw-alias-state-error-primary);font-size:12px;margin:0}
.mcpi-warnText{color:var(--dsw-alias-state-warn-primary);font-size:12px;margin:0}
.mcpi-okText{color:var(--dsw-alias-state-success-primary);font-size:11.5px}
.mcpi-muted{color:var(--dsw-alias-label-tertiary);font-size:12px}
.mcpi-preWrap{white-space:pre-wrap;word-break:break-word}
.mcpi-detailRow td{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 3%,var(--dsw-alias-bg-layer-2));padding:11px 14px;vertical-align:top}
.mcpi-detailGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px 16px}
.mcpi-detail{min-width:0;display:flex;flex-direction:column;gap:2px}
.mcpi-detailLabel{font-size:10.5px;color:var(--dsw-alias-label-tertiary)}
.mcpi-detailValue{min-width:0;font-size:12px}
.mcpi-chevron{transition:transform .14s ease;color:var(--dsw-alias-label-tertiary)}
.mcpi-chevronOpen{transform:rotate(90deg)}
.mcpi-chevronButton{display:inline-flex;border:0;background:transparent;cursor:pointer;padding:2px;border-radius:4px}
.mcpi-chevronButton:hover{background:var(--dsw-alias-bg-layer-2)}
.mcpi-empty{display:flex;flex-direction:column;align-items:center;gap:8px;border:.5px dashed var(--dsw-alias-border-l2);border-radius:8px;padding:28px 16px;text-align:center}
.mcpi-emptyIcon{width:22px;height:22px;color:var(--dsw-alias-label-tertiary)}
.mcpi-emptyTitle{font-size:13px;font-weight:500;color:var(--dsw-alias-label-secondary)}
.mcpi-steps{display:flex;align-items:center;gap:6px}
.mcpi-step{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.mcpi-stepDot{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);font-size:10.5px;font-variant-numeric:tabular-nums}
.mcpi-stepActive{color:var(--dsw-alias-label-primary);font-weight:600}
.mcpi-stepActive .mcpi-stepDot{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent)}
.mcpi-stepDone{color:var(--dsw-alias-state-success-primary)}
.mcpi-stepDone .mcpi-stepDot{border-color:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 10%,transparent)}
.mcpi-stepLine{flex:0 0 22px;height:.5px;background:var(--dsw-alias-border-l2)}
.mcpi-stepLineDone{background:var(--dsw-alias-state-success-primary)}
.mcpi-successHead{display:flex;align-items:center;gap:10px}
.mcpi-successIcon{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50%;background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 13%,transparent);color:var(--dsw-alias-state-success-primary);flex:none}
.mcpi-successIcon .mcpi-icon{width:16px;height:16px}
.mcpi-successIconWarn{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 13%,transparent);color:var(--dsw-alias-state-warn-primary)}
.mcpi-kv{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;font-size:12px}
.mcpi-kvLabel{color:var(--dsw-alias-label-tertiary);flex:none;min-width:52px}
.mcpi-done{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 40%,var(--dsw-alias-border-l1))}
.mcpi-partial{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 40%,var(--dsw-alias-border-l1))}
.mcpi-error{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,var(--dsw-alias-border-l1))}

/* ── inline preview editor ─────────────────────────────────────────────── */
.mcpi-fieldRow{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end}
.mcpi-fieldWide{flex:1 1 220px;max-width:none}
.mcpi-fieldNarrow{flex:0 0 auto}
.mcpi-metaEdited{color:var(--dsw-alias-state-warn-primary)}
.mcpi-metaOk{color:var(--dsw-alias-state-success-primary)}
.mcpi-metaWarn{color:var(--dsw-alias-state-warn-primary)}
.mcpi-entryBlock{display:flex;flex-direction:column;gap:5px;margin-top:2px}
.mcpi-entryHead{display:flex;align-items:center;gap:8px;font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.mcpi-entryValue{display:flex;align-items:center;gap:4px;min-width:0}
.mcpi-entryValue .mcpi-input{flex:1;min-width:0}
.mcpi-miniInput{font-size:12px;padding:4px 7px;min-width:0;width:100%;box-sizing:border-box}
.mcpi-entryTable{min-width:0;width:100%}
.mcpi-entryTable th{padding:5px 8px}
.mcpi-entryTable td{padding:5px 8px}
.mcpi-tinyButton{padding:4px 6px;border-radius:6px}
.mcpi-tinyButton .mcpi-icon{width:13px;height:13px}
.mcpi-colAction{width:96px;text-align:right}
.mcpi-colSwitch{width:54px;text-align:center}
.mcpi-tableWrapShort{max-height:200px}
.mcpi-switch{display:inline-flex;align-items:center;justify-content:center;border:0;background:transparent;padding:2px;cursor:pointer;border-radius:999px}
.mcpi-switch:disabled{opacity:.45;cursor:not-allowed}
.mcpi-switchTrack{position:relative;display:inline-block;width:30px;height:17px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);transition:background .14s ease,border-color .14s ease}
.mcpi-switchThumb{position:absolute;top:1.5px;left:1.5px;width:12px;height:12px;border-radius:50%;background:var(--dsw-alias-label-tertiary);transition:transform .14s ease,background .14s ease}
.mcpi-switchOn .mcpi-switchTrack{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 26%,transparent);border-color:var(--dsw-alias-state-success-primary)}
.mcpi-switchOn .mcpi-switchThumb{transform:translateX(13px);background:var(--dsw-alias-state-success-primary)}
.mcpi-switch:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.mcpi-rowDisabled td{opacity:.58}
.mcpi-badge{font-size:10px;border-radius:4px;padding:0 5px;margin-left:5px;white-space:nowrap;font-weight:400}
.mcpi-badgeMuted{color:var(--dsw-alias-label-tertiary);background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2)}

/* ── preview footer + conflict strategy ────────────────────────────────── */
.mcpi-previewFooter{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-top:4px}
.mcpi-strategy{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}
.mcpi-strategyLabel{font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.mcpi-segmented{display:inline-flex;padding:2px;gap:2px;border-radius:7px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l1)}
.mcpi-segment{font:inherit;font-size:11.5px;cursor:pointer;border:0;border-radius:5px;padding:4px 9px;background:transparent;color:var(--dsw-alias-label-secondary)}
.mcpi-segment:hover{color:var(--dsw-alias-label-primary)}
.mcpi-segmentActive{background:var(--dsw-alias-brand-primary);color:#fff;font-weight:500}
.mcpi-segment:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}

/* ── write-conflict banner ─────────────────────────────────────────────── */
.mcpi-conflict{display:flex;flex-direction:column;gap:6px;border:.5px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 40%,var(--dsw-alias-border-l1));border-radius:8px;padding:10px 12px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 5%,transparent)}
.mcpi-conflictHead{display:flex;align-items:center;gap:6px;color:var(--dsw-alias-state-error-primary);font-size:12px}

/* ── sub panels (backups / export / probe) ─────────────────────────────── */
.mcpi-subPanel{display:flex;flex-direction:column;gap:8px;border:.5px solid var(--dsw-alias-border-l1);border-radius:8px;padding:10px 12px;background:var(--dsw-alias-bg-layer-2)}
.mcpi-subPanelHead{display:flex;align-items:center;gap:7px;font-size:12.5px}
.mcpi-exportArea{min-height:150px;background:var(--dsw-alias-bg-layer-1)}
.mcpi-backupTable{min-width:0;width:100%}
.mcpi-backupTable td{font-size:12px}

/* ── connection probe ──────────────────────────────────────────────────── */
.mcpi-probe{display:flex;flex-direction:column;gap:8px;margin-top:10px;padding:10px 12px;border:.5px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}
.mcpi-probeHead{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:12px}
.mcpi-stages{display:flex;flex-wrap:wrap;gap:4px 12px;margin:0;padding:0;list-style:none}
.mcpi-stage{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.mcpi-stageDot{width:6px;height:6px;border-radius:50%;border:.5px solid var(--dsw-alias-border-l2);background:transparent;flex:none}
.mcpi-stage-done{color:var(--dsw-alias-state-success-primary)}
.mcpi-stage-done .mcpi-stageDot{background:var(--dsw-alias-state-success-primary);border-color:var(--dsw-alias-state-success-primary)}
.mcpi-stage-failed{color:var(--dsw-alias-state-error-primary);font-weight:600}
.mcpi-stage-failed .mcpi-stageDot{background:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary)}
.mcpi-pre{margin:0;max-height:160px;overflow:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.45;white-space:pre-wrap;word-break:break-word;border:.5px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);padding:7px 9px}
.mcpi-toolsBox{margin-top:5px;max-height:140px;overflow:auto}

/* ── post-install activation ───────────────────────────────────────────── */
.mcpi-activation{display:flex;align-items:flex-start;gap:8px;padding:9px 11px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);font-size:12px}
.mcpi-activationWarn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 40%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 5%,transparent);color:var(--dsw-alias-state-warn-primary)}
.mcpi-activation div{display:flex;flex-direction:column;gap:5px;min-width:0}

/* ── quick fixes, backup diff, installed env/headers editor ────────────── */
.mcpi-reasonItem{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.mcpi-quickFix{display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap}
.mcpi-pinInput{width:84px;flex:0 0 auto}
.mcpi-diffBox{display:flex;flex-direction:column;gap:7px;border:.5px solid var(--dsw-alias-brand-primary);border-radius:7px;padding:9px 11px;background:var(--dsw-alias-bg-layer-1)}
.mcpi-mapManage{display:flex;flex-direction:column;gap:6px;padding:8px 10px;border:.5px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-1)}
.mcpi-mapRow{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:3px 0;border-bottom:.5px solid var(--dsw-alias-border-l1)}
.mcpi-mapRow:last-child{border-bottom:0}
.mcpi-mapRowRemoved{opacity:.55;text-decoration:line-through}
`.trim();
