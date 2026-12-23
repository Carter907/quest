package publish

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/Carter907/quest/apps/web-cli/internal/bundle"
)

// API DTOs matching apps/workers/shared/src/types.ts.

type CreateGraphRequest struct {
	EmbedOrigins  []string `json:"embed_origins,omitempty"`
	ViewerVersion string   `json:"viewer_version,omitempty"`
}

type CreateGraphResponse struct {
	GraphID       string   `json:"graph_id"`
	URL           string   `json:"url"`
	ManageToken   string   `json:"manage_token"`
	ViewerVersion string   `json:"viewer_version"`
	EmbedOrigins  []string `json:"embed_origins"`
	Status        string   `json:"status"`
	UpdatedAt     string   `json:"updated_at"`
}

type PublicGraphInfo struct {
	GraphID         string   `json:"graph_id"`
	URL             string   `json:"url"`
	ActiveRelease   *string  `json:"active_release"`
	PreviousRelease *string  `json:"previous_release"`
	ViewerVersion   string   `json:"viewer_version"`
	Status          string   `json:"status"`
	EmbedOrigins    []string `json:"embed_origins"`
	UpdatedAt       string   `json:"updated_at"`
}

type ListGraphsResponse struct {
	Graphs []PublicGraphInfo `json:"graphs"`
}

type InitReleaseFileSpec struct {
	Path        string `json:"path"`
	Size        int64  `json:"size"`
	ContentType string `json:"content_type"`
	SHA256      string `json:"sha256,omitempty"`
}

type InitReleaseRequest struct {
	ReleaseHash string                `json:"release_hash"`
	Files       []InitReleaseFileSpec `json:"files"`
}

type PresignedUploadEntry struct {
	Path      string            `json:"path"`
	Key       string            `json:"key"`
	UploadURL string            `json:"upload_url"`
	Method    string            `json:"method"`
	Headers   map[string]string `json:"headers"`
	ExpiresAt string            `json:"expires_at"`
}

type InitReleaseResponse struct {
	GraphID     string                 `json:"graph_id"`
	ReleaseHash string                 `json:"release_hash"`
	Uploads     []PresignedUploadEntry `json:"uploads"`
}

type CommitReleaseRequest struct {
	EmbedOrigins  []string `json:"embed_origins,omitempty"`
	ViewerVersion string   `json:"viewer_version,omitempty"`
	ExpectedFiles []string `json:"expected_files,omitempty"`
}

type CommitReleaseResponse struct {
	GraphID         string   `json:"graph_id"`
	URL             string   `json:"url"`
	ActiveRelease   string   `json:"active_release"`
	PreviousRelease *string  `json:"previous_release"`
	ViewerVersion   string   `json:"viewer_version"`
	EmbedOrigins    []string `json:"embed_origins"`
	Status          string   `json:"status"`
	UpdatedAt       string   `json:"updated_at"`
}

type RollbackRequest struct {
	ReleaseHash string `json:"release_hash,omitempty"`
}

type UpdateSettingsRequest struct {
	EmbedOrigins  *[]string `json:"embed_origins,omitempty"`
	ViewerVersion *string   `json:"viewer_version,omitempty"`
	Status        *string   `json:"status,omitempty"`
}

type DeleteGraphResponse struct {
	GraphID   string `json:"graph_id"`
	Status    string `json:"status"`
	UpdatedAt string `json:"updated_at"`
}

// Client communicates with the qst-web Publish API and uploads files directly to presigned R2 URLs.
type Client struct {
	BaseURL    string
	HTTPClient *http.Client
}

// NewClient constructs a Publish API client.
func NewClient(baseURL string, httpClient *http.Client) *Client {
	if httpClient == nil {
		httpClient = &http.Client{Timeout: 60 * time.Second}
	}
	return &Client{
		BaseURL:    strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		HTTPClient: httpClient,
	}
}

func (c *Client) doJSON(
	ctx context.Context,
	method string,
	path string,
	bearerToken string,
	reqBody any,
	out any,
) error {
	var bodyReader io.Reader
	if reqBody != nil {
		encoded, err := json.Marshal(reqBody)
		if err != nil {
			return fmt.Errorf("marshal request: %w", err)
		}
		bodyReader = bytes.NewReader(encoded)
	}

	req, err := http.NewRequestWithContext(ctx, method, c.BaseURL+path, bodyReader)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/json")
	if reqBody != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if bearerToken != "" {
		req.Header.Set("Authorization", "Bearer "+bearerToken)
	}

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return fmt.Errorf("read response: %w", err)
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		var apiErr struct {
			Error string `json:"error"`
		}
		if json.Unmarshal(respBytes, &apiErr) == nil && apiErr.Error != "" {
			return fmt.Errorf("publish API %s %s (%d): %s", method, path, resp.StatusCode, apiErr.Error)
		}
		return fmt.Errorf("publish API %s %s (%d): %s", method, path, resp.StatusCode, strings.TrimSpace(string(respBytes)))
	}

	if out != nil && len(respBytes) > 0 {
		if err := json.Unmarshal(respBytes, out); err != nil {
			return fmt.Errorf("decode response from %s: %w", path, err)
		}
	}
	return nil
}

