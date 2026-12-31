package publish

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

type mockPublishBackend struct {
	mu           sync.Mutex
	publisherKey string
	createCalls  int
	commitCalls  int
	failPutPath  string
	graphs       map[string]*mockGraphRecord
	uploaded     map[string][]byte
	contentTypes map[string]string
	serverURL    string
}

type mockGraphRecord struct {
	GraphID         string
	ManageToken     string
	ActiveRelease   *string
	PreviousRelease *string
	EmbedOrigins    []string
	ViewerVersion   string
	Status          string
}

func newMockBackend(t *testing.T) (*mockPublishBackend, *httptest.Server) {
	t.Helper()
	mb := &mockPublishBackend{
		publisherKey: "pub_test_key",
		graphs:       make(map[string]*mockGraphRecord),
		uploaded:     make(map[string][]byte),
		contentTypes: make(map[string]string),
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mb.mu.Lock()
		defer mb.mu.Unlock()

		// Simulated direct-to-R2 presigned PUT target: /r2/<key>
		if strings.HasPrefix(r.URL.Path, "/r2/") && r.Method == http.MethodPut {
			key := strings.TrimPrefix(r.URL.Path, "/r2/")
			if mb.failPutPath != "" && strings.HasSuffix(key, "/"+mb.failPutPath) {
				http.Error(w, "simulated R2 error", http.StatusInternalServerError)
				return
			}
			body, _ := io.ReadAll(r.Body)
			mb.uploaded[key] = body
			mb.contentTypes[key] = r.Header.Get("Content-Type")
			w.WriteHeader(http.StatusOK)
			return
		}

		auth := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")

		// GET /v1/graphs
		if r.Method == http.MethodGet && r.URL.Path == "/v1/graphs" {
			if auth != mb.publisherKey {
				http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
				return
			}
			includeDeleted := r.URL.Query().Get("include_deleted") == "true"
			graphs := make([]PublicGraphInfo, 0, len(mb.graphs))
			for _, rec := range mb.graphs {
				if !includeDeleted && rec.Status == "deleted" {
					continue
				}
				graphs = append(graphs, PublicGraphInfo{
					GraphID:         rec.GraphID,
					URL:             "https://" + rec.GraphID + ".graphs.example.com",
					ActiveRelease:   rec.ActiveRelease,
					PreviousRelease: rec.PreviousRelease,
					ViewerVersion:   rec.ViewerVersion,
					Status:          rec.Status,
					EmbedOrigins:    rec.EmbedOrigins,
					UpdatedAt:       "2026-12-06T00:00:00Z",
				})
			}
			_ = json.NewEncoder(w).Encode(ListGraphsResponse{Graphs: graphs})
			return
		}

		// POST /v1/graphs
		if r.Method == http.MethodPost && r.URL.Path == "/v1/graphs" {
			if auth != mb.publisherKey {
				http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
				return
			}
			mb.createCalls++
			var req CreateGraphRequest
			_ = json.NewDecoder(r.Body).Decode(&req)

			gid := fmt.Sprintf("k7m2p9x4q8r3t6v2w5y8z3b4c%d", mb.createCalls)
			mt := fmt.Sprintf("qst_mt_token_%d", mb.createCalls)
			viewerVer := req.ViewerVersion
			if viewerVer == "" {
				viewerVer = "latest"
			}
			rec := &mockGraphRecord{
				GraphID:       gid,
				ManageToken:   mt,
				EmbedOrigins:  req.EmbedOrigins,
				ViewerVersion: viewerVer,
				Status:        "pending",
			}
			mb.graphs[gid] = rec

			w.WriteHeader(http.StatusCreated)
			_ = json.NewEncoder(w).Encode(CreateGraphResponse{
				GraphID:       gid,
				URL:           "https://" + gid + ".graphs.example.com",
				ManageToken:   mt,
				ViewerVersion: viewerVer,
				EmbedOrigins:  req.EmbedOrigins,
				Status:        "pending",
				UpdatedAt:     "2026-12-06T05:00:00Z",
			})
			return
		}

		// Parse /v1/graphs/:id/...
		if !strings.HasPrefix(r.URL.Path, "/v1/graphs/") {
			http.NotFound(w, r)
			return
		}
		rest := strings.TrimPrefix(r.URL.Path, "/v1/graphs/")
		parts := strings.Split(rest, "/")
		gid := parts[0]
		rec, ok := mb.graphs[gid]
		if !ok {
			http.Error(w, `{"error":"not found"}`, http.StatusNotFound)
			return
		}
		if auth != rec.ManageToken && auth != mb.publisherKey {
			http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
			return
		}

		// GET /v1/graphs/:id
		if len(parts) == 1 && r.Method == http.MethodGet {
			_ = json.NewEncoder(w).Encode(PublicGraphInfo{
				GraphID:         rec.GraphID,
				URL:             "https://" + rec.GraphID + ".graphs.example.com",
				ActiveRelease:   rec.ActiveRelease,
				PreviousRelease: rec.PreviousRelease,
				ViewerVersion:   rec.ViewerVersion,
				Status:          rec.Status,
				EmbedOrigins:    rec.EmbedOrigins,
				UpdatedAt:       "2026-12-06T05:00:00Z",
			})
			return
		}

		// DELETE /v1/graphs/:id
		if len(parts) == 1 && r.Method == http.MethodDelete {
			rec.Status = "deleted"
			rec.ActiveRelease = nil
			rec.PreviousRelease = nil
			_ = json.NewEncoder(w).Encode(DeleteGraphResponse{
				GraphID:   rec.GraphID,
				Status:    "deleted",
				UpdatedAt: "2026-12-06T05:05:00Z",
			})
			return
		}

		// POST /v1/graphs/:id/releases/init
		if len(parts) == 3 && parts[1] == "releases" && parts[2] == "init" && r.Method == http.MethodPost {
			var req InitReleaseRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, `{"error":"bad json"}`, http.StatusBadRequest)
				return
			}
			uploads := make([]PresignedUploadEntry, 0, len(req.Files))
			for _, f := range req.Files {
				key := fmt.Sprintf("graphs/%s/releases/%s/%s", gid, req.ReleaseHash, f.Path)
				uploads = append(uploads, PresignedUploadEntry{
					Path:      f.Path,
					Key:       key,
					UploadURL: mb.serverURL + "/r2/" + key,
					Method:    http.MethodPut,
					Headers: map[string]string{
						"Content-Type": f.ContentType,
					},
					ExpiresAt: "2026-12-06T05:15:00Z",
				})
			}
			_ = json.NewEncoder(w).Encode(InitReleaseResponse{
				GraphID:     gid,
				ReleaseHash: req.ReleaseHash,
				Uploads:     uploads,
			})
			return
		}

		// POST /v1/graphs/:id/releases/:hash/commit
		if len(parts) == 4 && parts[1] == "releases" && parts[3] == "commit" && r.Method == http.MethodPost {
			relHash := parts[2]
			mb.commitCalls++
			var req CommitReleaseRequest
			_ = json.NewDecoder(r.Body).Decode(&req)

			for _, f := range req.ExpectedFiles {
				key := fmt.Sprintf("graphs/%s/releases/%s/%s", gid, relHash, f)
				if _, exists := mb.uploaded[key]; !exists {
					http.Error(w, `{"error":"missing uploaded file"}`, http.StatusBadRequest)
					return
				}
			}

			if rec.ActiveRelease != nil && *rec.ActiveRelease != relHash {
				prev := *rec.ActiveRelease
				rec.PreviousRelease = &prev
			}
			active := relHash
			rec.ActiveRelease = &active
			rec.Status = "active"
			if req.EmbedOrigins != nil {
				rec.EmbedOrigins = req.EmbedOrigins
			}
			if req.ViewerVersion != "" {
				rec.ViewerVersion = req.ViewerVersion
			}

			_ = json.NewEncoder(w).Encode(CommitReleaseResponse{
				GraphID:         gid,
				URL:             "https://" + gid + ".graphs.example.com",
				ActiveRelease:   relHash,
				PreviousRelease: rec.PreviousRelease,
				ViewerVersion:   rec.ViewerVersion,
				EmbedOrigins:    rec.EmbedOrigins,
				Status:          rec.Status,
				UpdatedAt:       "2026-12-06T05:01:00Z",
			})
			return
		}

		// POST /v1/graphs/:id/rollback
		if len(parts) == 2 && parts[1] == "rollback" && r.Method == http.MethodPost {
			var req RollbackRequest
			_ = json.NewDecoder(r.Body).Decode(&req)
			target := req.ReleaseHash
			if target == "" && rec.PreviousRelease != nil {
				target = *rec.PreviousRelease
			}
			if target == "" {
				http.Error(w, `{"error":"no previous release"}`, http.StatusBadRequest)
				return
			}
			prev := *rec.ActiveRelease
			rec.PreviousRelease = &prev
			rec.ActiveRelease = &target
			_ = json.NewEncoder(w).Encode(CommitReleaseResponse{
				GraphID:         gid,
				URL:             "https://" + gid + ".graphs.example.com",
				ActiveRelease:   target,
				PreviousRelease: rec.PreviousRelease,
				ViewerVersion:   rec.ViewerVersion,
				EmbedOrigins:    rec.EmbedOrigins,
				Status:          rec.Status,
				UpdatedAt:       "2026-12-06T05:02:00Z",
			})
			return
		}

		http.NotFound(w, r)
	}))
	mb.serverURL = srv.URL
	t.Cleanup(srv.Close)
	return mb, srv
}

