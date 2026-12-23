import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

interface PanelResizeHandleProps {
  side: 'left' | 'right';
  width: number;
  minWidth: number;
  maxWidth: number;
  label: string;
  onResize: (nextWidth: number) => void;
  onReset: () => void;
}

interface DragState {
  pointerId: number;
  startX: number;
  startWidth: number;
  scale: number;
}

export default function PanelResizeHandle({
  side,
  width,
  minWidth,
  maxWidth,
  label,
  onResize,
  onReset
}: PanelResizeHandleProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    return () => {
      if (dragRef.current) {
        dragRef.current = null;
        document.body.style.cursor = '';
      }
    };
  }, []);

  const endDrag = (target?: HTMLDivElement | null) => {
    if (!dragRef.current) return;
    const pointerId = dragRef.current.pointerId;
    dragRef.current = null;
    setIsDragging(false);
    document.body.style.cursor = '';
    if (target && target.hasPointerCapture(pointerId)) {
      try {
        target.releasePointerCapture(pointerId);
      } catch {
        // ignore release errors
      }
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const parent = e.currentTarget.parentElement;
    let scale = 1;
    if (parent && parent.offsetWidth > 0) {
      const measured = parent.getBoundingClientRect().width / parent.offsetWidth;
      if (Number.isFinite(measured) && measured > 0) {
        scale = measured;
      }
    }
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startWidth: width,
      scale
    };
    setIsDragging(true);
    document.body.style.cursor = 'col-resize';
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore capture errors
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const delta = (e.clientX - drag.startX) / drag.scale;
    const nextWidth = side === 'left' ? drag.startWidth + delta : drag.startWidth - delta;
    onResize(nextWidth);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || e.pointerId !== dragRef.current.pointerId) return;
    endDrag(e.currentTarget);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.shiftKey ? 40 : 16;
    const delta = e.key === 'ArrowRight' ? step : -step;
    const nextWidth = side === 'left' ? width + delta : width - delta;
    onResize(nextWidth);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      aria-valuenow={Math.round(width)}
      tabIndex={0}
      title={`${label} (double-click to reset)`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
      className={`group absolute top-0 bottom-0 z-20 w-[7px] cursor-col-resize select-none touch-none focus-visible:outline-none ${
        side === 'left' ? '-right-[3px]' : '-left-[3px]'
      }`}
    >
      <div
        className={`mx-auto h-full w-[2px] transition-colors duration-100 ${
          isDragging
            ? 'bg-accent'
            : 'bg-transparent group-hover:bg-accent/70 group-focus-visible:bg-accent'
        }`}
      />
    </div>
  );
}
