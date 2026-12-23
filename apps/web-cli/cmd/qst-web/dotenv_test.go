package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadDotEnv(t *testing.T) {
	dir := t.TempDir()
	envPath := filepath.Join(dir, ".env")
	content := `# comment
QST_TEST_URL=https://api.example.com
export QST_TEST_KEY="secret-key-123"
QST_TEST_SINGLE='quoted value'
QST_TEST_EXISTING=from-dotenv
`
	if err := os.WriteFile(envPath, []byte(content), 0600); err != nil {
		t.Fatalf("write .env: %v", err)
	}

	t.Setenv("QST_TEST_EXISTING", "from-shell")
	_ = os.Unsetenv("QST_TEST_URL")
	_ = os.Unsetenv("QST_TEST_KEY")
	_ = os.Unsetenv("QST_TEST_SINGLE")
	t.Cleanup(func() {
		_ = os.Unsetenv("QST_TEST_URL")
		_ = os.Unsetenv("QST_TEST_KEY")
		_ = os.Unsetenv("QST_TEST_SINGLE")
	})

	loadDotEnv(envPath)

	if got := os.Getenv("QST_TEST_URL"); got != "https://api.example.com" {
		t.Fatalf("QST_TEST_URL = %q, want %q", got, "https://api.example.com")
	}
	if got := os.Getenv("QST_TEST_KEY"); got != "secret-key-123" {
		t.Fatalf("QST_TEST_KEY = %q, want %q", got, "secret-key-123")
	}
	if got := os.Getenv("QST_TEST_SINGLE"); got != "quoted value" {
		t.Fatalf("QST_TEST_SINGLE = %q, want %q", got, "quoted value")
	}
	if got := os.Getenv("QST_TEST_EXISTING"); got != "from-shell" {
		t.Fatalf("QST_TEST_EXISTING = %q, want shell value to win", got)
	}
}
