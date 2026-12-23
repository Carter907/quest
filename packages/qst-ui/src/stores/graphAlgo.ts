import type { graph, quiz } from '../models';

function buildGuideMap(guides: graph.GuideSummaryDTO[]): Map<string, graph.GuideSummaryDTO> {
  const map = new Map<string, graph.GuideSummaryDTO>();
  for (const g of guides) {
    map.set(g.id, g);
  }
  return map;
}

function computePostOrderPath(
  startId: string,
  guides: graph.GuideSummaryDTO[],
  nextIds: (g: graph.GuideSummaryDTO) => string[]
): string[] {
  const trimmed = (startId || '').trim();
  if (!trimmed) return [];

  const guideMap = buildGuideMap(guides);
  const visited = new Set<string>();
  const inStack = new Set<string>();
  const order: string[] = [];

  function dfs(id: string) {
    if (inStack.has(id) || visited.has(id)) {
      return;
    }
    inStack.add(id);
    const node = guideMap.get(id);
    if (node) {
      for (const next of nextIds(node)) {
        const cleanNext = (next || '').trim();
        if (cleanNext) {
          dfs(cleanNext);
        }
      }
    }
    inStack.delete(id);
    visited.add(id);
    order.push(id);
  }

  dfs(trimmed);
  return order;
}

/** Computes upstream prerequisites in topological order leading up to targetId. */
export function computeLearningPath(targetId: string, guides: graph.GuideSummaryDTO[]): string[] {
  return computePostOrderPath(targetId, guides, (g) => g.prerequisites || []);
}

/** Computes recursive sub-guides bottom-up from foundational leaves up to rootId. */
export function computeSubtreePath(rootId: string, guides: graph.GuideSummaryDTO[]): string[] {
  return computePostOrderPath(rootId, guides, (g) =>
    (g.sub_guides || []).map((sg) => sg.guide).filter(Boolean)
  );
}

/** Returns the ordered guide IDs for a named tour. */
export function getTourGuides(g: graph.GraphDTO, tourName: string): string[] {
  const tour = (g.tours || []).find((t) => t.name === tourName);
  return tour?.guides ? [...tour.guides] : [];
}

/** Selects quiz items matching guideIds, ordered by guideIds then items.json order. */
export function getItemsForGuides(
  allItems: quiz.QuizItemDTO[],
  guideIds: string[]
): quiz.QuizItemDTO[] {
  if (guideIds.length === 0) return [];
  const byGuide = new Map<string, quiz.QuizItemDTO[]>();
  for (const item of allItems) {
    const list = byGuide.get(item.guide_id);
    if (list) {
      list.push(item);
    } else {
      byGuide.set(item.guide_id, [item]);
    }
  }

  const result: quiz.QuizItemDTO[] = [];
  const seen = new Set<string>();
  for (const gid of guideIds) {
    if (seen.has(gid)) continue;
    seen.add(gid);
    const items = byGuide.get(gid);
    if (items) {
      result.push(...items);
    }
  }
  return result;
}

/** Filters items by allowed manifest scopes, falling back to guide scope when item.scope is empty. */
export function filterItemsByScopes(
  items: quiz.QuizItemDTO[],
  allowedScopes: string[],
  guides: graph.GuideSummaryDTO[]
): quiz.QuizItemDTO[] {
  const allowed = new Set(allowedScopes.map((s) => s.trim()).filter(Boolean));
  if (allowed.size === 0) return items;

  const guideScopeMap = new Map<string, string>();
  for (const g of guides) {
    guideScopeMap.set(g.id, (g.scope || '').trim());
  }

  return items.filter((item) => {
    const effScope = (item.scope || '').trim() || guideScopeMap.get(item.guide_id) || '';
    return allowed.has(effScope);
  });
}

/** Builds a graph-aware practice deck matching qst-studio's GetPracticeDeck semantics. */
export function buildPracticeDeck(
  g: graph.GraphDTO,
  allItems: quiz.QuizItemDTO[],
  opts: quiz.PracticeDeckOptions
): quiz.QuizItemDTO[] {
  let items: quiz.QuizItemDTO[] = [];
  const guides = g.guides || [];

  switch (opts.scope) {
    case 'guide': {
      const anchor = (opts.anchor_guide_id || '').trim();
      items = anchor ? allItems.filter((it) => it.guide_id === anchor) : [];
      break;
    }
    case 'subtree': {
      const guideIds = computeSubtreePath(opts.anchor_guide_id, guides);
      items = getItemsForGuides(allItems, guideIds);
      break;
    }
    case 'learning_path': {
      const guideIds = computeLearningPath(opts.anchor_guide_id, guides);
      items = getItemsForGuides(allItems, guideIds);
      break;
    }
    case 'tour': {
      const guideIds = getTourGuides(g, opts.tour_name);
      items = getItemsForGuides(allItems, guideIds);
      break;
    }
    case 'graph': {
      items = [...allItems];
      break;
    }
    default:
      items = [];
  }

  if (opts.filter_scopes && opts.filter_scopes.length > 0) {
    items = filterItemsByScopes(items, opts.filter_scopes, guides);
  }

  return items;
}
