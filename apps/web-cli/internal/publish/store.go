package publish

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

// WorkspaceBinding records the local graph_id + manage_token associated with a qst workspace directory.
type WorkspaceBinding struct {
	APIURL      string `json:"api_url"`
	GraphID     string `json:"graph_id"`
	ManageToken string `json:"manage_token"`
	URL         string `json:"url"`
	UpdatedAt   string `json:"updated_at"`
}

type publishedStoreFile struct {
	Workspaces map[string]WorkspaceBinding `json:"workspaces"`
}

// Store manages local publish bindings under the user's config directory (mode 0600).
type Store struct {
	path string
}

// DefaultStore opens the default publish binding store under $QST_WEB_CONFIG_DIR or os.UserConfigDir()/qst-web.
func DefaultStore() (*Store, error) {
	baseDir := os.Getenv("QST_WEB_CONFIG_DIR")
	if baseDir == "" {
		cfgDir, err := os.UserConfigDir()
		if err != nil {
			return nil, fmt.Errorf("resolve user config dir: %w", err)
		}
		baseDir = filepath.Join(cfgDir, "qst-web")
	}
	return NewStore(filepath.Join(baseDir, "published.json")), nil
}

// NewStore returns a Store backed by an explicit file path (useful for tests).
func NewStore(filePath string) *Store {
	return &Store{path: filePath}
}

func (s *Store) load() (*publishedStoreFile, error) {
	data, err := os.ReadFile(s.path)
	if os.IsNotExist(err) {
		return &publishedStoreFile{Workspaces: make(map[string]WorkspaceBinding)}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read publish store %s: %w", s.path, err)
	}
	var sf publishedStoreFile
	if err := json.Unmarshal(data, &sf); err != nil {
		return nil, fmt.Errorf("parse publish store %s: %w", s.path, err)
	}
	if sf.Workspaces == nil {
		sf.Workspaces = make(map[string]WorkspaceBinding)
	}
	return &sf, nil
}

func (s *Store) save(sf *publishedStoreFile) error {
	if err := os.MkdirAll(filepath.Dir(s.path), 0700); err != nil {
		return fmt.Errorf("create config dir: %w", err)
	}
	raw, err := json.MarshalIndent(sf, "", "  ")
	if err != nil {
		return err
	}
	raw = append(raw, '\n')
	if err := os.WriteFile(s.path, raw, 0600); err != nil {
		return fmt.Errorf("write publish store %s: %w", s.path, err)
	}
	return nil
}

func normalizeWorkspaceKey(workspaceDir string) (string, error) {
	abs, err := filepath.Abs(workspaceDir)
	if err != nil {
		return "", err
	}
	return filepath.Clean(abs), nil
}

// Get returns the saved binding for a workspace directory, if present.
func (s *Store) Get(workspaceDir string) (*WorkspaceBinding, bool, error) {
	key, err := normalizeWorkspaceKey(workspaceDir)
	if err != nil {
		return nil, false, err
	}
	sf, err := s.load()
	if err != nil {
		return nil, false, err
	}
	binding, ok := sf.Workspaces[key]
	if !ok {
		return nil, false, nil
	}
	return &binding, true, nil
}

// Set saves or updates the binding for a workspace directory.
func (s *Store) Set(workspaceDir string, binding WorkspaceBinding) error {
	key, err := normalizeWorkspaceKey(workspaceDir)
	if err != nil {
		return err
	}
	sf, err := s.load()
	if err != nil {
		return err
	}
	sf.Workspaces[key] = binding
	return s.save(sf)
}

// Delete removes the saved binding for a workspace directory (no-op if absent).
func (s *Store) Delete(workspaceDir string) error {
	key, err := normalizeWorkspaceKey(workspaceDir)
	if err != nil {
		return err
	}
	sf, err := s.load()
	if err != nil {
		return err
	}
	if _, ok := sf.Workspaces[key]; !ok {
		return nil
	}
	delete(sf.Workspaces, key)
	return s.save(sf)
}

// List returns all saved workspace bindings keyed by absolute workspace path.
func (s *Store) List() (map[string]WorkspaceBinding, error) {
	sf, err := s.load()
	if err != nil {
		return nil, err
	}
	out := make(map[string]WorkspaceBinding, len(sf.Workspaces))
	for k, v := range sf.Workspaces {
		out[k] = v
	}
	return out, nil
}
