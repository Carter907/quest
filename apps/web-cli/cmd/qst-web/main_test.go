package main

import (
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// captureStderr returns what f prints to stderr.
func captureStderr(t *testing.T, f func()) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "stderr")
	file, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	saved := os.Stderr
	os.Stderr = file
	defer func() { os.Stderr = saved }()
	f()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestHelpHidesSecrets(t *testing.T) {
	t.Setenv("QST_WEB_API_KEY", "secret-key")
	t.Setenv("QST_WEB_MANAGE_TOKEN", "secret-token")
	for _, command := range []string{"build", "dev", "inspect", "publish", "list", "rollback", "status", "settings", "delete"} {
		// A mistyped flag prints the same help.
		for _, arg := range []string{"-h", "-no-such-flag"} {
			help := captureStderr(t, func() { _ = run([]string{command, arg}) })
			if !strings.Contains(help, "Usage of "+command) {
				t.Errorf("%s %s printed no help: %q", command, arg, help)
			}
			if strings.Contains(help, "secret-") {
				t.Errorf("%s %s prints a secret:\n%s", command, arg, help)
			}
		}
	}
}

func TestSecretFlagValue(t *testing.T) {
	t.Setenv("TEST_SECRET", "from-env")
	for _, tc := range []struct {
		args []string
		want string
	}{
		{nil, "from-env"},
		{[]string{"-key", "typed"}, "typed"},
	} {
		fs := flag.NewFlagSet("test", flag.ContinueOnError)
		value := secretFlag(fs, "key", "TEST_SECRET", "A key")
		if err := fs.Parse(tc.args); err != nil {
			t.Fatal(err)
		}
		if *value != tc.want {
			t.Errorf("%v gives %q, want %q", tc.args, *value, tc.want)
		}
	}
}
