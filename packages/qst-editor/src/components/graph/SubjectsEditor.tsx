import { MAX_SUBJECTS, moveArrayItem, suggestedSubjects } from '../../stores/graphHelpers';

const ICON_BUTTON = 'bg-transparent border-none text-dim px-1 text-[11px] disabled:opacity-25';

/** Edits the broad fields a graph belongs to. Any name is allowed, and common ones are suggested. */
export default function SubjectsEditor({
  subjects,
  onChange
}: {
  subjects: string[];
  onChange: (subjects: string[]) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5" role="group" aria-labelledby="settings-subjects">
      <div className="flex justify-between items-center">
        <span id="settings-subjects" className="field-label">
          Subjects
        </span>
        <button
          type="button"
          className="bg-transparent border-none text-[11px] text-accent hover:underline cursor-pointer disabled:opacity-50 disabled:no-underline disabled:cursor-default"
          disabled={subjects.length >= MAX_SUBJECTS}
          onClick={() => onChange([...subjects, ''])}
        >
          + Add Subject
        </button>
      </div>
      {subjects.map((subject, index) => (
        <div key={index} className="flex items-center gap-0.5">
          <input
            type="text"
            list="settings-subject-names"
            value={subject}
            onChange={(e) => onChange(subjects.map((s, i) => (i === index ? e.target.value : s)))}
            placeholder={index === 0 ? 'Main subject, such as Mathematics' : 'Another subject'}
            aria-label={`Subject ${index + 1}`}
            aria-describedby="settings-subjects-hint"
            className="input-field text-xs flex-1 min-w-0"
          />
          <button
            type="button"
            className={`${ICON_BUTTON} hover:text-main`}
            disabled={index === 0}
            onClick={() => onChange(moveArrayItem(subjects, index, index - 1))}
            aria-label={`Move subject ${index + 1} up`}
          >
            ↑
          </button>
          <button
            type="button"
            className={`${ICON_BUTTON} hover:text-main`}
            disabled={index === subjects.length - 1}
            onClick={() => onChange(moveArrayItem(subjects, index, index + 1))}
            aria-label={`Move subject ${index + 1} down`}
          >
            ↓
          </button>
          <button
            type="button"
            className={`${ICON_BUTTON} hover:text-danger`}
            onClick={() => onChange(subjects.filter((_, i) => i !== index))}
            aria-label={`Remove subject ${index + 1}`}
          >
            ×
          </button>
        </div>
      ))}
      <datalist id="settings-subject-names">
        {suggestedSubjects(subjects).map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <span id="settings-subjects-hint" className="text-[11px] text-dim">
        Up to {MAX_SUBJECTS} broad fields, main one first. Use guide tags for narrower topics. Subjects
        are shown to anyone you share the graph with, and older versions of Quest and qst can't open
        graphs that have them.
      </span>
    </div>
  );
}
