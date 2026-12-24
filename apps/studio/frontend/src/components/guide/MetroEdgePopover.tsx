import { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import {
  getEligiblePrerequisites,
  getEligibleSubGuides
} from '../../stores/guideEditorHelpers';
import type { graph } from '../../../wailsjs/go/models';
import { segmentLabel } from '@qst/ui/stores/segments';
import { SEGMENT_PLACEHOLDER } from './SegmentHint';

export interface MetroEdgePopoverProps {
  guideId: string;
  x: number;
  y: number;
  onClose: () => void;
}

const MetroEdgePopover = observer(function MetroEdgePopover({
  guideId,
  x,
  y,
  onClose
}: MetroEdgePopoverProps) {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const activeGraph = studio.graph;
  const guide = activeGraph?.guides.find((g) => g.id === guideId) || null;

  const [subTarget, setSubTarget] = useState('');
  const [subAdherence, setSubAdherence] = useState(activeGraph?.adherences?.[0] || '');
  const [subSegment, setSubSegment] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    setSubTarget('');
    setSubAdherence(activeGraph?.adherences?.[0] || '');
    setSubSegment(`1-${Math.max(1, guide?.line_count || 1)}`);
    setErrors([]);
  }, [guideId, guide?.line_count, activeGraph?.adherences]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const scopes = activeGraph?.scopes || [];
  const adherences = activeGraph?.adherences || [];
  const scopeLevel = guide ? scopes.indexOf(guide.scope) : -1;
  const isNonLeaf = scopeLevel > 0;

  const eligiblePrereqs = useMemo(() => {
    if (!activeGraph || !guide) return [];
    return getEligiblePrerequisites(activeGraph, guide.id, guide.scope, guide.prerequisites || []);
  }, [activeGraph, guide]);

  const eligibleSubGuides = useMemo(() => {
    if (!activeGraph || !guide) return [];
    return getEligibleSubGuides(activeGraph, guide.id, guide.scope);
  }, [activeGraph, guide]);

  if (!activeGraph || !guide) return null;

  const popWidth = 310;
  const popMaxHeight = 380;
  const clampedX = Math.min(Math.max(10, x), Math.max(10, window.innerWidth - popWidth - 10));
  const clampedY = Math.min(Math.max(10, y), Math.max(10, window.innerHeight - popMaxHeight - 10));

  async function applyMutation(
    mutator: (detail: graph.GuideDetailDTO) => {
      prerequisites: string[];
      sub_guides: Array<{ guide: string; adherence: string; segment: string }>;
    }
  ) {
    setBusy(true);
    setErrors([]);
    try {
      const res = await studio.mutateGuideEdges(guideId, mutator);
      if (!res.saved) {
        const msgs = (res.validation?.issues || [])
          .filter((iss) => iss.severity === 'error')
          .map((iss) => iss.message);
        setErrors(msgs.length > 0 ? msgs : ['Link update blocked by graph validation.']);
      }
    } catch (err: any) {
      setErrors([String(err?.message || err || 'Failed to update links')]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      ref={popoverRef}
      data-metro-interactive="true"
      className="fixed w-[310px] max-w-[92vw] max-h-[380px] bg-surface border border-border rounded-[6px] shadow-[var(--shadow-popover)] z-[9975] flex flex-col overflow-hidden"
      style={{ left: `${clampedX}px`, top: `${clampedY}px` }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-border bg-card flex justify-between items-center gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-xs font-semibold text-main truncate" title={guide.id}>
            {guide.id}
          </span>
          <span className="scope-pill">{guide.scope}</span>
        </div>
        <button
          type="button"
          className="bg-transparent border-none text-dim hover:text-main text-xs px-1 py-0.5 rounded"
          onClick={onClose}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3 text-xs">
        {/* Prerequisites */}
        <div className="flex flex-col gap-1.5">
          <span className="field-label">
            Prerequisites ({guide.prerequisites?.length || 0})
          </span>
          {guide.prerequisites && guide.prerequisites.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {guide.prerequisites.map((p) => (
                <span
                  key={p}
                  className="inline-flex items-center gap-1 bg-card border border-border rounded px-2 py-0.5 text-[11px] text-main"
                >
                  <span>{p}</span>
                  <button
                    type="button"
                    disabled={busy}
                    className="bg-transparent border-none text-dim hover:text-danger p-0 text-xs leading-none disabled:opacity-35"
                    onClick={() =>
                      void applyMutation((d) => ({
                        prerequisites: (d.prerequisites || []).filter((id) => id !== p),
                        sub_guides: (d.sub_guides || []).map((sg) => ({
                          guide: sg.guide,
                          adherence: sg.adherence,
                          segment: sg.segment
                        }))
                      }))
                    }
                    title={`Unlink prerequisite ${p}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          {eligiblePrereqs.length > 0 ? (
            <select
              value=""
              disabled={busy}
              onChange={(e) => {
                const target = e.target.value;
                if (!target) return;
                void applyMutation((d) => ({
                  prerequisites: [...(d.prerequisites || []), target],
                  sub_guides: (d.sub_guides || []).map((sg) => ({
                    guide: sg.guide,
                    adherence: sg.adherence,
                    segment: sg.segment
                  }))
                }));
              }}
              className="input-field py-1 text-xs"
            >
              <option value="">+ Add {guide.scope} prerequisite…</option>
              {eligiblePrereqs.map((cand) => (
                <option key={cand.id} value={cand.id}>
                  {cand.id}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-[11px] text-dim italic">
              No eligible {guide.scope} guides to link
            </span>
          )}
        </div>

        {/* Sub-Guides (non-leaf scopes or guides that already have sub_guides) */}
        {(isNonLeaf || (guide.sub_guides && guide.sub_guides.length > 0)) && (
          <div className="flex flex-col gap-1.5 border-t border-border pt-2.5">
            <span className="field-label">
              Sub-Guides ({guide.sub_guides?.length || 0})
            </span>

            {guide.sub_guides && guide.sub_guides.length > 0 && (
              <div className="flex flex-col gap-1">
                {guide.sub_guides.map((sg, idx) => (
                  <div
                    key={`${sg.guide}-${sg.segment}-${idx}`}
                    className="flex items-center justify-between gap-2 bg-card border border-border rounded px-2 py-1 text-[11px]"
                  >
                    <span className="text-main truncate">{sg.guide}</span>
                    <div className="flex items-center gap-1.5 shrink-0 text-[10px] text-dim">
                      <span className="font-mono truncate max-w-[120px]" title={sg.segment}>
                        {segmentLabel(sg.segment, 'L')}
                      </span>
                      <span>{sg.adherence}</span>
                      <button
                        type="button"
                        disabled={busy}
                        className="bg-transparent border-none text-dim hover:text-danger p-0 text-xs leading-none disabled:opacity-35"
                        onClick={() =>
                          void applyMutation((d) => ({
                            prerequisites: [...(d.prerequisites || [])],
                            sub_guides: (d.sub_guides || [])
                              .filter((_, i) => i !== idx)
                              .map((item) => ({
                                guide: item.guide,
                                adherence: item.adherence,
                                segment: item.segment
                              }))
                          }))
                        }
                        title={`Unlink sub-guide ${sg.guide}`}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {isNonLeaf && eligibleSubGuides.length > 0 && (
              <div className="flex flex-col gap-1.5 mt-0.5">
                <select
                  value={subTarget}
                  disabled={busy}
                  onChange={(e) => setSubTarget(e.target.value)}
                  className="input-field py-1 text-xs"
                >
                  <option value="">Select sub-guide to link…</option>
                  {eligibleSubGuides.map((cand) => (
                    <option key={cand.id} value={cand.id}>
                      {cand.id} ({cand.scope})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-[1fr_80px_auto] gap-1 items-center">
                  <select
                    value={subAdherence}
                    disabled={busy}
                    onChange={(e) => setSubAdherence(e.target.value)}
                    className="input-field py-1 text-xs min-w-0"
                  >
                    {adherences.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={subSegment}
                    disabled={busy}
                    onChange={(e) => setSubSegment(e.target.value)}
                    placeholder={SEGMENT_PLACEHOLDER}
                    className="input-field py-1 text-xs font-mono"
                    title={`Lines (1-${Math.max(1, guide.line_count)}), ## headings or @markers, separated by commas`}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm h-6 px-2 shrink-0"
                    disabled={busy || !subTarget}
                    onClick={() => {
                      const target = subTarget;
                      const adherence = subAdherence || adherences[0] || '';
                      const segment =
                        subSegment.trim() || `1-${Math.max(1, guide.line_count || 1)}`;
                      void applyMutation((d) => ({
                        prerequisites: [...(d.prerequisites || [])],
                        sub_guides: [
                          ...(d.sub_guides || []).map((item) => ({
                            guide: item.guide,
                            adherence: item.adherence,
                            segment: item.segment
                          })),
                          { guide: target, adherence, segment }
                        ]
                      })).then(() => {
                        setSubTarget('');
                      });
                    }}
                  >
                    Link
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Inline Validation Error Strip */}
      {errors.length > 0 && (
        <div className="px-3 py-2 bg-status-error/10 border-t border-status-error/30 text-[11px] text-status-error max-h-24 overflow-y-auto shrink-0">
          <div className="flex justify-between items-center mb-0.5">
            <span className="font-semibold">Blocked</span>
            <button
              type="button"
              className="bg-transparent border-none text-status-error/80 hover:text-status-error text-[10.5px] p-0"
              onClick={() => setErrors([])}
            >
              Dismiss
            </button>
          </div>
          <ul className="m-0 pl-3.5 flex flex-col gap-0.5">
            {errors.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
});

export default MetroEdgePopover;