func makeWorkspace(t *testing.T, body string) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "manifest.yaml"), []byte("title: Publish Test\nscopes:\n  - definition\n"), 0644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "guides"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "guides", "intro.md"), []byte("---\nscope: definition\n---\n"+body), 0644); err != nil {
		t.Fatal(err)
	}
	return dir
}

func TestPublishLifecycleMutableDefaultNewRollbackAndDelete(t *testing.T) {
	mb, srv := newMockBackend(t)
	ws := makeWorkspace(t, "# Intro v1\n")
	storePath := filepath.Join(t.TempDir(), "published.json")
	store := NewStore(storePath)

	ctx := context.Background()

	// 1. First publish mints a new graph_id, uploads files, commits, and saves 0600 binding
	res1, err := PublishWorkspace(ctx, PublishOptions{
		WorkspaceDir:   ws,
		APIURL:         srv.URL,
		APIKey:         mb.publisherKey,
		EmbedOrigins:   []string{"https://canvas.example.edu"},
		SetEmbedOrigin: true,
		Concurrency:    4,
		Store:          store,
	})
	if err != nil {
		t.Fatalf("first PublishWorkspace failed: %v", err)
	}
	if !res1.CreatedNew {
		t.Fatalf("expected CreatedNew=true on first publish")
	}
	if mb.createCalls != 1 || mb.commitCalls != 1 {
		t.Fatalf("unexpected call counts: create=%d commit=%d", mb.createCalls, mb.commitCalls)
	}
	info, err := os.Stat(storePath)
	if err != nil {
		t.Fatalf("expected store file to exist: %v", err)
	}
	if info.Mode().Perm() != 0600 {
		t.Fatalf("expected store file permissions 0600, got %o", info.Mode().Perm())
	}

	// 2. Edit workspace and re-publish -> reuses remembered graph_id + manage_token without APIKey!
	if err := os.WriteFile(filepath.Join(ws, "guides", "intro.md"), []byte("---\nscope: definition\n---\n# Intro v2\n"), 0644); err != nil {
		t.Fatal(err)
	}
	res2, err := PublishWorkspace(ctx, PublishOptions{
		WorkspaceDir: ws,
		Store:        store,
	})
	if err != nil {
		t.Fatalf("second PublishWorkspace failed: %v", err)
	}
	if res2.CreatedNew {
		t.Fatalf("expected CreatedNew=false on mutable update")
	}
	if res2.GraphID != res1.GraphID {
		t.Fatalf("expected same graph_id (%s), got %s", res1.GraphID, res2.GraphID)
	}
	if res2.ReleaseHash == res1.ReleaseHash {
		t.Fatalf("expected new release hash after guide edit")
	}
	if res2.PreviousRelease == nil || *res2.PreviousRelease != res1.ReleaseHash {
		t.Fatalf("expected previous_release=%s, got %v", res1.ReleaseHash, res2.PreviousRelease)
	}
	if mb.createCalls != 1 {
		t.Fatalf("expected no additional POST /v1/graphs call on update, got %d", mb.createCalls)
	}

	// 3. Rollback to v1 using manage_token
	client := NewClient(srv.URL, nil)
	rb, err := client.Rollback(ctx, res1.ManageToken, res1.GraphID, "")
	if err != nil {
		t.Fatalf("Rollback failed: %v", err)
	}
	if rb.ActiveRelease != res1.ReleaseHash {
		t.Fatalf("expected rolled back active_release=%s, got %s", res1.ReleaseHash, rb.ActiveRelease)
	}

	// 4. --new mints a fresh graph_id
	resNew, err := PublishWorkspace(ctx, PublishOptions{
		WorkspaceDir: ws,
		APIURL:       srv.URL,
		APIKey:       mb.publisherKey,
		ForceNew:     true,
		Store:        store,
	})
	if err != nil {
		t.Fatalf("ForceNew PublishWorkspace failed: %v", err)
	}
	if !resNew.CreatedNew || resNew.GraphID == res1.GraphID {
		t.Fatalf("expected fresh graph_id with ForceNew, got %s", resNew.GraphID)
	}

	// 5. Delete graph and remove store entry
	delResp, err := client.DeleteGraph(ctx, resNew.ManageToken, resNew.GraphID)
	if err != nil {
		t.Fatalf("DeleteGraph failed: %v", err)
	}
	if delResp.Status != "deleted" {
		t.Fatalf("expected status=deleted, got %q", delResp.Status)
	}
	if err := store.Delete(ws); err != nil {
		t.Fatalf("store.Delete failed: %v", err)
	}
	if _, found, err := store.Get(ws); err != nil || found {
		t.Fatalf("expected store entry removed, found=%v err=%v", found, err)
	}
}

