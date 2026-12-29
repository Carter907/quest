import { useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';
import {
  formatIssueRuleLabel,
  groupIssuesByGuide,
  groupIssuesByRule,
  issueSource
} from '../../stores/graphHelpers';

const GraphHealthDrawer = observer(function GraphHealthDrawer() {
  const studio = useStudio();
  const isOpen = studio.showHealthDrawer;
  const validation = studio.validationResult;
  const stats = studio.graphStats;
  const activeGraph = studio.graph;

  const [tab, setTab] = useState<'issues' | 'stats'>('issues');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [groupBy, setGroupBy] = useState<'guide' | 'rule'>('guide');
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (isOpen) {
      setTab(studio.healthInitialTab);
    }
  }, [isOpen, studio.healthInitialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        studio.closeHealthDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const issues = validation?.issues || [];
  const errorCount = useMemo(
    () => issues.filter((i) => i.severity === 'error').length,
    [issues]
  );
  const warningCount = issues.length - errorCount;

  const filteredIssues = useMemo(() => {
    if (severityFilter === 'all') return issues;
    if (severityFilter === 'error') return issues.filter((i) => i.severity === 'error');
    return issues.filter((i) => i.severity !== 'error');
  }, [issues, severityFilter]);

  const manifestFile = activeGraph?.manifest_file || 'manifest.yaml';
  const issueGroups = useMemo(
    () =>
      groupBy === 'guide'
        ? groupIssuesByGuide(filteredIssues, manifestFile)
        : groupIssuesByRule(filteredIssues),
    [filteredIssues, groupBy, manifestFile]
  );

  if (!isOpen || !activeGraph) return null;

  function toggleGroup(key: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const orderedScopes = activeGraph.scopes || [];
  const extraScopes = stats?.scope_distribution
    ? Object.keys(stats.scope_distribution).filter((sc) => !orderedScopes.includes(sc))
    : [];
  const allScopes = [...orderedScopes, ...extraScopes];
  const totalGuides = stats?.total_guides || 0;

  return (
    <div
      className="fixed inset-0 z-[9980] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Graph Health and Statistics"
    >
      {/* Subtle scrim */}
      <button
        type="button"
        className="flex-1 bg-scrim border-none p-0 m-0 cursor-pointer"
        aria-label="Close health drawer"
        onClick={() => studio.closeHealthDrawer()}
      />

      {/* Slide-over drawer */}
      <aside className="w-[400px] max-w-[92vw] h-full bg-surface border-l border-border shadow-[var(--shadow-drawer)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-3.5 py-2.5 border-b border-border bg-card flex justify-between items-center gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="font-serif text-[14.5px] font-semibold text-main">Graph Health</span>
            <div className="editorial-tab-group border-b-0" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'issues'}
                className={`editorial-tab editorial-tab-sm ${tab === 'issues' ? 'is-active' : ''}`}
                onClick={() => setTab('issues')}
              >
                <span>Issues</span>
                {issues.length > 0 && (
                  <span className="text-[10px] font-mono text-dim">{issues.length}</span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'stats'}
                className={`editorial-tab editorial-tab-sm ${tab === 'stats' ? 'is-active' : ''}`}
                onClick={() => setTab('stats')}
              >
                Stats
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              className="bg-transparent border-0 border-b border-transparent text-dim text-[11px] px-1.5 py-0.5 rounded-none hover:text-main hover:border-b-border-focus hover:bg-tint"
              onClick={() => void studio.refreshGraphHealth()}
              title="Re-validate graph from disk"
            >
              Refresh
            </button>
            <button
              type="button"
              className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded-none hover:text-main hover:bg-tint"
              onClick={() => studio.closeHealthDrawer()}
              aria-label="Close"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Body */}
        {tab === 'issues' ? (
          <div className="flex-1 overflow-y-auto flex flex-col">
            {issues.length > 0 && (
              <div className="px-3.5 py-2 border-b border-border-subtle bg-surface sticky top-0 z-10 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className={`bg-transparent border-0 border-b-2 rounded-none text-[11px] px-1.5 py-0.5 cursor-pointer transition-colors ${
                      severityFilter === 'all'
                        ? 'border-b-accent text-main font-semibold'
                        : 'border-b-transparent text-dim hover:text-main'
                    }`}
                    onClick={() => setSeverityFilter('all')}
                  >
                    All <span className="font-mono text-[10px] opacity-75">{issues.length}</span>
                  </button>
                  <button
                    type="button"
                    className={`bg-transparent border-0 border-b-2 rounded-none text-[11px] px-1.5 py-0.5 cursor-pointer transition-colors ${
                      severityFilter === 'error'
                        ? 'border-b-status-error text-status-error font-semibold'
                        : 'border-b-transparent text-dim hover:text-main'
                    }`}
                    onClick={() => setSeverityFilter('error')}
                  >
                    Errors <span className="font-mono text-[10px] opacity-80">{errorCount}</span>
                  </button>
                  <button
                    type="button"
                    className={`bg-transparent border-0 border-b-2 rounded-none text-[11px] px-1.5 py-0.5 cursor-pointer transition-colors ${
                      severityFilter === 'warning'
                        ? 'border-b-status-warn text-status-warn font-semibold'
                        : 'border-b-transparent text-dim hover:text-main'
                    }`}
                    onClick={() => setSeverityFilter('warning')}
                  >
                    Warnings <span className="font-mono text-[10px] opacity-80">{warningCount}</span>
                  </button>
                </div>

                <div
                  className="inline-flex items-center gap-1 shrink-0 text-[11px]"
                  role="group"
                  aria-label="Group issues by"
                >
                  <button
                    type="button"
                    className={`bg-transparent border-none px-1 py-0.5 cursor-pointer transition-colors ${
                      groupBy === 'guide'
                        ? 'text-main font-medium'
                        : 'text-dim hover:text-main'
                    }`}
                    onClick={() => {
                      setGroupBy('guide');
                      setCollapsedGroups(new Set());
                    }}
                  >
                    Guide
                  </button>
                  <span className="text-dim/50 select-none">/</span>
                  <button
                    type="button"
                    className={`bg-transparent border-none px-1 py-0.5 cursor-pointer transition-colors ${
                      groupBy === 'rule'
                        ? 'text-main font-medium'
                        : 'text-dim hover:text-main'
                    }`}
                    onClick={() => {
                      setGroupBy('rule');
                      setCollapsedGroups(new Set());
                    }}
                  >
                    Rule
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 px-3.5 py-3 flex flex-col gap-3.5">
              {issues.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center gap-1.5 py-12">
                  <span className="text-status-success text-base font-semibold">✓</span>
                  <p className="m-0 text-xs font-medium text-main">
                    Graph passes all validation checks
                  </p>
                  <p className="m-0 text-[11px] text-dim">
                    0 errors • 0 warnings across {totalGuides} guide{totalGuides === 1 ? '' : 's'}
                  </p>
                </div>
              ) : issueGroups.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center gap-1 py-10">
                  <p className="m-0 text-xs text-muted">
                    No {severityFilter === 'error' ? 'errors' : 'warnings'} found.
                  </p>
                </div>
              ) : (
                issueGroups.map((group) => {
                  const isCollapsed = collapsedGroups.has(group.key);
                  return (
                    <div key={group.key} className="flex flex-col">
                      <button
                        type="button"
                        className="w-full flex items-center justify-between gap-2 px-1 py-1 bg-transparent hover:bg-tint rounded-[2px] border-none cursor-pointer text-left transition-colors"
                        onClick={() => toggleGroup(group.key)}
                        aria-expanded={!isCollapsed}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[10px] text-dim w-3 text-center shrink-0">
                            {isCollapsed ? '▸' : '▾'}
                          </span>
                          <span
                            className={`text-xs font-semibold text-main truncate ${
                              groupBy === 'guide' ? 'font-mono' : ''
                            }`}
                          >
                            {group.label}
                          </span>
                        </div>
                        <span className="font-mono text-[10.5px] text-dim shrink-0">
                          {group.issues.length}
                        </span>
                      </button>

                      {!isCollapsed && (
                        <div className="mt-1 divide-y divide-border-subtle">
                          {group.issues.map((iss, idx) => {
                            const isErr = iss.severity === 'error';
                            return (
                              <button
                                key={`${group.key}-${iss.code}-${idx}`}
                                type="button"
                                className={`w-full text-left bg-transparent border-0 border-l-2 pl-2.5 pr-1.5 py-2 flex flex-col gap-0.5 cursor-pointer transition-colors hover:bg-tint ${
                                  isErr
                                    ? 'border-l-status-error'
                                    : 'border-l-status-warn/70'
                                }`}
                                onClick={() => void studio.jumpToValidationIssue(iss)}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className={`text-[11px] truncate ${
                                      groupBy === 'rule'
                                        ? 'font-mono font-medium text-main'
                                        : 'text-dim'
                                    }`}
                                  >
                                    {groupBy === 'rule'
                                      ? issueSource(iss, manifestFile)
                                      : formatIssueRuleLabel(iss.code)}
                                  </span>
                                  {iss.line ? (
                                    <span className="text-[10px] font-mono text-dim shrink-0">
                                      L{iss.line}
                                    </span>
                                  ) : null}
                                </div>
                                <p
                                  className={`m-0 text-[12px] leading-[1.45] ${
                                    isErr ? 'text-body' : 'text-muted'
                                  }`}
                                >
                                  {iss.message}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          /* Stats Tab */
          <div className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-4">
            {stats ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-card border border-border rounded-[5px] px-3 py-2">
                    <div className="text-[10px] uppercase tracking-[0.4px] text-dim font-semibold">
                      Guides
                    </div>
                    <div className="text-lg font-semibold text-main font-mono mt-0.5">
                      {stats.total_guides}
                    </div>
                  </div>
                  <div className="bg-card border border-border rounded-[5px] px-3 py-2">
                    <div className="text-[10px] uppercase tracking-[0.4px] text-dim font-semibold">
                      Tours
                    </div>
                    <div className="text-lg font-semibold text-main font-mono mt-0.5">
                      {stats.tour_count}
                    </div>
                  </div>
                  <div className="bg-card border border-border rounded-[5px] px-3 py-2">
                    <div className="text-[10px] uppercase tracking-[0.4px] text-dim font-semibold">
                      Prereq Edges
                    </div>
                    <div className="text-lg font-semibold text-main font-mono mt-0.5">
                      {stats.total_prereq_edges}
                    </div>
                    <div className="text-[10px] text-dim">
                      Max depth: {stats.max_prereq_depth}
                    </div>
                  </div>
                  <div className="bg-card border border-border rounded-[5px] px-3 py-2">
                    <div className="text-[10px] uppercase tracking-[0.4px] text-dim font-semibold">
                      Sub-Guide Edges
                    </div>
                    <div className="text-lg font-semibold text-main font-mono mt-0.5">
                      {stats.total_sub_guide_edges}
                    </div>
                    <div className="text-[10px] text-dim">
                      Max depth: {stats.max_hierarchy_depth}
                    </div>
                  </div>
                </div>

                {/* Scope Distribution */}
                <div className="flex flex-col gap-2">
                  <span className="field-label">Scope Distribution</span>
                  <div className="bg-card border border-border rounded-[5px] p-3 flex flex-col gap-2.5">
                    {allScopes.length === 0 ? (
                      <span className="text-xs text-dim italic">No scopes declared</span>
                    ) : (
                      allScopes.map((sc) => {
                        const count = stats.scope_distribution?.[sc] || 0;
                        const pct = totalGuides > 0 ? Math.round((count / totalGuides) * 100) : 0;
                        return (
                          <div key={sc} className="flex flex-col gap-1">
                            <div className="flex justify-between items-center text-xs">
                              <span className="text-main capitalize font-medium">{sc}</span>
                              <span className="text-[11px] font-mono text-dim">
                                {count} ({pct}%)
                              </span>
                            </div>
                            <div className="mastery-track">
                              <div className="mastery-fill" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Orphan Guides */}
                <div className="flex flex-col gap-1.5">
                  <span className="field-label">
                    Orphan Guides ({stats.orphan_guide_ids?.length || 0})
                  </span>
                  {stats.orphan_guide_ids && stats.orphan_guide_ids.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {stats.orphan_guide_ids.map((gid) => (
                        <button
                          key={gid}
                          type="button"
                          className="meta-chip clickable-chip"
                          onClick={() => {
                            studio.setWorkspaceMode('graph');
                            studio.setGraphCenterView('reader');
                            void studio.selectGuide(gid);
                            if (studio.layout.isCompactViewport) {
                              studio.closeHealthDrawer();
                            }
                          }}
                        >
                          {gid}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-dim italic">
                      No orphan guides — every guide is connected.
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="text-xs text-dim text-center py-8">Loading statistics…</div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
});

export default GraphHealthDrawer;
