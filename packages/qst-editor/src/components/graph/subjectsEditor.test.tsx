import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import SubjectsEditor from './SubjectsEditor';

const render = (subjects: string[]) =>
  renderToStaticMarkup(<SubjectsEditor subjects={subjects} onChange={() => {}} />);
const addButton = (html: string) => html.match(/<button[^>]*>\+ Add Subject/)?.[0];

describe('SubjectsEditor', () => {
  it('stops adding at three subjects', () => {
    expect(addButton(render(['Law', 'History']))).not.toContain('disabled=""');
    expect(addButton(render(['Law', 'History', 'Arts']))).toContain('disabled=""');
  });

  it('shows every saved subject, even past the limit', () => {
    const html = render(['Law', 'History', 'Arts', 'My own field']);
    expect(html).toContain('value="My own field"');
    expect(html).toContain('aria-label="Subject 4"');
  });
});