func (c *Client) CreateGraph(ctx context.Context, apiKey string, req CreateGraphRequest) (*CreateGraphResponse, error) {
	var resp CreateGraphResponse
	if err := c.doJSON(ctx, http.MethodPost, "/v1/graphs", apiKey, req, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

func (c *Client) GetGraph(ctx context.Context, token string, graphID string) (*PublicGraphInfo, error) {
	var resp PublicGraphInfo
	if err := c.doJSON(ctx, http.MethodGet, "/v1/graphs/"+graphID, token, nil, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

func (c *Client) ListGraphs(ctx context.Context, apiKey string, includeDeleted bool) (*ListGraphsResponse, error) {
	path := "/v1/graphs"
	if includeDeleted {
		path += "?include_deleted=true"
	}
	var resp ListGraphsResponse
	if err := c.doJSON(ctx, http.MethodGet, path, apiKey, nil, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

func (c *Client) InitRelease(ctx context.Context, token string, graphID string, req InitReleaseRequest) (*InitReleaseResponse, error) {
	var resp InitReleaseResponse
	if err := c.doJSON(ctx, http.MethodPost, "/v1/graphs/"+graphID+"/releases/init", token, req, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

func (c *Client) CommitRelease(
	ctx context.Context,
	token string,
	graphID string,
	releaseHash string,
	req CommitReleaseRequest,
) (*CommitReleaseResponse, error) {
	var resp CommitReleaseResponse
	path := fmt.Sprintf("/v1/graphs/%s/releases/%s/commit", graphID, releaseHash)
	if err := c.doJSON(ctx, http.MethodPost, path, token, req, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

func (c *Client) Rollback(ctx context.Context, token string, graphID string, releaseHash string) (*CommitReleaseResponse, error) {
	var resp CommitReleaseResponse
	if err := c.doJSON(ctx, http.MethodPost, "/v1/graphs/"+graphID+"/rollback", token, RollbackRequest{
		ReleaseHash: releaseHash,
	}, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

func (c *Client) UpdateSettings(ctx context.Context, token string, graphID string, req UpdateSettingsRequest) (*PublicGraphInfo, error) {
	var resp PublicGraphInfo
	if err := c.doJSON(ctx, http.MethodPatch, "/v1/graphs/"+graphID+"/settings", token, req, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

func (c *Client) DeleteGraph(ctx context.Context, token string, graphID string) (*DeleteGraphResponse, error) {
	var resp DeleteGraphResponse
	if err := c.doJSON(ctx, http.MethodDelete, "/v1/graphs/"+graphID, token, nil, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

// UploadPresignedFiles executes concurrent direct-to-R2 PUT uploads for all files in a release.
func (c *Client) UploadPresignedFiles(
	ctx context.Context,
	uploads []PresignedUploadEntry,
	files map[string]bundle.CompiledFile,
	concurrency int,
) error {
	if concurrency < 1 {
		concurrency = 8
	}
	if concurrency > len(uploads) && len(uploads) > 0 {
		concurrency = len(uploads)
	}

	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	jobs := make(chan PresignedUploadEntry)
	var wg sync.WaitGroup
	var errOnce sync.Once
	var firstErr error

	recordErr := func(err error) {
		errOnce.Do(func() {
			firstErr = err
			cancel()
		})
	}

	for i := 0; i < concurrency; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for entry := range jobs {
				if ctx.Err() != nil {
					return
				}
				cf, ok := files[entry.Path]
				if !ok {
					recordErr(fmt.Errorf("upload manifest references missing compiled file %q", entry.Path))
					return
				}
				if err := c.putSinglePresigned(ctx, entry, cf.Data); err != nil {
					recordErr(err)
					return
				}
			}
		}()
	}

	for _, u := range uploads {
		select {
		case jobs <- u:
		case <-ctx.Done():
		}
	}
	close(jobs)
	wg.Wait()

	return firstErr
}

func (c *Client) putSinglePresigned(ctx context.Context, entry PresignedUploadEntry, data []byte) error {
	method := entry.Method
	if method == "" {
		method = http.MethodPut
	}
	req, err := http.NewRequestWithContext(ctx, method, entry.UploadURL, bytes.NewReader(data))
	if err != nil {
		return fmt.Errorf("create upload request for %s: %w", entry.Path, err)
	}
	req.ContentLength = int64(len(data))
	for k, v := range entry.Headers {
		req.Header.Set(k, v)
	}

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return fmt.Errorf("upload %s: %w", entry.Path, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("upload %s failed (%d): %s", entry.Path, resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return nil
}

// PublishOptions configures a high-level workspace publish operation.
type PublishOptions struct {
	WorkspaceDir   string
	APIURL         string
	APIKey         string
	GraphID        string
	ManageToken    string
	ForceNew       bool
	EmbedOrigins   []string
	SetEmbedOrigin bool
	ViewerVersion  string
	Concurrency    int
	Store          *Store
	HTTPClient     *http.Client
}

// PublishResult summarizes a completed publish.
type PublishResult struct {
	GraphID         string
	URL             string
	ReleaseHash     string
	PreviousRelease *string
	CreatedNew      bool
	ManageToken     string
	FileCount       int
	TotalBytes      int64
	Warnings        []string
}

// PublishWorkspace compiles a workspace, provisions or reuses a graph_id, uploads all files via
// presigned R2 URLs, commits the atomic release swap, and persists local workspace state.
func PublishWorkspace(ctx context.Context, opts PublishOptions) (*PublishResult, error) {
	compiled, err := bundle.Compile(opts.WorkspaceDir, bundle.CompileOptions{})
	if err != nil {
		return nil, err
	}

	var existing *WorkspaceBinding
	if opts.Store != nil && !opts.ForceNew && opts.GraphID == "" {
		binding, found, err := opts.Store.Get(opts.WorkspaceDir)
		if err != nil {
			return nil, err
		}
		if found {
			existing = binding
		}
	}

	apiURL := strings.TrimSpace(opts.APIURL)
	if apiURL == "" && existing != nil {
		apiURL = existing.APIURL
	}
	if apiURL == "" {
		return nil, fmt.Errorf("publish API URL is required (--api or QST_WEB_API_URL)")
	}

	client := NewClient(apiURL, opts.HTTPClient)

	graphID := strings.TrimSpace(opts.GraphID)
	manageToken := strings.TrimSpace(opts.ManageToken)
	createdNew := false

	if graphID == "" && existing != nil && !opts.ForceNew {
		graphID = existing.GraphID
		if manageToken == "" {
			manageToken = existing.ManageToken
		}
	}

	if graphID == "" {
		if strings.TrimSpace(opts.APIKey) == "" {
			return nil, fmt.Errorf("publisher API key is required to mint a new graph (--api-key or QST_WEB_API_KEY)")
		}
		createReq := CreateGraphRequest{
			ViewerVersion: opts.ViewerVersion,
		}
		if opts.SetEmbedOrigin {
			createReq.EmbedOrigins = opts.EmbedOrigins
		}
		created, err := client.CreateGraph(ctx, opts.APIKey, createReq)
		if err != nil {
			return nil, err
		}
		graphID = created.GraphID
		manageToken = created.ManageToken
		createdNew = true
	}

	authToken := manageToken
	if authToken == "" {
		authToken = strings.TrimSpace(opts.APIKey)
	}
	if authToken == "" {
		return nil, fmt.Errorf("authentication token required (--token / QST_WEB_MANAGE_TOKEN or --api-key / QST_WEB_API_KEY)")
	}

	sortedFiles := compiled.SortedFiles()
	fileSpecs := make([]InitReleaseFileSpec, 0, len(sortedFiles))
	expectedFiles := make([]string, 0, len(sortedFiles))
	for _, f := range sortedFiles {
		fileSpecs = append(fileSpecs, InitReleaseFileSpec{
			Path:        f.Path,
			Size:        f.Size,
			ContentType: f.ContentType,
			SHA256:      f.SHA256,
		})
		expectedFiles = append(expectedFiles, f.Path)
	}

	initResp, err := client.InitRelease(ctx, authToken, graphID, InitReleaseRequest{
		ReleaseHash: compiled.ReleaseHash,
		Files:       fileSpecs,
	})
	if err != nil {
		return nil, err
	}

	if err := client.UploadPresignedFiles(ctx, initResp.Uploads, compiled.Files, opts.Concurrency); err != nil {
		return nil, err
	}

	commitReq := CommitReleaseRequest{
		ExpectedFiles: expectedFiles,
		ViewerVersion: opts.ViewerVersion,
	}
	if opts.SetEmbedOrigin {
		if opts.EmbedOrigins == nil {
			commitReq.EmbedOrigins = []string{}
		} else {
			commitReq.EmbedOrigins = opts.EmbedOrigins
		}
	}

	commitResp, err := client.CommitRelease(ctx, authToken, graphID, compiled.ReleaseHash, commitReq)
	if err != nil {
		return nil, err
	}

	if opts.Store != nil && manageToken != "" {
		_ = opts.Store.Set(opts.WorkspaceDir, WorkspaceBinding{
			APIURL:      apiURL,
			GraphID:     graphID,
			ManageToken: manageToken,
			URL:         commitResp.URL,
			UpdatedAt:   commitResp.UpdatedAt,
		})
	}

	return &PublishResult{
		GraphID:         commitResp.GraphID,
		URL:             commitResp.URL,
		ReleaseHash:     commitResp.ActiveRelease,
		PreviousRelease: commitResp.PreviousRelease,
		CreatedNew:      createdNew,
		ManageToken:     manageToken,
		FileCount:       len(compiled.Files),
		TotalBytes:      compiled.TotalSize(),
		Warnings:        compiled.Warnings,
	}, nil
}
