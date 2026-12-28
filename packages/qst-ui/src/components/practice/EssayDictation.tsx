import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { DictationStore, type DictationClient } from '../../stores/dictationStore';

interface EssayDictationProps {
  client: DictationClient;
  cardId: string;
  disabled: boolean;
  onTranscript: (text: string) => void;
}

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/** The dictation button above an essay answer. An app shows it with `renderEssayDictationSlot`. */
export default function EssayDictation(props: EssayDictationProps) {
  // Start again for each question, so that words can't land in another answer.
  return <Dictation key={props.cardId} {...props} />;
}

const Dictation = observer(function Dictation({
  client,
  disabled,
  onTranscript
}: EssayDictationProps) {
  const [dictation] = useState(() => new DictationStore(client));
  useEffect(() => dictation.open(), [dictation]);

  const stop = async () => {
    const text = await dictation.stop();
    if (text) onTranscript(text);
  };

  const { phase, status } = dictation;
  const ready = status?.ready ?? false;
  const meterPct = Math.min(100, Math.round(dictation.level * 180));

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {phase === 'recording' ? (
            <button
              type="button"
              className="btn btn-sm bg-danger/15 border border-danger text-danger hover:bg-danger/25 flex items-center gap-1.5"
              onClick={() => void stop()}
              title="Stop recording and transcribe"
            >
              <span className="w-2 h-2 rounded-full bg-danger animate-pulse" />
              <span>Stop {formatElapsed(dictation.seconds)}</span>
            </button>
          ) : phase === 'starting' ? (
            <span role="status" className="text-[11px] text-muted px-2 py-1">
              Waiting for the microphone…
            </span>
          ) : phase === 'transcribing' ? (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 text-[11px] text-accent font-medium px-2 py-1 rounded bg-card border border-border"
            >
              <span className="w-2 h-2 rounded-full bg-accent animate-ping" />
              Transcribing…
            </span>
          ) : (
            <button
              type="button"
              className={`btn btn-secondary btn-sm flex items-center gap-1.5 ${
                status && !ready ? 'opacity-70' : ''
              }`}
              onClick={() => void dictation.start()}
              disabled={disabled}
              title={
                ready
                  ? 'Dictate your answer using local Whisper STT'
                  : 'Local voice dictation setup required'
              }
            >
              <svg
                className="w-3.5 h-3.5 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" x2="12" y1="19" y2="22" />
              </svg>
              <span>Dictate</span>
            </button>
          )}

          {phase === 'recording' && (
            <>
              <div
                className="w-20 h-1.5 bg-primary border border-border rounded-full overflow-hidden"
                title="Microphone input level"
              >
                <div
                  className="h-full bg-accent transition-[width] duration-75"
                  style={{ width: `${meterPct}%` }}
                />
              </div>
              <button
                type="button"
                className="text-[11px] text-dim hover:text-main bg-transparent border-none px-1 cursor-pointer"
                onClick={() => dictation.cancel()}
              >
                Cancel
              </button>
            </>
          )}
        </div>

        {status && (
          <span className="text-[10px] text-dim font-mono truncate">
            {ready ? 'whisper' : 'stt not configured'}
          </span>
        )}
      </div>

      {dictation.setupOpen && status && !status.ready && (
        <div className="bg-card border border-border rounded p-2.5 text-[11px] text-muted flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-main">Local Voice Dictation Setup</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm py-0.5 px-1.5 text-[10px]"
              onClick={() => void dictation.refresh()}
            >
              Re-check
            </button>
          </div>
          {status.missing.length > 0 && (
            <p className="m-0 text-status-warn">
              Missing: {status.missing.join(', ')}
            </p>
          )}
          {status.setup_dir && (
            <pre className="m-0 p-1.5 rounded bg-primary border border-border text-[10px] font-mono text-dim whitespace-pre-wrap select-all">
              Setup dir: {status.setup_dir}
            </pre>
          )}
        </div>
      )}

      {dictation.error && (
        <div
          role="alert"
          className="text-[11px] text-danger bg-danger/10 border border-danger/30 rounded px-2 py-1"
        >
          Dictation error: {dictation.error}
        </div>
      )}
    </>
  );
});
