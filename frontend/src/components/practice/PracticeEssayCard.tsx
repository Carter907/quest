import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { renderMarkdownWithLatex } from '../../markdown';
import type { quiz, stt } from '../../../wailsjs/go/models';
import {
  CancelSTTRecording,
  GetSTTStatus,
  StartSTTRecording,
  StopAndTranscribeSTT
} from '../../../wailsjs/go/main/App.js';
import { EventsOn } from '../../../wailsjs/runtime/runtime.js';

interface PracticeEssayCardProps {
  card: quiz.QuizItemDTO;
  answer: Record<string, any>;
  checked: boolean;
  onSelfGrade: (understood: boolean) => void;
}

type DictationPhase = 'idle' | 'recording' | 'transcribing';

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function hasWailsSTT(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as any).go?.main?.App?.GetSTTStatus)
  );
}

const PracticeEssayCard = observer(function PracticeEssayCard({
  card,
  answer,
  checked,
  onSelfGrade
}: PracticeEssayCardProps) {
  const [sttStatus, setSttStatus] = useState<stt.Status | null>(null);
  const [phase, setPhase] = useState<DictationPhase>('idle');
  const [micLevel, setMicLevel] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [sttError, setSttError] = useState<string | null>(null);
  const [showSetupHint, setShowSetupHint] = useState(false);

  const timerRef = useRef<number | null>(null);
  const phaseRef = useRef<DictationPhase>('idle');
  const activeCardIdRef = useRef<string>(card.id);
  const mountedRef = useRef<boolean>(true);

  phaseRef.current = phase;
  activeCardIdRef.current = card.id;

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const cancelActiveRecording = () => {
    stopTimer();
    setMicLevel(0);
    setElapsedSec(0);
    if (phaseRef.current === 'recording') {
      phaseRef.current = 'idle';
      setPhase('idle');
      if (hasWailsSTT()) {
        void CancelSTTRecording();
      }
    }
  };

  const refreshStatus = async () => {
    if (!hasWailsSTT()) return;
    try {
      const next = await GetSTTStatus();
      if (mountedRef.current) {
        setSttStatus(next);
        if (next.ready) {
          setShowSetupHint(false);
        }
      }
    } catch (err) {
      if (mountedRef.current) {
        setSttError(String(err));
      }
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    void refreshStatus();

    let offMicLevel: (() => void) | null = null;
    if (typeof window !== 'undefined' && (window as any).runtime) {
      offMicLevel = EventsOn('stt:mic_level', (level: number) => {
        if (mountedRef.current && phaseRef.current === 'recording') {
          setMicLevel(Math.max(0, Math.min(1, Number(level) || 0)));
        }
      });
    }

    return () => {
      mountedRef.current = false;
      if (offMicLevel) offMicLevel();
      stopTimer();
      if (phaseRef.current === 'recording' && hasWailsSTT()) {
        void CancelSTTRecording();
      }
    };
  }, []);

  // Cancel any active recording if the user moves to another card or reveals the rubric.
  useEffect(() => {
    setSttError(null);
    return () => {
      cancelActiveRecording();
    };
  }, [card.id]);

  useEffect(() => {
    if (answer.revealed && phaseRef.current === 'recording') {
      cancelActiveRecording();
    }
  }, [answer.revealed]);

  const handleStart = async () => {
    if (!hasWailsSTT() || answer.revealed) return;
    setSttError(null);
    setMicLevel(0);
    setElapsedSec(0);
    try {
      await StartSTTRecording();
      if (!mountedRef.current) {
        void CancelSTTRecording();
        return;
      }
      phaseRef.current = 'recording';
      setPhase('recording');
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      if (mountedRef.current) {
        setSttError(String(err));
        phaseRef.current = 'idle';
        setPhase('idle');
      }
    }
  };

  const handleStopAndTranscribe = async () => {
    if (!hasWailsSTT()) return;
    const targetCardId = card.id;
    stopTimer();
    setMicLevel(0);
    phaseRef.current = 'transcribing';
    setPhase('transcribing');
    setSttError(null);
    try {
      const result = await StopAndTranscribeSTT();
      if (
        mountedRef.current &&
        activeCardIdRef.current === targetCardId &&
        !answer.revealed &&
        result?.text
      ) {
        const existing = String(answer.responseText || '').trimEnd();
        answer.responseText = existing ? `${existing}\n${result.text}` : result.text;
      }
    } catch (err) {
      if (mountedRef.current && activeCardIdRef.current === targetCardId) {
        setSttError(String(err));
      }
    } finally {
      if (mountedRef.current) {
        phaseRef.current = 'idle';
        setPhase('idle');
        setElapsedSec(0);
      }
    }
  };

  const handleCancel = async () => {
    cancelActiveRecording();
  };

  const isSTTReady = Boolean(sttStatus?.ready);
  const wailsAvailable = hasWailsSTT();

  return (
    <div className="flex flex-col gap-2">
      {wailsAvailable && !answer.revealed && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {phase === 'idle' && (
                <>
                  <button
                    type="button"
                    className={`btn btn-secondary btn-sm inline-flex items-center gap-1.5 ${
                      !isSTTReady ? 'opacity-50 cursor-not-allowed' : ''
                    }`}
                    onClick={() => void handleStart()}
                    disabled={!isSTTReady}
                    title={
                      isSTTReady
                        ? `Dictate answer using offline Whisper (${sttStatus?.model_name})`
                        : `Offline speech-to-text unavailable: missing ${(sttStatus?.missing || []).join(', ')}`
                    }
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                      <line x1="12" y1="19" x2="12" y2="22" />
                    </svg>
                    <span>Dictate</span>
                  </button>

                  {sttStatus && !sttStatus.ready && (
                    <button
                      type="button"
                      className="bg-transparent border-none text-[11px] text-dim hover:text-main cursor-pointer px-1 py-0.5 underline underline-offset-2"
                      onClick={() => setShowSetupHint((prev) => !prev)}
                    >
                      {showSetupHint ? 'Hide setup' : 'Voice setup'}
                    </button>
                  )}
                </>
              )}

              {phase === 'recording' && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm inline-flex items-center gap-1.5 bg-status-error/15 border border-status-error/45 text-status-error hover:bg-status-error/25"
                    onClick={() => void handleStopAndTranscribe()}
                  >
                    <span className="inline-block w-2 h-2 rounded-[2px] bg-status-error" />
                    <span>Stop &amp; Transcribe</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleCancel()}
                  >
                    Cancel
                  </button>
                  <span className="text-[11px] font-mono text-muted tabular-nums">
                    {formatElapsed(elapsedSec)}
                  </span>
                </>
              )}

              {phase === 'transcribing' && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm inline-flex items-center gap-1.5 opacity-80 cursor-wait"
                  disabled
                >
                  <span className="inline-block w-2 h-2 rounded-full bg-accent animate-pulse" />
                  <span>Transcribing…</span>
                </button>
              )}
            </div>

            {isSTTReady && sttStatus?.model_name && phase === 'idle' && (
              <span className="text-[10px] font-mono text-dim" title={sttStatus.model_path}>
                {sttStatus.model_name}
              </span>
            )}
          </div>

          {phase === 'recording' && (
            <div
              className="h-1 w-full bg-border rounded-full overflow-hidden"
              aria-label="Microphone level"
            >
              <div
                className="h-full bg-status-error transition-[width] duration-75"
                style={{ width: `${Math.max(4, Math.round(micLevel * 100))}%` }}
              />
            </div>
          )}

          {showSetupHint && sttStatus && !sttStatus.ready && (
            <div className="bg-card border border-border rounded px-2.5 py-2 text-[11px] text-muted flex flex-col gap-1.5">
              <div>
                <strong className="text-main">Offline voice dictation setup:</strong> missing{' '}
                {sttStatus.missing.join(' and ')}.
              </div>
              {sttStatus.setup_dir && (
                <div className="text-[10.5px] text-dim leading-relaxed">
                  Place <code className="text-main">whisper-cli</code> in{' '}
                  <code className="text-main break-all">{sttStatus.setup_dir}/bin</code> (or on{' '}
                  <code className="text-main">PATH</code>) and a GGML model (e.g.{' '}
                  <code className="text-main">ggml-base.en.bin</code>) in{' '}
                  <code className="text-main break-all">{sttStatus.setup_dir}/models</code>, or set{' '}
                  <code className="text-main">WHISPER_BIN</code> /{' '}
                  <code className="text-main">WHISPER_MODEL</code>.
                </div>
              )}
              <div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void refreshStatus()}
                >
                  Re-check
                </button>
              </div>
            </div>
          )}

          {sttError && (
            <div className="bg-status-error/10 border border-status-error/30 rounded px-2.5 py-1.5 text-[11px] text-status-error flex items-center justify-between gap-2">
              <span className="break-words">{sttError}</span>
              <button
                type="button"
                className="bg-transparent border-none text-[11px] text-status-error underline cursor-pointer shrink-0"
                onClick={() => setSttError(null)}
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      )}

      <textarea
        className="w-full bg-card border border-border rounded px-2.5 py-2 text-xs text-main resize-y leading-[1.45] focus:outline-none focus:border-border-focus"
        rows={4}
        placeholder="Write or dictate your answer before revealing the solution..."
        value={answer.responseText || ''}
        onChange={(e) => {
          answer.responseText = e.target.value;
        }}
        disabled={Boolean(answer.revealed) || phase === 'transcribing'}
      />

      {answer.revealed && (
        <div className="bg-card border border-border rounded p-2.5 flex flex-col gap-1.5">
          <span className="field-label">Reference Solution / Rubric:</span>
          <div
            className="qst-prose"
            dangerouslySetInnerHTML={{
              __html: renderMarkdownWithLatex(
                card.solution || '(No reference solution provided by author)'
              )
            }}
          />
          {!checked && (
            <div className="flex gap-1.5 mt-1.5">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onSelfGrade(true)}
              >
                Understood (Mark Correct)
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onSelfGrade(false)}
              >
                Needs Review
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export default PracticeEssayCard;
