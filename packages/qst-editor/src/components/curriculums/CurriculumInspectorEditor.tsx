import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';
import { generateUniqueId } from '../../stores/curriculumEditorHelpers';

const TRIAGE_PRIORITIES = ['use', 'selective', 'skim', 'skip'];

const CurriculumInspectorEditor = observer(function CurriculumInspectorEditor() {
  const studio = useStudio();
  const draft = studio.curriculum.draft;
  const tab = studio.layout.activeCurriculumTab;
  const [tagInput, setTagInput] = useState('');

  if (!draft) return null;

  function addTag() {
    const t = tagInput.trim();
    if (!t) return;
    studio.curriculum.updateDraft((d) => {
      if (!d.tags.includes(t)) d.tags.push(t);
    });
    setTagInput('');
  }

  if (tab === 'overview') {
    return (
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label className="field-label">Title</label>
          <input
            type="text"
            value={draft.title}
            onChange={(e) => studio.curriculum.updateDraft((d) => { d.title = e.target.value; })}
            className="input-field text-xs"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="field-label">Subtitle</label>
          <input
            type="text"
            value={draft.subtitle}
            onChange={(e) => studio.curriculum.updateDraft((d) => { d.subtitle = e.target.value; })}
            className="input-field text-xs"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="field-label">Description (Markdown)</label>
          <textarea
            rows={4}
            value={draft.description}
            onChange={(e) => studio.curriculum.updateDraft((d) => { d.description = e.target.value; })}
            className="input-field text-xs resize-y"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="field-label">Timeline</label>
          <input
            type="text"
            value={draft.timeline}
            onChange={(e) => studio.curriculum.updateDraft((d) => { d.timeline = e.target.value; })}
            placeholder="e.g., 4 weeks · 6 hrs/week"
            className="input-field text-xs"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="field-label">Target Outcome</label>
          <textarea
            rows={2}
            value={draft.target_outcome}
            onChange={(e) =>
              studio.curriculum.updateDraft((d) => { d.target_outcome = e.target.value; })
            }
            className="input-field text-xs resize-y"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="field-label">Profile</label>
          <input
            type="text"
            value={draft.profile}
            onChange={(e) => studio.curriculum.updateDraft((d) => { d.profile = e.target.value; })}
            placeholder="e.g., Self-paced deep dive"
            className="input-field text-xs"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="field-label">Tags</label>
          <div className="flex flex-wrap gap-1">
            {draft.tags.map((tag, idx) => (
              <span
                key={`${tag}-${idx}`}
                className="inline-flex items-center gap-1 text-[10.5px] px-1.5 py-0.5 rounded bg-card border border-border text-muted"
              >
                <span>{tag}</span>
                <button
                  type="button"
                  className="bg-transparent border-none p-0 text-dim hover:text-status-error cursor-pointer text-[10px]"
                  onClick={() => studio.curriculum.updateDraft((d) => { d.tags.splice(idx, 1); })}
                >
                  ✕
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-1">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTag();
                }
              }}
              placeholder="Add tag..."
              className="input-field text-xs flex-1"
            />
            <button type="button" className="btn btn-secondary text-xs" onClick={addTag}>
              Add
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (tab === 'resources') {
    return (
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-4">
        {/* Primary Spine */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="field-label">Primary Spine</span>
            <button
              type="button"
              className="bg-transparent border-none text-[11px] text-accent hover:underline cursor-pointer"
              onClick={() =>
                studio.curriculum.updateDraft((d) => {
                  d.resources.primary_spine.push({ title: '', url: '', note: '' });
                })
              }
            >
              + Add Link
            </button>
          </div>
          {draft.resources.primary_spine.length === 0 ? (
            <div className="text-[11px] text-dim italic">No primary spine resources.</div>
          ) : (
            draft.resources.primary_spine.map((res, idx) => (
              <div key={idx} className="bg-card border border-border rounded p-2 flex flex-col gap-1.5">
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={res.title}
                    onChange={(e) =>
                      studio.curriculum.updateDraft((d) => {
                        d.resources.primary_spine[idx].title = e.target.value;
                      })
                    }
                    placeholder="Resource title"
                    className="input-field text-xs flex-1"
                  />
                  <button
                    type="button"
                    className="bg-transparent border-none text-dim hover:text-status-error cursor-pointer text-xs px-1"
                    onClick={() =>
                      studio.curriculum.updateDraft((d) => {
                        d.resources.primary_spine.splice(idx, 1);
                      })
                    }
                  >
                    ✕
                  </button>
                </div>
                <input
                  type="text"
                  value={res.url}
                  onChange={(e) =>
                    studio.curriculum.updateDraft((d) => {
                      d.resources.primary_spine[idx].url = e.target.value;
                    })
                  }
                  placeholder="https://..."
                  className="input-field font-mono text-[11px]"
                />
                <input
                  type="text"
                  value={res.note}
                  onChange={(e) =>
                    studio.curriculum.updateDraft((d) => {
                      d.resources.primary_spine[idx].note = e.target.value;
                    })
                  }
                  placeholder="Short note (optional)"
                  className="input-field text-[11px]"
                />
              </div>
            ))
          )}
        </div>

        {/* Triage Tables */}
        <div className="flex flex-col gap-2 pt-2 border-t border-border-subtle">
          <div className="flex items-center justify-between">
            <span className="field-label">Resource Triage</span>
            <button
              type="button"
              className="bg-transparent border-none text-[11px] text-accent hover:underline cursor-pointer"
              onClick={() =>
                studio.curriculum.updateDraft((d) => {
                  d.resources.triage.push({ source: '', path: '', rows: [] });
                })
              }
            >
              + Add Table
            </button>
          </div>
          {draft.resources.triage.length === 0 ? (
            <div className="text-[11px] text-dim italic">No triage tables.</div>
          ) : (
            draft.resources.triage.map((tr, ti) => (
              <div key={ti} className="bg-card border border-border rounded p-2 flex flex-col gap-2">
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={tr.source}
                    onChange={(e) =>
                      studio.curriculum.updateDraft((d) => {
                        d.resources.triage[ti].source = e.target.value;
                      })
                    }
                    placeholder="Source name"
                    className="input-field text-xs flex-1"
                  />
                  <button
                    type="button"
                    className="bg-transparent border-none text-dim hover:text-status-error cursor-pointer text-xs px-1"
                    onClick={() =>
                      studio.curriculum.updateDraft((d) => { d.resources.triage.splice(ti, 1); })
                    }
                  >
                    ✕
                  </button>
                </div>
                <input
                  type="text"
                  value={tr.path}
                  onChange={(e) =>
                    studio.curriculum.updateDraft((d) => {
                      d.resources.triage[ti].path = e.target.value;
                    })
                  }
                  placeholder="Path or reference (optional)"
                  className="input-field font-mono text-[11px]"
                />
                <div className="flex flex-col gap-1.5">
                  {tr.rows.map((row, ri) => (
                    <div key={ri} className="flex flex-col gap-1 bg-surface border border-border-subtle rounded p-1.5">
                      <div className="flex items-center gap-1">
                        <select
                          value={row.priority}
                          onChange={(e) =>
                            studio.curriculum.updateDraft((d) => {
                              d.resources.triage[ti].rows[ri].priority = e.target.value;
                            })
                          }
                          className="input-field text-[10.5px] py-0.5 px-1 w-24"
                        >
                          {TRIAGE_PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={row.section}
                          onChange={(e) =>
                            studio.curriculum.updateDraft((d) => {
                              d.resources.triage[ti].rows[ri].section = e.target.value;
                            })
                          }
                          placeholder="Section / chapters"
                          className="input-field text-[11px] flex-1"
                        />
                        <button
                          type="button"
                          className="bg-transparent border-none text-dim hover:text-status-error cursor-pointer text-xs px-1"
                          onClick={() =>
                            studio.curriculum.updateDraft((d) => {
                              d.resources.triage[ti].rows.splice(ri, 1);
                            })
                          }
                        >
                          ✕
                        </button>
                      </div>
                      <input
                        type="text"
                        value={row.note}
                        onChange={(e) =>
                          studio.curriculum.updateDraft((d) => {
                            d.resources.triage[ti].rows[ri].note = e.target.value;
                          })
                        }
                        placeholder="Triage note"
                        className="input-field text-[11px]"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    className="self-start bg-transparent border-none text-[10.5px] text-accent hover:underline cursor-pointer"
                    onClick={() =>
                      studio.curriculum.updateDraft((d) => {
                        d.resources.triage[ti].rows.push({
                          priority: 'use',
                          section: '',
                          note: ''
                        });
                      })
                    }
                  >
                    + Add Row
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // Sign-Off tab
  return (
    <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <span className="field-label">Sign-Off Gates ({draft.signoff_checklist.length})</span>
        <button
          type="button"
          className="bg-transparent border-none text-[11px] text-accent hover:underline cursor-pointer"
          onClick={() =>
            studio.curriculum.updateDraft((d) => {
              d.signoff_checklist.push({
                id: generateUniqueId(
                  'signoff',
                  d.signoff_checklist.map((s) => s.id)
                ),
                text: ''
              });
            })
          }
        >
          + Add Gate
        </button>
      </div>
      {draft.signoff_checklist.length === 0 ? (
        <div className="text-[11px] text-dim italic">
          No track-level sign-off gates yet. Add capstone verification items here.
        </div>
      ) : (
        draft.signoff_checklist.map((s, idx) => (
          <div key={s.id} className="flex items-center gap-1.5">
            <input
              type="text"
              value={s.text}
              onChange={(e) =>
                studio.curriculum.updateDraft((d) => {
                  d.signoff_checklist[idx].text = e.target.value;
                })
              }
              placeholder="Final verification gate..."
              className="input-field text-xs flex-1"
            />
            <button
              type="button"
              className="bg-transparent border-none text-dim hover:text-status-error cursor-pointer text-xs px-1"
              onClick={() =>
                studio.curriculum.updateDraft((d) => { d.signoff_checklist.splice(idx, 1); })
              }
            >
              ✕
            </button>
          </div>
        ))
      )}
    </div>
  );
});

export default CurriculumInspectorEditor;
