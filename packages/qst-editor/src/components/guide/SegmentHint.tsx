import { describeSegment } from '@qst/ui/stores/segments';

/** Placeholder listing the segment forms an input accepts. */
export const SEGMENT_PLACEHOLDER = '4-8, ## Title, @id';

/** Shows which lines a typed segment resolves to, or why it does not. */
export default function SegmentHint({
  fileBody,
  segment,
  allowWholeGuide = false
}: {
  fileBody: string;
  segment: string;
  allowWholeGuide?: boolean;
}) {
  const { text, error } = describeSegment(fileBody, segment, { allowWholeGuide });
  return (
    <span
      role={error ? 'alert' : undefined}
      className={`text-[10px] leading-[1.4] break-words ${error ? 'text-status-error' : 'text-dim'}`}
    >
      {text}
    </span>
  );
}
