import { observer } from 'mobx-react-lite';
import { useViewer } from './useViewer';

const DESTINATIONS = {
  map: {
    label: 'Switch to map',
    icon: (
      <>
        <path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5Z" />
        <path d="M9 4v13.5M15 6.5V20" />
      </>
    )
  },
  reader: {
    label: 'Switch to reader',
    icon: (
      <>
        <path d="M12 7v13" />
        <path d="M12 7c-1.5-2-4.5-3-9-3v13c4.5 0 7.5 1 9 3 1.5-2 4.5-3 9-3V4c-4.5 0-7.5 1-9 3Z" />
      </>
    )
  }
} as const;

/** Switches between the guide and the map. Shows the one it leads to. */
const GraphViewToggle = observer(function GraphViewToggle() {
  const studio = useViewer();
  if (!studio.graph || studio.workspaceMode !== 'graph') return null;

  const onMap = !studio.welcomeOpen && studio.layout.graphCenterView === 'map';
  const destination = onMap ? 'reader' : 'map';
  const { label, icon } = DESTINATIONS[destination];

  return (
    <button
      type="button"
      className="editorial-toggle w-8 shrink-0"
      aria-label={label}
      title={label}
      onClick={() => studio.openGraphView(destination)}
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {icon}
      </svg>
    </button>
  );
});

export default GraphViewToggle;
