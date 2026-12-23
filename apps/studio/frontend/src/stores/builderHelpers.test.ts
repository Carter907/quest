import { describe, expect, it } from 'vitest';
import { graph } from '../../wailsjs/go/models';
import {
  buildMathSpecPayload,
  buildNumericSpecPayload,
  buildQuizItemPayload,
  buildSpellingSpecPayload,
  type BuilderFormSnapshot
} from './builderHelpers';
import {
  defaultBlank,
  defaultChoices,
  defaultMathSpec,
  defaultNumericSpec,
  defaultSpellingSpec
} from './types';

const SAMPLE_GUIDE: graph.GuideDetailDTO = graph.GuideDetailDTO.createFrom({
  id: 'derivatives',
  scope: 'definition',
  line_count: 42,
  body: '',
  prerequisites: [],
  sub_guides: []
});

function makeBaseForm(overrides: Partial<BuilderFormSnapshot> = {}): BuilderFormSnapshot {
  return {
    editingItemId: null,
    itemTitle: 'Power Rule',
    itemPrompt: 'What is the derivative of $x^2$?',
    itemType: 'multiple_choice',
    itemChoices: [
      { id: 'c1', text: '$2x$', correct: true, feedback: 'Correct!' },
      { id: 'c2', text: '$x$', correct: false, feedback: '' }
    ],
    itemBlanks: [defaultBlank('b1')],
    itemNumeric: defaultNumericSpec(),
    itemMath: defaultMathSpec(),
    itemSpelling: defaultSpellingSpec(),
    itemPairs: [
      { prompt: 'sin', target: 'cos' },
      { prompt: 'x^2', target: '2x' }
    ],
    itemDistractors: [],
    itemOrderItems: ['Step 1', 'Step 2'],
    itemTopLabel: '',
    itemBottomLabel: '',
    itemSolution: '',
    ...overrides
  };
}

describe('buildNumericSpecPayload', () => {
  it('builds a value + tolerance spec', () => {
    const res = buildNumericSpecPayload(
      {
        mode: 'value',
        value: 'pi/4',
        tolerance: '0.01',
        toleranceType: 'absolute',
        min: '',
        max: '',
        unit: 'rad',
        displayAnswer: '$\\frac{\\pi}{4}$'
      },
      'Numerical'
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.spec.value).toBeCloseTo(Math.PI / 4, 6);
      expect(res.spec.tolerance).toBe(0.01);
      expect(res.spec.tolerance_type).toBe('absolute');
      expect(res.spec.unit).toBe('rad');
      expect(res.spec.display_answer).toBe('$\\frac{\\pi}{4}$');
    }
  });

  it('rejects inverted min/max ranges', () => {
    const res = buildNumericSpecPayload(
      {
        ...defaultNumericSpec(),
        mode: 'range',
        min: '5',
        max: '2'
      },
      'Range'
    );
    expect(res.ok).toBe(false);
  });

  it('rejects percent tolerance without a numeric tolerance value', () => {
    const res = buildNumericSpecPayload(
      {
        ...defaultNumericSpec(),
        mode: 'value',
        value: '10',
        tolerance: '',
        toleranceType: 'percent'
      },
      'Numerical'
    );
    expect(res.ok).toBe(false);
  });
});

describe('buildMathSpecPayload', () => {
  it('strips math delimiters and deduplicates variables', () => {
    const res = buildMathSpecPayload(
      {
        answers: ['$2x + 1$'],
        gradingMode: 'equivalent',
        variables: 'x, y, x'
      },
      'Math'
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.spec.answer).toBe('2x + 1');
      expect(res.spec.grading_mode).toBe('equivalent');
      expect(res.spec.variables).toEqual(['x', 'y']);
    }
  });

  it('uses answers array when multiple variants are provided', () => {
    const res = buildMathSpecPayload(
      {
        answers: ['(x-1)(x+1)', 'x^2 - 1'],
        gradingMode: 'exact',
        variables: ''
      },
      'Math'
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.spec.answers).toEqual(['(x-1)(x+1)', 'x^2 - 1']);
      expect(res.spec.grading_mode).toBe('exact');
    }
  });

  it('rejects empty expected expressions', () => {
    const res = buildMathSpecPayload(
      { answers: ['   '], gradingMode: 'equivalent', variables: '' },
      'Math'
    );
    expect(res.ok).toBe(false);
  });
});

