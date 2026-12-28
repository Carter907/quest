import { observer } from 'mobx-react-lite';
import BaseCurriculumInspector from '@qst/ui/components/curriculums/CurriculumInspector';
import { useStudio } from '../useStudio';
import CurriculumInspectorEditor from './CurriculumInspectorEditor';

const CurriculumInspector = observer(function CurriculumInspector() {
  const studio = useStudio();
  const isEditing = studio.curriculum.isEditing && Boolean(studio.curriculum.draft);

  return (
    <BaseCurriculumInspector
      editorSlot={isEditing ? <CurriculumInspectorEditor /> : undefined}
      hasResourcesOverride={isEditing ? true : undefined}
      hasSignoffOverride={isEditing ? true : undefined}
    />
  );
});

export default CurriculumInspector;
