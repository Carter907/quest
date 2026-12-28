import { observer } from 'mobx-react-lite';
import BaseCurriculumWorkspace from '@qst/ui/components/curriculums/CurriculumWorkspace';
import CurriculumSidebar from './CurriculumSidebar';
import CurriculumView from './CurriculumView';
import CurriculumInspector from './CurriculumInspector';

const CurriculumWorkspace = observer(function CurriculumWorkspace() {
  return (
    <BaseCurriculumWorkspace
      sidebarSlot={<CurriculumSidebar />}
      viewSlot={<CurriculumView />}
      inspectorSlot={<CurriculumInspector />}
    />
  );
});

export default CurriculumWorkspace;
