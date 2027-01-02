import type { graph } from '../../models';

type Guide = graph.GuideSummaryDTO;

export interface GuideSection {
  /** Empty when there is nothing useful to call it. */
  heading: string;
  guideIds: string[];
}

export interface GuideList {
  name: string;
  /** Whether the guides follow an order the author chose. */
  ordered: boolean;
  guideCount: number;
  sections: GuideSection[];
}

/** The guide that sums up the others in its section, if exactly one does. */
function findTopicGuide(guides: Guide[]): Guide | undefined {
  const ids = new Set(guides.map((guide) => guide.id));
  const children = new Set(guides.flatMap((guide) => guide.sub_guides.map((sub) => sub.guide)));
  const topics = guides.filter(
    (guide) => !children.has(guide.id) && guide.sub_guides.some((sub) => ids.has(sub.guide))
  );
  return topics.length === 1 ? topics[0] : undefined;
}

/** Names a folder for readers: `limits-and-continuity` becomes `Limits and continuity`. */
export function nameFolder(path: string): string {
  const words = (path.split('/').pop() ?? '').replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function toList(name: string, ordered: boolean, folders: Guide[][]): GuideList {
  const guides = folders.flat();
  // A tour that hops between folders would otherwise have a heading for almost every guide.
  const groups = folders.length * 2 <= guides.length ? folders : [guides];
  const sections = groups.map((group) => {
    const topic = findTopicGuide(group)?.id;
    // A lone folder says nothing about the guides inside it.
    const folder = groups.length > 1 ? nameFolder(group[0].folder_path ?? '') : '';
    return { heading: topic ?? folder, guideIds: group.map((guide) => guide.id) };
  });
  return { name, ordered, guideCount: guides.length, sections };
}

/** Starts a new group whenever the folder changes, so a tour keeps its order. */
function splitByFolder(guides: Guide[]): Guide[][] {
  const groups: Guide[][] = [];
  for (const guide of guides) {
    const current = groups.at(-1);
    if (current && (current[0].folder_path ?? '') === (guide.folder_path ?? '')) {
      current.push(guide);
    } else {
      groups.push([guide]);
    }
  }
  return groups;
}

function gatherByFolder(guides: Guide[]): Guide[][] {
  const groups = new Map<string, Guide[]>();
  for (const guide of guides) {
    const folder = guide.folder_path ?? '';
    groups.set(folder, [...(groups.get(folder) ?? []), guide]);
  }
  return [...groups.values()];
}

/** Puts every guide after the prerequisites and sub-guides it builds on. */
function sortByDependency(guides: Guide[]): Guide[] {
  const byId = new Map(guides.map((guide) => [guide.id, guide]));
  const sorted = new Set<Guide>();
  const visited = new Set<string>();
  const visit = (id: string) => {
    const guide = byId.get(id);
    if (!guide || visited.has(id)) return;
    visited.add(id);
    guide.prerequisites.forEach(visit);
    guide.sub_guides.forEach((sub) => visit(sub.guide));
    sorted.add(guide);
  };
  guides.forEach((guide) => visit(guide.id));
  return [...sorted];
}

/** Lists the graph's guides: one list for each tour, then one for guides that no tour includes. */
export function buildGuideLists(g: graph.GraphDTO): GuideList[] {
  const byId = new Map(g.guides.map((guide) => [guide.id, guide]));
  const toured = new Set<string>();
  const lists: GuideList[] = [];

  for (const tour of g.tours) {
    const guides = (tour.guides ?? []).flatMap((id) => byId.get(id) ?? []);
    if (guides.length === 0) continue;
    guides.forEach((guide) => toured.add(guide.id));
    lists.push(toList(tour.name, true, splitByFolder(guides)));
  }

  const rest = sortByDependency(g.guides).filter((guide) => !toured.has(guide.id));
  if (rest.length > 0) {
    lists.push(toList(lists.length > 0 ? 'Other guides' : 'Guides', false, gatherByFolder(rest)));
  }
  return lists;
}
