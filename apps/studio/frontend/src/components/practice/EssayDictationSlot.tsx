import { useEffect, useRef, useState } from 'react';
import type { stt } from '../../../wailsjs/go/models';
import {
  CancelSTTRecording,
  GetSTTStatus,
  StartSTTRecording,
  StopAndTranscribeSTT
} from '../../../wailsjs/go/main/App.js';
import { EventsOn } from '../../../wailsjs/runtime/runtime.js';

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

export default function EssayDictationSlot({
  cardId,
  disabled,
  onTranscript
}: {
  cardId: string;
  disabled: boolean;
  onTranscript: (text: string) => void;
}) {
  const [sttStatus, setSttStatus] = useState<stt.Status | null>(null);
  const [phase, setPhase] = useState<DictationPhase>('idle');
  const [micLevel, setMicLevel] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [sttError, setSttError] = useState<string | null>(null);
  const [showSetupHint, setShowSetupHint] = useState(false);

  const timerRef = useRef<number | null>(null);
  const phaseRef = useRef<DictationPhase>('idle');
  const activeCardIdRef = useRef<string>(cardId);
  const mountedRef = useRef<boolean>(true);

  phaseRef.current = phase;
  activeCardIdRef.current = cardId;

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
        if (next.ready) setShowSetupHint(false);
      }
    } catch (err) {
      if (mountedRef.current) setSttError(String(err));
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

  useEffect(() => {
    setSttError(null);
    return () => {
      if (phaseRef.current === 'recording') {
        cancelActiveRecording();
      }
    };
  }, [cardId]);

  if (!hasWailsSTT()) return null;

  const handleToggleDictation = async () => {
    setSttError(null);

    if (phase === 'idle') {
      let currentStatus = sttStatus;
      if (!currentStatus) {
        try {
          currentStatus = await GetSTTStatus();
          if (mountedRef.current) setSttStatus(currentStatus);
        } catch (err) {
          setSttError(String(err));
          return;
        }
      }
      if (!currentStatus.ready) {
        setShowSetupHint((prev) => !prev);
        return;
      }

      try {
        await StartSTTRecording();
        if (!mountedRef.current) return;
        setShowSetupHint(false);
        setElapsedSec(0);
        setMicLevel(0);
        phaseRef.current = 'recording';
        setPhase('recording');
        stopTimer();
        timerRef.current = window.setInterval(() => {
          setElapsedSec((s) => s + 1);
        }, 1000);
      } catch (err) {
        if (mountedRef.current) {
          phaseRef.current = 'idle';
          setPhase('idle');
          setSttError(String(err));
        }
      }
      return;
    }

    if (phase === 'recording') {
      const targetCardId = cardId;
      stopTimer();
      setMicLevel(0);
      phaseRef.current = 'transcribing';
      setPhase('transcribing');

      try {
        const res = await StopAndTranscribeSTT();
        if (!mountedRef.current) return;
        if (activeCardIdRef.current === targetCardId && res?.text) {
          onTranscript(res.text);
        }
      } catch (err) {
        if (mountedRef.current) setSttError(String(err));
      } finally {
        if (mountedRef.current) {
          phaseRef.current = 'idle';
          setPhase('idle');
          setElapsedSec(0);
        }
      }
    }
  };

  const sttReady = sttStatus?.ready ?? false;
  const meterPct = Math.min(100, Math.round(micLevel * 180));

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {phase === 'recording' ? (
            <button
              type="button"
              className="btn btn-sm bg-danger/15 border border-danger text-danger hover:bg-danger/25 flex items-center gap-1.5"
              onClick={() => void handleToggleDictation()}
              disabled={disabled}
              title="Stop recording and transcribe"
            >
              <span className="w-2 h-2 rounded-full bg-danger animate-pulse" />
              <span>Stop {formatElapsed(elapsedSec)}</span>
            </button>
          ) : phase === 'transcribing' ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-accent font-medium px-2 py-1 rounded bg-card border border-border">
              <span className="w-2 h-2 rounded-full bg-accent animate-ping" />
              Transcribing…
            </span>
          ) : (
            <button
              type="button"
              className={`btn btn-secondary btn-sm flex items-center gap-1.5 ${
                !sttReady && sttStatus ? 'opacity-70' : ''
              }`}
              onClick={() => void handleToggleDictation()}
              disabled={disabled}
              title={
                sttReady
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
                onClick={cancelActiveRecording}
              >
                Cancel
              </button>
            </>
          )}
        </div>

        {sttStatus && (
          <span className="text-[10px] text-dim font-mono truncate">
            {sttReady ? 'whisper' : 'stt not configured'}
          </span>
        )}
      </div>

      {showSetupHint && sttStatus && !sttStatus.ready && (
        <div className="bg-card border border-border rounded p-2.5 text-[11px] text-muted flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-main">Local Voice Dictation Setup</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm py-0.5 px-1.5 text-[10px]"
              onClick={() => void refreshStatus()}
            >
              Re-check
            </button>
          </div>
          {sttStatus.missing && sttStatus.missing.length > 0 && (
            <p className="m-0 text-status-warn">
              Missing: {sttStatus.missing.join(', ')}
            </p>
          )}
          {sttStatus.setup_dir && (
            <pre className="m-0 p-1.5 rounded bg-primary border border-border text-[10px] font-mono text-dim whitespace-pre-wrap select-all">
              Setup dir: {sttStatus.setup_dir}
            </pre>
          )}
        </div>
      )}

      {sttError && (
        <div className="text-[11px] text-danger bg-danger/10 border border-danger/30 rounded px-2 py-1">
          Dictation error: {sttError}
        </div>
      )}
    </>
  );
}
