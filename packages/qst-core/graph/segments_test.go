package graph

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

// TestResolveSegmentDetailsSharedCases runs the cases shared with qst-ui's segments.test.ts.
func TestResolveSegmentDetailsSharedCases(t *testing.T) {
	data, err := os.ReadFile("testdata/segments.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Name    string   `json:"name"`
		Body    string   `json:"body"`
		Segment string   `json:"segment"`
		Ranges  [][2]int `json:"ranges"`
		Error   string   `json:"error"`
	}
	if err := json.Unmarshal(data, &cases); err != nil {
		t.Fatal(err)
	}
	for _, tc := range cases {
		t.Run(tc.Name, func(t *testing.T) {
			got, err := ResolveSegmentDetails(tc.Body, tc.Segment)
			if tc.Error != "" {
				if err == nil || !strings.Contains(err.Error(), tc.Error) {
					t.Fatalf("error = %v, want one containing %q", err, tc.Error)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if len(got) != len(tc.Ranges) {
				t.Fatalf("got %+v, want %v", got, tc.Ranges)
			}
			for i, r := range tc.Ranges {
				if got[i].StartLine != r[0] || got[i].EndLine != r[1] {
					t.Errorf("range %d = %d-%d, want %v", i, got[i].StartLine, got[i].EndLine, r)
				}
			}
		})
	}
}
