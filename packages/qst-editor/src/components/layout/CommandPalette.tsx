import { observer } from 'mobx-react-lite';
import BaseCommandPalette, { type PaletteItem } from '@qst/ui/components/layout/CommandPalette';
import { useStudio } from '../useStudio';

const CommandPalette = observer(function CommandPalette() {
  const studio = useStudio();
  const extraActions: PaletteItem[] = [
    {
      id: 'act-open-dir',
      label: 'Workspace: Open Knowledge Graph Directory...',
      category: 'action',
      detail: 'Ctrl+O',
      action: () => void studio.handleNativeFolderPick()
    },
    {
      id: 'act-new-graph',
      label: 'Workspace: New Knowledge Graph...',
      category: 'action',
      action: () => studio.openNewGraphModal()
    },
    {
      id: 'act-reload-ws',
      label: 'Workspace: Reload from Disk',
      category: 'action',
      detail: 'Ctrl+R',
      action: () =>
        void studio.refreshWorkspace(
          { graph: true, items: true, quizzes: true, curriculums: true },
          false
        )
    }
  ];

  if (studio.graph) {
    extraActions.push(
      {
        id: 'act-new-guide',
        label: 'Guide: Create New Guide...',
        category: 'action',
        action: () => studio.openNewGuideModal()
      },
      {
        id: 'act-new-curriculum',
        label: 'Curriculum: Create New Curriculum...',
        category: 'action',
        action: () => studio.curriculum.openNewCurriculumModal()
      },
      {
        id: 'act-graph-health',
        label: 'Graph: Open Health & Validation Drawer',
        category: 'action',
        action: () => studio.openHealthDrawer('issues')
      },
      {
        id: 'act-graph-settings',
        label: 'Graph: Manifest Settings & Tours...',
        category: 'action',
        action: () => studio.openSettingsModal('manifest')
      },
      {
        id: 'act-tab-author',
        label: 'Right Panel: Show Question Authoring',
        category: 'action',
        action: () => {
          studio.setWorkspaceMode('graph');
          studio.layout.activeRightTab = 'questions';
          studio.layout.rightPaneOpen = true;
          if (studio.layout.isCompactViewport) studio.layout.leftPaneOpen = false;
        }
      }
    );

    if (studio.selectedGuide) {
      extraActions.push({
        id: 'act-edit-guide',
        label: studio.editor.isGuideEditing
          ? `Guide: Exit Edit Mode (${studio.selectedGuide.id})`
          : `Guide: Edit "${studio.selectedGuide.id}"`,
        category: 'action',
        detail: 'Ctrl+E',
        action: () => {
          studio.setWorkspaceMode('graph');
          studio.layout.setGraphCenterView('reader');
          if (studio.editor.isGuideEditing) {
            studio.editor.exitGuideEditMode(false);
          } else {
            studio.editor.startEditingGuide();
          }
        }
      });
    }
  }

  return <BaseCommandPalette extraActions={extraActions} />;
});

export default CommandPalette;
