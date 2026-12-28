import { observer } from 'mobx-react-lite';
import BaseStatusBar from '@qst/ui/components/layout/StatusBar';
import { useStudio } from '../useStudio';

const StatusBar = observer(function StatusBar() {
  const studio = useStudio();
  const val = studio.validationResult;
  const errCount = val?.error_count || 0;
  const warnCount = val?.warning_count || 0;

  const healthSlot =
    studio.graph && val ? (
      <>
        <span className="hidden sm:inline text-border">•</span>
        <button
          type="button"
          className={`bg-transparent border-0 border-b border-transparent px-1.5 py-0.5 rounded-none text-[11px] font-mono inline-flex items-center gap-1 transition-colors cursor-pointer hover:bg-tint hover:border-border-focus ${
            errCount > 0
              ? 'text-status-error font-semibold'
              : warnCount > 0
                ? 'text-status-warn font-medium'
                : 'text-dim hover:text-main'
          }`}
          onClick={() => studio.openHealthDrawer(errCount > 0 || warnCount > 0 ? 'issues' : 'stats')}
          title="Open Graph Validation & Statistics"
        >
          {errCount > 0 ? (
            <>
              <span>✕</span>
              <span>
                {errCount} error{errCount === 1 ? '' : 's'}
                {warnCount > 0 ? ` · ${warnCount} warn` : ''}
              </span>
            </>
          ) : warnCount > 0 ? (
            <>
              <span>▲</span>
              <span>
                {warnCount} warning{warnCount === 1 ? '' : 's'}
              </span>
            </>
          ) : (
            <>
              <span>✓</span>
              <span>Valid</span>
            </>
          )}
        </button>
      </>
    ) : null;

  return <BaseStatusBar rightExtraSlot={healthSlot} />;
});

export default StatusBar;