func TestPublishAbortsCommitOnUploadFailure(t *testing.T) {
	mb, srv := newMockBackend(t)
	mb.failPutPath = "guides/intro.json"

	ws := makeWorkspace(t, "# Intro\n")
	_, err := PublishWorkspace(context.Background(), PublishOptions{
		WorkspaceDir: ws,
		APIURL:       srv.URL,
		APIKey:       mb.publisherKey,
		Concurrency:  2,
	})
	if err == nil {
		t.Fatalf("expected error when presigned PUT fails")
	}
	if mb.commitCalls != 0 {
		t.Fatalf("expected 0 commit calls when upload fails, got %d", mb.commitCalls)
	}
}

func TestStoreListAndClientListGraphs(t *testing.T) {
	mb, srv := newMockBackend(t)
	ws1 := makeWorkspace(t, "# Graph 1\n")
	ws2 := makeWorkspace(t, "# Graph 2\n")
	store := NewStore(filepath.Join(t.TempDir(), "published.json"))
	ctx := context.Background()

	res1, err := PublishWorkspace(ctx, PublishOptions{
		WorkspaceDir: ws1,
		APIURL:       srv.URL,
		APIKey:       mb.publisherKey,
		Store:        store,
	})
	if err != nil {
		t.Fatalf("publish ws1 failed: %v", err)
	}
	res2, err := PublishWorkspace(ctx, PublishOptions{
		WorkspaceDir: ws2,
		APIURL:       srv.URL,
		APIKey:       mb.publisherKey,
		Store:        store,
	})
	if err != nil {
		t.Fatalf("publish ws2 failed: %v", err)
	}

	localBindings, err := store.List()
	if err != nil {
		t.Fatalf("store.List failed: %v", err)
	}
	if len(localBindings) != 2 {
		t.Fatalf("expected 2 local bindings, got %d", len(localBindings))
	}

	client := NewClient(srv.URL, nil)
	if _, err := client.DeleteGraph(ctx, res1.ManageToken, res1.GraphID); err != nil {
		t.Fatalf("DeleteGraph failed: %v", err)
	}

	listed, err := client.ListGraphs(ctx, mb.publisherKey, false)
	if err != nil {
		t.Fatalf("ListGraphs(includeDeleted=false) failed: %v", err)
	}
	if len(listed.Graphs) != 1 || listed.Graphs[0].GraphID != res2.GraphID {
		t.Fatalf("expected only graph %s, got %+v", res2.GraphID, listed.Graphs)
	}

	listedAll, err := client.ListGraphs(ctx, mb.publisherKey, true)
	if err != nil {
		t.Fatalf("ListGraphs(includeDeleted=true) failed: %v", err)
	}
	if len(listedAll.Graphs) != 2 {
		t.Fatalf("expected 2 graphs with includeDeleted=true, got %d", len(listedAll.Graphs))
	}
}
