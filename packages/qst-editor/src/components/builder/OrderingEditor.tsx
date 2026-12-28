import { useState, type DragEvent as ReactDragEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';

const OrderingEditor = observer(function OrderingEditor() {
  const studio = useStudio();
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  function handleDragStart(idx: number, e: ReactDragEvent) {
    setDraggedIdx(idx);
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(idx));
    }
  }

  function handleDragOver(idx: number, e: ReactDragEvent) {
    if (draggedIdx === null) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move';
    }
    if (dragOverIdx !== idx) {
      setDragOverIdx(idx);
    }
  }

  function handleDrop(targetIdx: number, e: ReactDragEvent) {
    e.preventDefault();
    if (draggedIdx !== null && draggedIdx !== targetIdx) {
      studio.builder.reorderOrderItems(draggedIdx, targetIdx);
    }
    setDraggedIdx(null);
    setDragOverIdx(null);
  }

  function handleDragEnd() {
    setDraggedIdx(null);
    setDragOverIdx(null);
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-2 gap-2 mb-1">
        <div className="flex flex-col gap-1">
          <label htmlFor="top-label-input" className="field-label">
            Top Label
          </label>
          <input
            id="top-label-input"
            type="text"
            value={studio.builder.itemTopLabel}
            onChange={(e) => {
              studio.builder.itemTopLabel = e.target.value;
            }}
            className="w-full bg-card border border-border rounded-[3px] px-[7px] py-[5px] text-[11px] text-main focus:outline-none focus:border-border-focus"
            placeholder="Earliest / Start..."
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="bottom-label-input" className="field-label">
            Bottom Label
          </label>
          <input
            id="bottom-label-input"
            type="text"
            value={studio.builder.itemBottomLabel}
            onChange={(e) => {
              studio.builder.itemBottomLabel = e.target.value;
            }}
            className="w-full bg-card border border-border rounded-[3px] px-[7px] py-[5px] text-[11px] text-main focus:outline-none focus:border-border-focus"
            placeholder="Latest / End..."
          />
        </div>
      </div>

      <div className="flex justify-between items-center">
        <span className="field-label">Items in Correct Sequence</span>
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          onClick={() => studio.builder.addOrderItem()}
        >
          + Item
        </button>
      </div>

      <div className="flex flex-col gap-1.5" role="list">
        {studio.builder.itemOrderItems.map((item, oIdx) => {
          const isDragged = draggedIdx === oIdx;
          const isOver = dragOverIdx === oIdx && draggedIdx !== oIdx;
          return (
            <div
              key={oIdx}
              className={`bg-card border rounded-[3px] px-2 py-1.5 flex flex-row items-center gap-1.5 transition-colors duration-100 ${
                isDragged
                  ? 'opacity-35 border-dashed border-accent'
                  : isOver
                    ? 'border-accent bg-selection shadow-[0_0_0_1px_var(--color-accent)]'
                    : 'border-border'
              }`}
              role="listitem"
              onDragOver={(e) => handleDragOver(oIdx, e)}
              onDrop={(e) => handleDrop(oIdx, e)}
              onDragEnd={handleDragEnd}
            >
              <span
                className="flex items-center justify-center text-dim cursor-grab active:cursor-grabbing hover:text-muted shrink-0 select-none px-0.5"
                title="Drag to reorder"
                role="button"
                tabIndex={0}
                aria-label={`Drag item ${oIdx + 1} to reorder`}
                draggable={true}
                onDragStart={(e) => handleDragStart(oIdx, e)}
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <circle cx="5" cy="3.5" r="1.5" />
                  <circle cx="11" cy="3.5" r="1.5" />
                  <circle cx="5" cy="8" r="1.5" />
                  <circle cx="11" cy="8" r="1.5" />
                  <circle cx="5" cy="12.5" r="1.5" />
                  <circle cx="11" cy="12.5" r="1.5" />
                </svg>
              </span>
              <span className="text-[11px] text-dim font-semibold w-4 shrink-0">{oIdx + 1}.</span>
              <input
                type="text"
                value={item}
                onChange={(e) => {
                  studio.builder.itemOrderItems[oIdx] = e.target.value;
                }}
                className="flex-1 min-w-0 bg-card border border-border rounded-[3px] px-[7px] py-[5px] text-[11px] text-main focus:outline-none focus:border-border-focus"
                placeholder="Step description..."
              />
              <div className="flex items-center gap-[3px] shrink-0">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={oIdx === 0}
                  onClick={() => studio.builder.moveOrderItem(oIdx, 'up')}
                  title="Move Up"
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={oIdx === studio.builder.itemOrderItems.length - 1}
                  onClick={() => studio.builder.moveOrderItem(oIdx, 'down')}
                  title="Move Down"
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="bg-transparent border-none text-dim cursor-pointer text-[10px] px-[3px] py-px enabled:hover:text-status-error disabled:opacity-40 disabled:cursor-not-allowed"
                  disabled={studio.builder.itemOrderItems.length <= 2}
                  onClick={() => studio.builder.removeOrderItem(oIdx)}
                >
                  Remove
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});

export default OrderingEditor;
