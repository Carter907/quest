import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';
import { renderMarkdownWithLatex } from '@qst/ui/markdown';
import MarkdownView from '@qst/ui/components/shared/MarkdownView';
import {
  formatExpectedNumericSpec,
  parseNumericExpression,
  type NumericSpecLike
} from '@qst/ui/stores/numericGrading';
import { stripMathDelimiters } from '@qst/ui/stores/mathGrading';
import { buildSpellingMask } from '@qst/ui/stores/spellingGrading';
import type { EditableNumericSpec } from '../../stores/types';

function previewNumericSpec(editable: EditableNumericSpec): NumericSpecLike {
  const spec: NumericSpecLike = {
    unit: editable.unit.trim() || undefined,
    display_answer: editable.displayAnswer.trim() || undefined
  };
  if (editable.mode === 'range') {
    const pMin = parseNumericExpression(editable.min);
    const pMax = parseNumericExpression(editable.max);
    if (pMin.ok) spec.min = pMin.value;
    if (pMax.ok) spec.max = pMax.value;
  } else {
    const pVal = parseNumericExpression(editable.value);
    if (pVal.ok) spec.value = pVal.value;
    const pTol = parseNumericExpression(editable.tolerance);
    if (pTol.ok && pTol.value >= 0) {
      spec.tolerance = pTol.value;
      spec.tolerance_type = editable.toleranceType;
    }
  }
  return spec;
}

