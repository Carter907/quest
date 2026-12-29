import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { QstProvider, type QstAppState, type QstBackend } from '../../backend';
import type { quiz } from '../../models';
import { gradePracticeAnswer } from '../../stores/practiceGrading';
import PracticeBlankCard from './PracticeBlankCard';
import PracticeChoiceCard from './PracticeChoiceCard';
import PracticeMatchingCard from './PracticeMatchingCard';
import PracticeMathCard from './PracticeMathCard';
import PracticeNumericalCard from './PracticeNumericalCard';
import PracticeOrderingCard from './PracticeOrderingCard';
import PracticeSpellingCard from './PracticeSpellingCard';

/** Renders a card to HTML, with only the parts of the app that Markdown needs. */
function render(card: ReactElement): string {
  const backend = {} as QstBackend;
  const store = { layout: { theme: 'light' } } as QstAppState;
  return renderToStaticMarkup(
    <QstProvider backend={backend} store={store}>
      {card}
    </QstProvider>
  );
}

const SOLUTION = 'Because of the worked solution.';

function question(type: string, fields: Partial<quiz.QuizItemDTO>): quiz.QuizItemDTO {
  return { id: 'q', guide_id: '', segment: '', scope: '', type, prompt: '', solution: SOLUTION, ...fields };
}

const choices = [
  { id: 'a', text: 'Alpha', correct: true, feedback: 'Why alpha' },
  { id: 'b', text: 'Beta', correct: true, feedback: 'Why beta' },
  { id: 'c', text: 'Gamma', correct: false, feedback: 'Why not gamma' },
  { id: 'd', text: 'Delta', correct: false, feedback: 'Why not delta' }
];
const matching = question('matching', {
  pairs: [
    { prompt: 'DFS', target: 'Stack' },
    { prompt: 'BFS', target: 'Queue' }
  ]
});

describe('practice cards', () => {
  const ordering = question('ordering', { items: ['one', 'two'] });
  const blank = question('fill_in_the_blank', { blanks: { b1: { type: 'text', answers: ['x'] } } });
  const cards: [string, (checked: boolean) => ReactElement][] = [
    ...['multiple_choice', 'true_false', 'multiple_answers'].map(
      (type): [string, (checked: boolean) => ReactElement] => [
        type,
        (checked) => (
          <PracticeChoiceCard card={question(type, { choices })} qType={type} answer={{}} checked={checked} />
        )
      ]
    ),
    ['matching', (checked) => <PracticeMatchingCard card={matching} answer={{}} checked={checked} />],
    [
      'ordering',
      (checked) => (
        <PracticeOrderingCard card={ordering} answer={{ items: ['one', 'two'] }} checked={checked} result={null} />
      )
    ],
    ['fill_in_the_blank', (checked) => <PracticeBlankCard card={blank} answer={{}} checked={checked} />]
  ];

  it.each(cards)('shows the solution of a %s question only after checking', (_type, card) => {
    expect(render(card(false))).not.toContain(SOLUTION);
    expect(render(card(true))).toContain(SOLUTION);
  });

  it('explains only the choices a learner got wrong', () => {
    const card = question('multiple_answers', { choices });
    const show = (selectedIds: string[], checked: boolean) =>
      render(
        <PracticeChoiceCard card={card} qType="multiple_answers" answer={{ selectedIds }} checked={checked} />
      );

    const mistakes = show(['a', 'c'], true);
    expect(mistakes).toContain('Why beta');
    expect(mistakes).toContain('Why not gamma');
    expect(mistakes).not.toContain('Why alpha');
    expect(mistakes).not.toContain('Why not delta');

    expect(show(['a', 'c'], false)).not.toContain('Why');
    expect(show(['a', 'b'], true)).not.toContain('Why');
  });

  it('shows the right match beside each wrong one', async () => {
    const answer = { pairs: { DFS: 'Stack', BFS: 'Stack' }, targets: ['Stack', 'Queue'] };
    expect((await gradePracticeAnswer(matching, answer)).isCorrect).toBe(false);
    expect(render(<PracticeMatchingCard card={matching} answer={answer} checked={false} />)).not.toContain('Queue');
    const html = render(<PracticeMatchingCard card={matching} answer={answer} checked />);
    expect(html.match(/Expected:/g)).toHaveLength(1);
    expect(html).toContain('Queue');
  });

  it('shows every answer to a learner who gives up, without marking anything wrong', () => {
    const gaveUp = { isCorrect: false, gaveUp: true };
    const numeric = question('numerical', { numeric: { value: 42 } });
    const math = question('math_expression', { math: { answer: 'x^2' } });
    const spelling = question('spelling', { spelling: { answer: 'mitosis' } });
    const cards: [string, ReactElement][] = [
      ['42', <PracticeNumericalCard card={numeric} answer={{}} checked result={gaveUp} />],
      ['Expected:', <PracticeMathCard card={math} answer={{ rawMode: true }} checked result={gaveUp} />],
      ['mitosis', <PracticeSpellingCard card={spelling} answer={{}} checked result={gaveUp} />],
      ['<strong>x</strong>', <PracticeBlankCard card={blank} answer={{}} checked result={gaveUp} />],
      [
        'Correct Sequence:',
        <PracticeOrderingCard card={ordering} answer={{ items: ['two', 'one'] }} checked result={gaveUp} />
      ]
    ];
    for (const [expected, card] of cards) {
      const html = render(card);
      expect(html).toContain(expected);
      expect(html).not.toContain('✗');
      expect(html).not.toContain('status-error');
    }
  });
});
