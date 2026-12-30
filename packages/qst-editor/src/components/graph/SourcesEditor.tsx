import { moveArrayItem, type SourceDraft } from '../../stores/graphHelpers';

const DETAILS = [
  { field: 'by', label: 'made by', placeholder: 'Who made it (optional)' },
  { field: 'url', label: 'web address', placeholder: 'https://... (optional)' },
  { field: 'note', label: 'note', placeholder: 'How the graph uses it (optional)' }
] as const;

const MOVE_BUTTON =
  'bg-transparent border-none text-dim hover:text-main px-1 text-[11px] disabled:opacity-25';

/** Edits the works a graph is based on. */
export default function SourcesEditor({
  sources,
  onChange
}: {
  sources: SourceDraft[];
  onChange: (sources: SourceDraft[]) => void;
}) {
  const edit = (index: number, field: keyof SourceDraft, value: string) =>
    onChange(sources.map((s, i) => (i === index ? { ...s, [field]: value } : s)));

  return (
    <div className="flex flex-col gap-1.5" role="group" aria-labelledby="settings-sources">
      <div className="flex justify-between items-center">
        <span id="settings-sources" className="field-label">
          Based On
        </span>
        <button
          type="button"
          className="bg-transparent border-none text-[11px] text-accent hover:underline cursor-pointer"
          onClick={() => onChange([...sources, { title: '', by: '', url: '', note: '' }])}
        >
          + Add Source
        </button>
      </div>
      {sources.map((source, index) => (
        <div
          key={index}
          className="bg-card border border-border rounded p-2 flex flex-col gap-1.5"
        >
          <div className="flex items-center gap-0.5">
            <input
              type="text"
              value={source.title}
              onChange={(e) => edit(index, 'title', e.target.value)}
              placeholder="Title of the book, site or course"
              aria-label={`Source ${index + 1} title`}
              className="input-field text-xs flex-1 min-w-0"
            />
            <button
              type="button"
              className={MOVE_BUTTON}
              disabled={index === 0}
              onClick={() => onChange(moveArrayItem(sources, index, index - 1))}
              aria-label={`Move source ${index + 1} up`}
            >
              ↑
            </button>
            <button
              type="button"
              className={MOVE_BUTTON}
              disabled={index === sources.length - 1}
              onClick={() => onChange(moveArrayItem(sources, index, index + 1))}
              aria-label={`Move source ${index + 1} down`}
            >
              ↓
            </button>
            <button
              type="button"
              className="bg-transparent border-none text-dim hover:text-danger px-1 text-[11px]"
              onClick={() => onChange(sources.filter((_, i) => i !== index))}
              aria-label={`Remove source ${index + 1}`}
            >
              ×
            </button>
          </div>
          {DETAILS.map(({ field, label, placeholder }) => (
            <input
              key={field}
              type="text"
              value={source[field]}
              onChange={(e) => edit(index, field, e.target.value)}
              placeholder={placeholder}
              aria-label={`Source ${index + 1} ${label}`}
              className="input-field text-[11px]"
            />
          ))}
        </div>
      ))}
      <span className="text-[11px] text-dim">
        The works used to write this graph. They're shown to anyone you share it with, so don't say
        where private files are. Older versions of Quest and qst can't open graphs with sources.
      </span>
    </div>
  );
}