const BuilderPreview = observer(function BuilderPreview() {
  const studio = useStudio();
  return (
    <div className="bg-card border border-border rounded p-2.5 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-[9px] font-bold uppercase bg-surface border border-border rounded-[2px] px-[5px] py-px text-muted">
          {studio.builder.itemType.replace(/_/g, ' ')}
        </span>
        {studio.builder.itemTitle && (
          <div className="text-xs font-semibold text-main">{studio.builder.itemTitle}</div>
        )}
      </div>

      <MarkdownView
        source={studio.builder.itemPrompt || '(No prompt entered yet)'}
        className="qst-prose"
      />

      {studio.builder.itemType === 'multiple_choice' ||
      studio.builder.itemType === 'true_false' ||
      studio.builder.itemType === 'multiple_answers' ? (
        <div className="flex flex-col gap-[5px]">
          {studio.builder.itemChoices.map((ch) => (
            <div
              key={ch.id}
              className={`bg-surface border rounded-[3px] px-2 py-1.5 ${
                ch.correct ? 'border-accent' : 'border-border'
              }`}
            >
              <div className="flex items-start gap-1.5">
                <span
                  className={`font-mono text-[8.5px] font-semibold tracking-[0.06em] px-1.5 py-px rounded-[2px] border shrink-0 mt-0.5 ${
                    ch.correct
                      ? 'bg-selection border-accent/45 text-accent'
                      : 'bg-card border-border text-dim'
                  }`}
                >
                  {ch.correct ? 'CORRECT' : 'OPTION'}
                </span>
                <MarkdownView
                  source={ch.text || '(Empty option)'}
                  className="flex-1 min-w-0 qst-prose qst-prose-compact text-main"
                />
              </div>
              {ch.feedback && (
                <MarkdownView
                  source={ch.feedback}
                  className="mt-[3px] text-[10px] text-dim pl-3.5 qst-prose qst-prose-compact"
                />
              )}
            </div>
          ))}
        </div>
      ) : studio.builder.itemType === 'fill_in_the_blank' ? (
        <div className="bg-surface border border-border rounded-[3px] p-2 flex flex-col gap-[5px]">
          <span className="field-label">Declared Blanks</span>
          {studio.builder.itemBlanks.map((b, idx) => {
            const numExp =
              b.type === 'numeric' ? formatExpectedNumericSpec(previewNumericSpec(b.numeric)) : null;
            const mathAnswers =
              b.type === 'math'
                ? b.math.answers.map((a) => stripMathDelimiters(a)).filter(Boolean)
                : [];
            return (
              <div key={idx} className="flex items-center gap-1.5 text-[11px] flex-wrap">
                <span className="font-mono font-bold text-main">[{b.token}]</span>
                {b.type === 'dropdown' ? (
                  <span className="qst-inline-md text-body">
                    Dropdown:{' '}
                    <strong
                      dangerouslySetInnerHTML={{
                        __html: renderMarkdownWithLatex(b.correct || '(none)', true)
                      }}
                    />
                    {b.options.some((o) => o.trim()) && (
                      <>
                        {' '}
                        (Options:{' '}
                        <span
                          dangerouslySetInnerHTML={{
                            __html: b.options
                              .filter((o) => o.trim())
                              .map((o) => renderMarkdownWithLatex(o, true))
                              .join(', ')
                          }}
                        />
                        )
                      </>
                    )}
                  </span>
                ) : b.type === 'numeric' && numExp ? (
                  <span className="qst-inline-md text-body flex items-center gap-1 flex-wrap">
                    <span>Numeric:</span>
                    {numExp.primaryIsMarkdown ? (
                      <span
                        dangerouslySetInnerHTML={{
                          __html: renderMarkdownWithLatex(numExp.primary, true)
                        }}
                      />
                    ) : (
                      <strong>{numExp.primary}</strong>
                    )}
                    {numExp.unit && (
                      <span
                        dangerouslySetInnerHTML={{
                          __html: renderMarkdownWithLatex(numExp.unit, true)
                        }}
                      />
                    )}
                    {numExp.toleranceNote && <span>({numExp.toleranceNote})</span>}
                  </span>
                ) : b.type === 'math' ? (
                  <span className="qst-inline-md text-body">
                    Math ({b.math.gradingMode}):{' '}
                    {mathAnswers.length > 0 ? (
                      <span
                        dangerouslySetInnerHTML={{
                          __html: mathAnswers
                            .map((a) => renderMarkdownWithLatex(`$${a}$`, true))
                            .join(' or ')
                        }}
                      />
                    ) : (
                      <strong>(unset)</strong>
                    )}
                  </span>
                ) : (
                  <span className="text-body">
                    Text Answers:{' '}
                    <strong>{b.answers.filter((a) => a.trim()).join(' | ')}</strong>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ) : studio.builder.itemType === 'numerical' ? (
        (() => {
          const numExp = formatExpectedNumericSpec(previewNumericSpec(studio.builder.itemNumeric));
          return (
            <>
              <div className="bg-surface border border-border rounded-[3px] p-2 flex flex-col gap-[5px]">
                <span className="field-label">Expected Numerical Answer</span>
                <div className="flex items-center gap-1.5 text-[11px] qst-inline-md flex-wrap">
                  {numExp.primaryIsMarkdown ? (
                    <span
                      dangerouslySetInnerHTML={{
                        __html: renderMarkdownWithLatex(numExp.primary, true)
                      }}
                    />
                  ) : (
                    <strong>{numExp.primary}</strong>
                  )}
                  {numExp.unit && (
                    <span
                      dangerouslySetInnerHTML={{
                        __html: renderMarkdownWithLatex(numExp.unit, true)
                      }}
                    />
                  )}
                  {numExp.toleranceNote && <span>({numExp.toleranceNote})</span>}
                </div>
              </div>
              {studio.builder.itemSolution && (
                <div className="bg-surface border border-border rounded-[3px] p-2 text-[11px]">
                  <span className="field-label">Worked Solution:</span>
                  <MarkdownView source={studio.builder.itemSolution} className="qst-prose mt-1" />
                </div>
              )}
            </>
          );
        })()
      ) : studio.builder.itemType === 'math_expression' ? (
        (() => {
          const mathAnswers = studio.builder.itemMath.answers
            .map((a) => stripMathDelimiters(a))
            .filter(Boolean);
          return (
            <>
              <div className="bg-surface border border-border rounded-[3px] p-2 flex flex-col gap-[5px]">
                <span className="field-label">
                  Expected Math Expression (
                  {studio.builder.itemMath.gradingMode === 'exact' ? 'Exact Form' : 'Equivalent'})
                </span>
                <div className="flex items-center gap-1.5 text-[11px] qst-inline-md flex-wrap">
                  {mathAnswers.length > 0 ? (
                    <span
                      dangerouslySetInnerHTML={{
                        __html: mathAnswers
                          .map((a) => renderMarkdownWithLatex(`$${a}$`, true))
                          .join(' &nbsp;or&nbsp; ')
                      }}
                    />
                  ) : (
                    <strong>(unset)</strong>
                  )}
                </div>
              </div>
              {studio.builder.itemSolution && (
                <div className="bg-surface border border-border rounded-[3px] p-2 text-[11px]">
                  <span className="field-label">Worked Solution:</span>
                  <MarkdownView source={studio.builder.itemSolution} className="qst-prose mt-1" />
                </div>
              )}
            </>
          );
        })()
      ) : studio.builder.itemType === 'spelling' ? (
        (() => {
          const sp = studio.builder.itemSpelling;
          const answer = sp.answer.trim();
          const ratioNum = sp.revealRatio.trim() ? Number(sp.revealRatio.trim()) : undefined;
          const previewMask = buildSpellingMask({
            answer,
            mask: sp.mask.trim() || undefined,
            reveal_ratio:
              typeof ratioNum === 'number' && Number.isFinite(ratioNum) ? ratioNum : undefined,
            case_sensitive: sp.caseSensitive
          });
          const alts = sp.acceptedAnswers.map((a) => a.trim()).filter(Boolean);
          return (
            <>
              <div className="bg-surface border border-border rounded-[3px] p-2 flex flex-col gap-1.5">
                <span className="field-label">
                  Spelling Preview{sp.caseSensitive ? ' (Case-Sensitive)' : ''}
                </span>
                {answer ? (
                  <div className="flex flex-wrap items-center gap-1">
                    {previewMask.answerChars.map((ch, idx) =>
                      /\s/.test(ch) ? (
                        <span key={idx} className="w-2.5" />
                      ) : (
                        <span
                          key={idx}
                          className={`inline-flex items-center justify-center min-w-[20px] h-[24px] px-1 rounded-[3px] border font-mono text-[11px] ${
                            previewMask.revealed[idx]
                              ? 'bg-card border-border text-main font-semibold'
                              : 'bg-primary/50 border-dashed border-border-focus/60 text-dim'
                          }`}
                        >
                          {previewMask.revealed[idx] ? ch : '_'}
                        </span>
                      )
                    )}
                  </div>
                ) : (
                  <span className="text-[11px] text-dim">(No target word entered yet)</span>
                )}
                {answer && (
                  <div className="text-[10.5px] text-muted">
                    Answer: <code className="font-mono text-main">{answer}</code>
                    {alts.length > 0 && (
                      <span>
                        {' '}
                        · Also accepts:{' '}
                        <code className="font-mono text-main">{alts.join(', ')}</code>
                      </span>
                    )}
                  </div>
                )}
              </div>
              {studio.builder.itemSolution && (
                <div className="bg-surface border border-border rounded-[3px] p-2 text-[11px]">
                  <span className="field-label">Explanation:</span>
                  <MarkdownView source={studio.builder.itemSolution} className="qst-prose mt-1" />
                </div>
              )}
            </>
          );
        })()
      ) : studio.builder.itemType === 'matching' ? (
        <div className="bg-surface border border-border rounded-[3px] p-2 flex flex-col gap-[5px]">
          <span className="field-label">Matching Pairs</span>
          {studio.builder.itemPairs.map((p, idx) => (
            <div key={idx} className="flex items-center gap-2 text-[11px]">
              <span
                className="font-semibold text-main qst-inline-md"
                dangerouslySetInnerHTML={{
                  __html: renderMarkdownWithLatex(p.prompt || '(prompt)', true)
                }}
              />
              <span className="text-dim font-bold">→</span>
              <span
                className="text-muted qst-inline-md"
                dangerouslySetInnerHTML={{
                  __html: renderMarkdownWithLatex(p.target || '(target)', true)
                }}
              />
            </div>
          ))}
          {studio.builder.itemDistractors.length > 0 && (
            <div className="mt-1 text-[10px] text-dim flex items-center gap-1.5 flex-wrap">
              <span className="field-label">Distractors:</span>
              <span
                className="qst-inline-md"
                dangerouslySetInnerHTML={{
                  __html: studio.builder.itemDistractors
                    .filter((d) => d.trim())
                    .map((d) => renderMarkdownWithLatex(d, true))
                    .join(', ')
                }}
              />
            </div>
          )}
        </div>
      ) : studio.builder.itemType === 'ordering' ? (
        <div className="bg-surface border border-border rounded-[3px] p-2 flex flex-col gap-[5px]">
          {studio.builder.itemTopLabel && (
            <div className="text-[9px] font-bold uppercase text-dim px-1 py-0.5 bg-card rounded-[2px]">
              Top: {studio.builder.itemTopLabel}
            </div>
          )}
          <div className="flex flex-col gap-[3px] px-1 py-0.5">
            {studio.builder.itemOrderItems.map((it, idx) => (
              <div key={idx} className="flex items-center gap-1.5 text-[11px]">
                <span className="text-[11px] text-dim font-semibold w-4">{idx + 1}.</span>
                <span
                  className="qst-inline-md"
                  dangerouslySetInnerHTML={{
                    __html: renderMarkdownWithLatex(it || '(empty item)', true)
                  }}
                />
              </div>
            ))}
          </div>
          {studio.builder.itemBottomLabel && (
            <div className="text-[9px] font-bold uppercase text-dim px-1 py-0.5 bg-card rounded-[2px]">
              Bottom: {studio.builder.itemBottomLabel}
            </div>
          )}
        </div>
      ) : studio.builder.itemType === 'essay' && studio.builder.itemSolution ? (
        <div className="bg-surface border border-border rounded-[3px] p-2 text-[11px]">
          <span className="field-label">Reference Solution / Rubric:</span>
          <MarkdownView source={studio.builder.itemSolution} className="qst-prose mt-1" />
        </div>
      ) : null}
    </div>
  );
});

export default BuilderPreview;
