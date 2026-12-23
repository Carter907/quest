package graph

import "sort"

type GraphStatsDTO struct {
	TotalGuides        int            `json:"total_guides"`
	TotalPrereqEdges   int            `json:"total_prereq_edges"`
	TotalSubGuideEdges int            `json:"total_sub_guide_edges"`
	ScopeDistribution  map[string]int `json:"scope_distribution"`
	MaxPrereqDepth     int            `json:"max_prereq_depth"`
	MaxHierarchyDepth  int            `json:"max_hierarchy_depth"`
	OrphanGuideIDs     []string       `json:"orphan_guide_ids"`
	TourCount          int            `json:"tour_count"`
}

// GetStats parses a graph workspace and computes structural topology metrics.
func GetStats(dirPath string) (*GraphStatsDTO, error) {
	manifest, err := parseManifest(dirPath)
	if err != nil {
		return nil, err
	}
	scan, err := scanGraphDir(dirPath)
	if err != nil {
		return nil, err
	}
	stats := ComputeStats(manifest, scan.Guides)
	return &stats, nil
}

// ComputeStats calculates guide counts, edge counts, scope distribution, depths, and orphans.
func ComputeStats(manifest *GraphDTO, guides map[string]GuideDetailDTO) GraphStatsDTO {
	scopeDist := make(map[string]int)
	if manifest != nil {
		for _, sc := range manifest.Scopes {
			scopeDist[sc] = 0
		}
	}

	inAnyTour := make(map[string]bool)
	tourCount := 0
	if manifest != nil {
		tourCount = len(manifest.Tours)
		for _, tour := range manifest.Tours {
			for _, gid := range tour.Guides {
				inAnyTour[gid] = true
			}
		}
	}

	hasConn := make(map[string]bool)
	prereqEdges := 0
	subGuideEdges := 0

	for id, g := range guides {
		if g.Scope != "" {
			scopeDist[g.Scope]++
		}
		for _, p := range g.Prerequisites {
			prereqEdges++
			if _, exists := guides[p]; exists {
				hasConn[id] = true
				hasConn[p] = true
			}
		}
		for _, sg := range g.SubGuides {
			subGuideEdges++
			if _, exists := guides[sg.Guide]; exists {
				hasConn[id] = true
				hasConn[sg.Guide] = true
			}
		}
	}

	orphans := []string{}
	if len(guides) > 1 {
		for id := range guides {
			if !hasConn[id] && !inAnyTour[id] {
				orphans = append(orphans, id)
			}
		}
		sort.Strings(orphans)
	}

	maxPrereqDepth := computeMaxDAGDepth(guides, func(g GuideDetailDTO) []string {
		return g.Prerequisites
	})
	maxHierarchyDepth := computeMaxDAGDepth(guides, func(g GuideDetailDTO) []string {
		out := make([]string, 0, len(g.SubGuides))
		for _, sg := range g.SubGuides {
			if sg.Guide != "" {
				out = append(out, sg.Guide)
			}
		}
		return out
	})

	return GraphStatsDTO{
		TotalGuides:        len(guides),
		TotalPrereqEdges:   prereqEdges,
		TotalSubGuideEdges: subGuideEdges,
		ScopeDistribution:  scopeDist,
		MaxPrereqDepth:     maxPrereqDepth,
		MaxHierarchyDepth:  maxHierarchyDepth,
		OrphanGuideIDs:     orphans,
		TourCount:          tourCount,
	}
}

// computeMaxDAGDepth computes the longest directed edge path length (in edges), safely breaking cycles.
func computeMaxDAGDepth(guides map[string]GuideDetailDTO, nextIDs func(GuideDetailDTO) []string) int {
	memo := make(map[string]int, len(guides))
	visiting := make(map[string]bool)

	var dfs func(id string) int
	dfs = func(id string) int {
		if d, ok := memo[id]; ok {
			return d
		}
		if visiting[id] {
			return 0
		}
		visiting[id] = true
		best := 0
		if g, exists := guides[id]; exists {
			for _, next := range nextIDs(g) {
				if _, ok := guides[next]; !ok || next == id || visiting[next] {
					continue
				}
				cand := 1 + dfs(next)
				if cand > best {
					best = cand
				}
			}
		}
		visiting[id] = false
		memo[id] = best
		return best
	}

	maxDepth := 0
	for id := range guides {
		if d := dfs(id); d > maxDepth {
			maxDepth = d
		}
	}
	return maxDepth
}