describe('buildQuizItemPayload', () => {
  it('requires a non-empty prompt', () => {
    const res = buildQuizItemPayload(SAMPLE_GUIDE, '1-10', makeBaseForm({ itemPrompt: '   ' }));
    expect(res.ok).toBe(false);
  });

  it('builds a multiple_choice item preserving editingItemId', () => {
    const res = buildQuizItemPayload(
      SAMPLE_GUIDE,
      '5-12',
      makeBaseForm({ editingItemId: 'q-custom-1' })
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.item.id).toBe('q-custom-1');
      expect(res.item.guide_id).toBe('derivatives');
      expect(res.item.segment).toBe('5-12');
      expect(res.item.choices).toHaveLength(2);
      expect(res.item.choices?.[0].correct).toBe(true);
    }
  });

  it('rejects multiple_choice with fewer than 2 non-empty options', () => {
    const res = buildQuizItemPayload(
      SAMPLE_GUIDE,
      '1-5',
      makeBaseForm({
        itemChoices: defaultChoices().map((c, idx) => ({
          ...c,
          text: idx === 0 ? 'Only one' : ''
        }))
      })
    );
    expect(res.ok).toBe(false);
  });

  it('builds a fill_in_the_blank item with text and numeric blanks', () => {
    const res = buildQuizItemPayload(
      SAMPLE_GUIDE,
      '1-5',
      makeBaseForm({
        itemType: 'fill_in_the_blank',
        itemPrompt: 'The derivative of $x^2$ is [b1] and at $x=3$ it is [n1].',
        itemBlanks: [
          { ...defaultBlank('b1'), type: 'text', answers: ['2x'] },
          {
            ...defaultBlank('n1'),
            type: 'numeric',
            numeric: { ...defaultNumericSpec(), value: '6' }
          }
        ]
      })
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.item.blanks?.b1.type).toBe('text');
      expect(res.item.blanks?.b1.answers).toEqual(['2x']);
      expect(res.item.blanks?.n1.type).toBe('numeric');
      expect(res.item.blanks?.n1.value).toBe(6);
    }
  });

  it('builds an ordering item with labels', () => {
    const res = buildQuizItemPayload(
      SAMPLE_GUIDE,
      '1-10',
      makeBaseForm({
        itemType: 'ordering',
        itemTopLabel: 'First',
        itemBottomLabel: 'Last',
        itemOrderItems: ['Parse', 'Validate', 'Build']
      })
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.item.items).toEqual(['Parse', 'Validate', 'Build']);
      expect(res.item.top_label).toBe('First');
      expect(res.item.bottom_label).toBe('Last');
    }
  });

  it('builds an essay item with solution rubric', () => {
    const res = buildQuizItemPayload(
      SAMPLE_GUIDE,
      '1-10',
      makeBaseForm({
        itemType: 'essay',
        itemSolution: 'Explain the limit definition.'
      })
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.item.type).toBe('essay');
      expect(res.item.solution).toBe('Explain the limit definition.');
    }
  });

  it('builds and validates a spelling item', () => {
    const built = buildQuizItemPayload(
      SAMPLE_GUIDE,
      '1-10',
      makeBaseForm({
        itemType: 'spelling',
        itemPrompt: 'Powerhouse of the cell',
        itemSpelling: {
          answer: 'mitochondria',
          acceptedAnswers: ['mitochondrion', 'Mitochondria'],
          mask: 'm_t_ch_ndr_a',
          revealRatio: '',
          caseSensitive: false
        },
        itemSolution: 'Plural of mitochondrion.'
      })
    );
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.item.type).toBe('spelling');
      expect(built.item.spelling?.answer).toBe('mitochondria');
      expect(built.item.spelling?.mask).toBe('m_t_ch_ndr_a');
      expect(built.item.spelling?.accepted_answers).toEqual(['mitochondrion']);
      expect(built.item.solution).toBe('Plural of mitochondrion.');
    }

    const badMask = buildSpellingSpecPayload(
      {
        ...defaultSpellingSpec(),
        answer: 'cell',
        mask: 'x_ll'
      },
      'Spelling'
    );
    expect(badMask.ok).toBe(false);

    const badRatio = buildSpellingSpecPayload(
      {
        ...defaultSpellingSpec(),
        answer: 'cell',
        revealRatio: '1.5'
      },
      'Spelling'
    );
    expect(badRatio.ok).toBe(false);
  });
});
