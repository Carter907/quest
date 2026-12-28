import type { NoteKind } from './routes';

export interface NoteKindText {
  /** What one is called in a sentence. */
  noun: string;
  /** The tab's name. */
  plural: string;
  newLabel: string;
  about: string;
  none: string;
  descriptionHint: string;
  /** How the user could get a deleted one back, if at all. */
  recovery: string;
  /** The headings that Claude uses too. Matches the save tools in apps/local/internal/mcpserver/server.go. */
  starter: string;
}

function headings(...names: string[]): string {
  return names.map((name) => `## ${name}\n\n`).join('\n');
}

export const NOTE_KINDS: Record<NoteKind, NoteKindText> = {
  styles: {
    noun: 'teaching style',
    plural: 'Teaching styles',
    newLabel: 'New Style…',
    about:
      'How Claude should teach. Any graph in this library can use these. They’re saved with the library, in .quest/styles.',
    none: 'No teaching styles yet.',
    descriptionHint: 'One line that tells this style apart in a list',
    recovery: 'You can only get it back if it’s committed to Git.',
    starter: headings('Tone', 'Guide structure', 'Question mix')
  },
  learners: {
    noun: 'learner',
    plural: 'Learners',
    newLabel: 'New Learner…',
    about:
      'Who is studying, so that Claude can plan for them. Every library shares these. They’re saved in your private settings folder, never in a graph.',
    none: 'No learners yet.',
    descriptionHint: 'One line that tells this learner apart in a list',
    recovery: 'Learners aren’t in Git, so you can’t get it back.',
    starter: headings('Background', 'Goals', 'Time', 'Preferences')
  }
};
