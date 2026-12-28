import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';
import MarkdownView from '@qst/ui/components/shared/MarkdownView';
import { segmentLabel } from '@qst/ui/stores/segments';

const SavedItemsList = observer(function SavedItemsList() {
  const studio = useStudio();
  return (
    <div className="mt-1.5 border-t border-border pt-2 flex flex-col gap-1.5">
      <div className="flex justify-between items-center">
        <span className="field-label">Saved Questions ({studio.quizItems.length})</span>
        <span className="text-[9px] text-dim">Click to edit</span>
      </div>

      {studio.quizItems.length === 0 ? (
        <div className="text-[11px] text-dim text-center p-2.5">
          No saved questions for <strong>{studio.selectedGuideId}</strong>.
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          {studio.quizItems.map((qItem) => (
            <div
              key={qItem.id}
              className={`flex items-center bg-card border rounded-[3px] overflow-hidden transition-colors duration-100 ${
                studio.builder.editingItemId === qItem.id
                  ? 'border-accent'
                  : 'border-border hover:border-border-focus'
              }`}
            >
              <button
                type="button"
                className="flex-1 bg-transparent border-none px-2 py-1.5 text-left cursor-pointer min-w-0 text-inherit"
                onClick={() => studio.builder.loadBankItemIntoBuilder(qItem)}
              >
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="text-[11px] font-semibold text-main truncate">
                    {qItem.title || qItem.id}
                  </span>
                  <span className="text-[8px] font-bold uppercase bg-surface border border-border px-1 rounded-[2px] text-dim shrink-0">
                    {(qItem.type || 'multiple_choice').replace(/_/g, ' ')}
                  </span>
                  <span
                    className="text-[9px] text-dim ml-auto shrink-0 truncate max-w-[45%]"
                    title={qItem.segment}
                  >
                    {segmentLabel(qItem.segment, 'Lines ')}
                  </span>
                </div>
                <MarkdownView
                  source={qItem.prompt}
                  inlineOnly
                  className="text-[10px] text-muted overflow-hidden text-ellipsis whitespace-nowrap qst-inline-md [&_img]:inline [&_img]:max-h-4"
                />
              </button>
              <div className="px-1">
                <button
                  type="button"
                  className="bg-transparent border-none text-dim cursor-pointer text-[9px] px-[5px] py-[3px] hover:text-status-error"
                  onClick={() => void studio.builder.deleteBankItem(qItem.id)}
                  title="Delete item"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

export default SavedItemsList;
