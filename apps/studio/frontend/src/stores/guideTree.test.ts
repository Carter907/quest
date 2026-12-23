import { describe, expect, it } from 'vitest';
import { buildGuideTree, formatGuideTitleFromId } from './guideTree';
import type { graph } from '../../wailsjs/go/models';

function mkGuide(id: string, folder_path = '', scope = 'definition'): graph.GuideSummaryDTO {
  return {
    id,
    scope,
    folder_path,
    line_count: 10,
    prerequisites: [],
    sub_guides: []
  } as unknown as graph.GuideSummaryDTO;
}

describe('guideTree', () => {
  it('groups guides into naturally sorted nested folders and tracks root guides', () => {
    const guides = [
      mkGuide('overview', ''),
      mkGuide('pointers', '02_Memory/Advanced'),
      mkGuide('stack', '02_Memory'),
      mkGuide('variables', '01_Basics'),
      mkGuide('types', '01_Basics')
    ];

    const tree = buildGuideTree(guides);
    expect(tree.hasFolders).toBe(true);
    expect(tree.totalGuides).toBe(5);
    expect(tree.guides.map((g) => g.id)).toEqual(['overview']);
    expect(tree.folders.map((f) => f.name)).toEqual(['01_Basics', '02_Memory']);
    expect(tree.folders[0].guides.map((g) => g.id)).toEqual(['types', 'variables']);
    expect(tree.folders[1].guideCount).toBe(2);
    expect(tree.folders[1].folders[0].path).toBe('02_Memory/Advanced');
    expect(tree.folders[1].folders[0].guides.map((g) => g.id)).toEqual(['pointers']);
    expect(tree.allFolderPaths).toEqual(['01_Basics', '02_Memory', '02_Memory/Advanced']);
  });

  it('reports hasFolders=false for completely flat workspaces', () => {
    const tree = buildGuideTree([mkGuide('a'), mkGuide('b')]);
    expect(tree.hasFolders).toBe(false);
    expect(tree.folders).toEqual([]);
    expect(tree.guides.map((g) => g.id)).toEqual(['a', 'b']);
  });

  it('includes empty extraFolders as visible tree nodes with guideCount 0', () => {
    const tree = buildGuideTree(
      [mkGuide('overview', '')],
      ['01_Empty', '02_Parent/Nested_Empty']
    );
    expect(tree.hasFolders).toBe(true);
    expect(tree.totalGuides).toBe(1);
    expect(tree.folders.map((f) => `${f.name}:${f.guideCount}`)).toEqual([
      '01_Empty:0',
      '02_Parent:0'
    ]);
    expect(tree.allFolderPaths).toEqual([
      '01_Empty',
      '02_Parent',
      '02_Parent/Nested_Empty'
    ]);
  });

  it('formats readable starter headings from guide IDs', () => {
    expect(formatGuideTitleFromId('memory_allocation')).toBe('Memory Allocation');
    expect(formatGuideTitleFromId('c-style-arrays')).toBe('C Style Arrays');
    expect(formatGuideTitleFromId('')).toBe('Untitled Guide');
  });
});
