package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"sort"
	"strings"
	"syscall"
	"text/tabwriter"
	"time"

	"github.com/Carter907/quest/apps/web-cli/internal/devserver"
	"github.com/Carter907/quest/apps/web-cli/internal/publish"
	"github.com/Carter907/quest/packages/bundle"
)

type stringSliceFlag []string

func (s *stringSliceFlag) String() string {
	return strings.Join(*s, ",")
}

func (s *stringSliceFlag) Set(value string) error {
	trimmed := strings.TrimSpace(value)
	if trimmed != "" {
		*s = append(*s, trimmed)
	}
	return nil
}

// secretFlag adds a flag that falls back to an environment variable. The variable isn't the flag's default, because the
// flag package prints defaults in the help.
func secretFlag(fs *flag.FlagSet, name, env, usage string) *string {
	value := fs.String(name, "", fmt.Sprintf("%s (env: %s)", usage, env))
	*value = os.Getenv(env)
	return value
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintf(os.Stderr, "error: %v\n", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	loadDotEnv(".env")

	if len(args) == 0 {
		printUsage()
		return nil
	}

	switch args[0] {
	case "build":
		return runBuild(args[1:])
	case "dev":
		return runDev(args[1:])
	case "inspect":
		return runInspect(args[1:])
	case "publish":
		return runPublish(args[1:])
	case "list":
		return runList(args[1:])
	case "rollback":
		return runRollback(args[1:])
	case "status":
		return runStatus(args[1:])
	case "settings":
		return runSettings(args[1:])
	case "delete":
		return runDelete(args[1:])
	case "-h", "--help", "help":
		printUsage()
		return nil
	default:
		printUsage()
		return fmt.Errorf("unknown command %q", args[0])
	}
}

func printUsage() {
	fmt.Println(`qst-web — Quest knowledge graph compiler, preview server, and publisher

Usage:
  qst-web build <workspace-dir> [flags]    Compile a workspace to split JSON (+ media) or a standalone site
  qst-web dev <workspace-dir> [flags]      Start a local preview server (/data/* + viewer shell)
  qst-web inspect <workspace-dir> [flags]  Compile and print bundle metadata without writing files
  qst-web publish <workspace-dir> [flags]  Compile and atomically publish a release to qst-web hosting
  qst-web list [flags]                     List published graph URLs (remote API or --local registry)
  qst-web rollback [<workspace-dir>]       Roll back a hosted graph to a previous or specified release
  qst-web status [<workspace-dir>]         Inspect live hosted metadata for a published graph
  qst-web settings [<workspace-dir>]       Update embed origins, viewer version, or suspension status
  qst-web delete [<workspace-dir>]         Permanently disable and delete a hosted graph

Environment Variables:
  QST_WEB_API_URL        Default Publish API base URL (e.g. https://api.graphs.example.com)
  QST_WEB_API_KEY        Publisher API key (required to mint new graphs or suspend/unsuspend)
  QST_WEB_GRAPH_ID       Override target graph_id
  QST_WEB_MANAGE_TOKEN   Override per-graph manage_token
  QST_WEB_CONFIG_DIR     Override local publish state directory

Run "qst-web <command> -h" for command-specific flags.`)
}

func runBuild(args []string) error {
	fs := flag.NewFlagSet("build", flag.ContinueOnError)
	outDir := fs.String("out", "./dist", "Output directory for compiled bundle")
	standalone := fs.Bool("standalone", false, "Write a website that works in any folder of any static host")
	viewerDir := fs.String("viewer-dir", "", "Path to the viewer's export build (auto-detected if omitted in --standalone mode)")
	clean := fs.Bool("clean", true, "Remove existing output directory before writing")

	workspaceDir, flagArgs := splitLeadingPositional(args)
	if err := fs.Parse(flagArgs); err != nil {
		return err
	}
	if workspaceDir == "" && fs.NArg() > 0 {
		workspaceDir = fs.Arg(0)
	}
	if workspaceDir == "" {
		return errors.New("usage: qst-web build <workspace-dir> [--out ./dist] [--standalone] [--viewer-dir ./apps/web-viewer/dist-export]")
	}

	resolvedViewerDir := *viewerDir
	if *standalone && resolvedViewerDir == "" {
		resolvedViewerDir = detectViewerDir("dist-export")
	}

	compiled, err := bundle.Compile(workspaceDir, bundle.CompileOptions{})
	if err != nil {
		return err
	}

	if err := compiled.WriteToDir(*outDir, bundle.WriteOptions{
		Standalone: *standalone,
		ViewerDir:  resolvedViewerDir,
		Clean:      *clean,
	}); err != nil {
		return err
	}

	mode := "data-only"
	if *standalone {
		mode = "standalone"
	}
	fmt.Printf("Built %q (%s)\n", compiled.Manifest.Graph.Title, mode)
	fmt.Printf("  Release hash : %s\n", compiled.ReleaseHash)
	fmt.Printf("  Output dir   : %s\n", *outDir)
	fmt.Printf("  Guides       : %d\n", len(compiled.Manifest.Graph.Guides))
	fmt.Printf("  Quizzes      : %d\n", len(compiled.Manifest.StandaloneQuizzes))
	fmt.Printf("  Data files   : %d (%d bytes)\n", len(compiled.Files), compiled.TotalSize())
	for _, w := range compiled.Warnings {
		fmt.Fprintf(os.Stderr, "warning: %s\n", w)
	}
	return nil
}

func runDev(args []string) error {
	fs := flag.NewFlagSet("dev", flag.ContinueOnError)
	host := fs.String("host", "127.0.0.1", "Bind host address")
	port := fs.Int("port", 4173, "Bind port")
	viewerDir := fs.String("viewer-dir", "", "Path to built viewer dist directory (auto-detected if omitted)")

	workspaceDir, flagArgs := splitLeadingPositional(args)
	if err := fs.Parse(flagArgs); err != nil {
		return err
	}
	if workspaceDir == "" && fs.NArg() > 0 {
		workspaceDir = fs.Arg(0)
	}
	if workspaceDir == "" {
		return errors.New("usage: qst-web dev <workspace-dir> [--host 127.0.0.1] [--port 4173] [--viewer-dir ./apps/web-viewer/dist]")
	}

	resolvedViewerDir := *viewerDir
	if resolvedViewerDir == "" {
		resolvedViewerDir = detectViewerDir("dist")
	}

	srv, err := devserver.New(devserver.Options{
		WorkspaceDir: workspaceDir,
		ViewerDir:    resolvedViewerDir,
	})
	if err != nil {
		return err
	}

	compiled := srv.Current()
	addr := fmt.Sprintf("%s:%d", *host, *port)
	httpSrv := &http.Server{
		Addr:              addr,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	fmt.Printf("qst-web dev serving %q\n", compiled.Manifest.Graph.Title)
	fmt.Printf("  URL          : http://%s/\n", addr)
	fmt.Printf("  Data root    : http://%s/data/manifest.json\n", addr)
	fmt.Printf("  Release hash : %s (%d files)\n", compiled.ReleaseHash, len(compiled.Files))
	if resolvedViewerDir != "" {
		fmt.Printf("  Viewer dir   : %s\n", resolvedViewerDir)
	} else {
		fmt.Printf("  Viewer dir   : (fallback inspector; pass --viewer-dir to serve built viewer)\n")
	}

	errCh := make(chan error, 1)
	go func() {
		if err := httpSrv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, os.Interrupt, syscall.SIGTERM)

	select {
	case err := <-errCh:
		return err
	case <-sigCh:
		fmt.Println("\nShutting down...")
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		return httpSrv.Shutdown(ctx)
	}
}

func runInspect(args []string) error {
	fs := flag.NewFlagSet("inspect", flag.ContinueOnError)
	asJSON := fs.Bool("json", false, "Output compiled manifest summary as JSON")

	workspaceDir, flagArgs := splitLeadingPositional(args)
	if err := fs.Parse(flagArgs); err != nil {
		return err
	}
	if workspaceDir == "" && fs.NArg() > 0 {
		workspaceDir = fs.Arg(0)
	}
	if workspaceDir == "" {
		return errors.New("usage: qst-web inspect <workspace-dir> [--json]")
	}

	compiled, err := bundle.Compile(workspaceDir, bundle.CompileOptions{})
	if err != nil {
		return err
	}

	if *asJSON {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		return enc.Encode(compiled.Manifest)
	}

	fmt.Printf("Title        : %s\n", compiled.Manifest.Graph.Title)
	fmt.Printf("Release hash : %s\n", compiled.ReleaseHash)
	fmt.Printf("Guides       : %d\n", len(compiled.Manifest.Graph.Guides))
	fmt.Printf("Quizzes      : %d\n", len(compiled.Manifest.StandaloneQuizzes))
	fmt.Printf("Files        : %d (%d bytes)\n", len(compiled.Files), compiled.TotalSize())
	for _, f := range compiled.SortedFiles() {
		fmt.Printf("  %-40s %8d B  %s\n", f.Path, f.Size, f.ContentType)
	}
	for _, w := range compiled.Warnings {
		fmt.Fprintf(os.Stderr, "warning: %s\n", w)
	}
	return nil
}

func runPublish(args []string) error {
	fs := flag.NewFlagSet("publish", flag.ContinueOnError)
	apiURL := fs.String("api", os.Getenv("QST_WEB_API_URL"), "Publish API base URL (env: QST_WEB_API_URL)")
	apiKey := secretFlag(fs, "api-key", "QST_WEB_API_KEY", "Publisher API key")
	graphID := fs.String("graph-id", os.Getenv("QST_WEB_GRAPH_ID"), "Target graph_id (env: QST_WEB_GRAPH_ID)")
	manageToken := secretFlag(fs, "token", "QST_WEB_MANAGE_TOKEN", "Per-graph manage token")
	forceNew := fs.Bool("new", false, "Mint a fresh graph_id instead of updating the workspace's remembered graph_id")
	var allowEmbed stringSliceFlag
	fs.Var(&allowEmbed, "allow-embed", "Allow iframe embedding on HTTPS origin (repeatable)")
	clearEmbed := fs.Bool("clear-embed", false, "Clear iframe embed allowlist (restore frame-ancestors 'none')")
	viewerVersion := fs.String("viewer-version", "", "Optional viewer version to pin (default: latest)")
	concurrency := fs.Int("concurrency", 8, "Parallel R2 upload concurrency")
	noSave := fs.Bool("no-save", false, "Do not save graph_id/manage_token to local config store")

	workspaceDir, flagArgs := splitLeadingPositional(args)
	if err := fs.Parse(flagArgs); err != nil {
		return err
	}
	if workspaceDir == "" && fs.NArg() > 0 {
		workspaceDir = fs.Arg(0)
	}
	if workspaceDir == "" {
		return errors.New("usage: qst-web publish <workspace-dir> [--api URL] [--api-key KEY] [--new] [--allow-embed ORIGIN]")
	}

	var store *publish.Store
	if !*noSave {
		var err error
		store, err = publish.DefaultStore()
		if err != nil {
			return err
		}
	}

	setEmbed := len(allowEmbed) > 0 || *clearEmbed
	var embedOrigins []string
	if *clearEmbed {
		embedOrigins = []string{}
	} else if len(allowEmbed) > 0 {
		embedOrigins = []string(allowEmbed)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()

	res, err := publish.PublishWorkspace(ctx, publish.PublishOptions{
		WorkspaceDir:   workspaceDir,
		APIURL:         *apiURL,
		APIKey:         *apiKey,
		GraphID:        *graphID,
		ManageToken:    *manageToken,
		ForceNew:       *forceNew,
		EmbedOrigins:   embedOrigins,
		SetEmbedOrigin: setEmbed,
		ViewerVersion:  *viewerVersion,
		Concurrency:    *concurrency,
		Store:          store,
	})
	if err != nil {
		return err
	}

	action := "Updated"
	if res.CreatedNew {
		action = "Published new graph"
	}
	fmt.Printf("%s\n", action)
	fmt.Printf("  URL          : %s\n", res.URL)
	fmt.Printf("  Graph ID     : %s\n", res.GraphID)
	fmt.Printf("  Release hash : %s (%d files, %d bytes)\n", res.ReleaseHash, res.FileCount, res.TotalBytes)
	if res.PreviousRelease != nil && *res.PreviousRelease != "" {
		fmt.Printf("  Previous rel : %s\n", *res.PreviousRelease)
	}
	if res.CreatedNew && *noSave {
		fmt.Printf("  Manage token : %s\n", res.ManageToken)
	}
	for _, w := range res.Warnings {
		fmt.Fprintf(os.Stderr, "warning: %s\n", w)
	}
	return nil
}

func resolveGraphTarget(
	workspaceDir string,
	flagAPI string,
	flagGraphID string,
	flagToken string,
	flagAPIKey string,
) (apiURL string, graphID string, authToken string, store *publish.Store, err error) {
	store, err = publish.DefaultStore()
	if err != nil {
		return "", "", "", nil, err
	}

	var binding *publish.WorkspaceBinding
	if workspaceDir != "" {
		b, found, bErr := store.Get(workspaceDir)
		if bErr != nil {
			return "", "", "", nil, bErr
		}
		if found {
			binding = b
		}
	}

	apiURL = strings.TrimSpace(flagAPI)
	if apiURL == "" && binding != nil {
		apiURL = binding.APIURL
	}
	graphID = strings.TrimSpace(flagGraphID)
	if graphID == "" && binding != nil {
		graphID = binding.GraphID
	}
	authToken = strings.TrimSpace(flagToken)
	if authToken == "" && binding != nil {
		authToken = binding.ManageToken
	}
	if authToken == "" {
		authToken = strings.TrimSpace(flagAPIKey)
	}

	if apiURL == "" {
		return "", "", "", store, errors.New("publish API URL is required (--api or QST_WEB_API_URL)")
	}
	if graphID == "" {
		return "", "", "", store, errors.New("graph_id is required (pass <workspace-dir> or --graph-id)")
	}
	if authToken == "" {
		return "", "", "", store, errors.New("manage token or publisher API key is required (--token or --api-key)")
	}
	return apiURL, graphID, authToken, store, nil
}

func runRollback(args []string) error {
	fs := flag.NewFlagSet("rollback", flag.ContinueOnError)
	apiURL := fs.String("api", os.Getenv("QST_WEB_API_URL"), "Publish API base URL")
	apiKey := secretFlag(fs, "api-key", "QST_WEB_API_KEY", "Publisher API key")
	graphID := fs.String("graph-id", os.Getenv("QST_WEB_GRAPH_ID"), "Target graph_id")
	manageToken := secretFlag(fs, "token", "QST_WEB_MANAGE_TOKEN", "Per-graph manage token")
	releaseHash := fs.String("release", "", "Specific release hash to roll back to (defaults to previous_release)")

	workspaceDir, flagArgs := splitLeadingPositional(args)
	if err := fs.Parse(flagArgs); err != nil {
		return err
	}
	if workspaceDir == "" && fs.NArg() > 0 {
		workspaceDir = fs.Arg(0)
	}

	resolvedAPI, resolvedID, token, _, err := resolveGraphTarget(workspaceDir, *apiURL, *graphID, *manageToken, *apiKey)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	client := publish.NewClient(resolvedAPI, nil)
	resp, err := client.Rollback(ctx, token, resolvedID, *releaseHash)
	if err != nil {
		return err
	}

	fmt.Printf("Rolled back %s\n", resp.GraphID)
	fmt.Printf("  URL            : %s\n", resp.URL)
	fmt.Printf("  Active release : %s\n", resp.ActiveRelease)
	if resp.PreviousRelease != nil {
		fmt.Printf("  Previous rel   : %s\n", *resp.PreviousRelease)
	}
	return nil
}

func runStatus(args []string) error {
	fs := flag.NewFlagSet("status", flag.ContinueOnError)
	apiURL := fs.String("api", os.Getenv("QST_WEB_API_URL"), "Publish API base URL")
	apiKey := secretFlag(fs, "api-key", "QST_WEB_API_KEY", "Publisher API key")
	graphID := fs.String("graph-id", os.Getenv("QST_WEB_GRAPH_ID"), "Target graph_id")
	manageToken := secretFlag(fs, "token", "QST_WEB_MANAGE_TOKEN", "Per-graph manage token")
	asJSON := fs.Bool("json", false, "Output status as JSON")

	workspaceDir, flagArgs := splitLeadingPositional(args)
	if err := fs.Parse(flagArgs); err != nil {
		return err
	}
	if workspaceDir == "" && fs.NArg() > 0 {
		workspaceDir = fs.Arg(0)
	}

	resolvedAPI, resolvedID, token, _, err := resolveGraphTarget(workspaceDir, *apiURL, *graphID, *manageToken, *apiKey)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	client := publish.NewClient(resolvedAPI, nil)
	info, err := client.GetGraph(ctx, token, resolvedID)
	if err != nil {
		return err
	}

	if *asJSON {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		return enc.Encode(info)
	}

	activeRel := "(none)"
	if info.ActiveRelease != nil {
		activeRel = *info.ActiveRelease
	}
	prevRel := "(none)"
	if info.PreviousRelease != nil {
		prevRel = *info.PreviousRelease
	}
	fmt.Printf("Graph ID        : %s\n", info.GraphID)
	fmt.Printf("URL             : %s\n", info.URL)
	fmt.Printf("Status          : %s\n", info.Status)
	fmt.Printf("Active release  : %s\n", activeRel)
	fmt.Printf("Previous release: %s\n", prevRel)
	fmt.Printf("Viewer version  : %s\n", info.ViewerVersion)
	fmt.Printf("Embed origins   : %s\n", strings.Join(info.EmbedOrigins, ", "))
	fmt.Printf("Updated at      : %s\n", info.UpdatedAt)
	return nil
}

type listGraphEntry struct {
	publish.PublicGraphInfo
	Workspace string `json:"workspace,omitempty"`
}

type localGraphEntry struct {
	Workspace string `json:"workspace"`
	GraphID   string `json:"graph_id"`
	URL       string `json:"url"`
	APIURL    string `json:"api_url"`
	UpdatedAt string `json:"updated_at"`
}

func runList(args []string) error {
	fs := flag.NewFlagSet("list", flag.ContinueOnError)
	apiURL := fs.String("api", os.Getenv("QST_WEB_API_URL"), "Publish API base URL")
	apiKey := secretFlag(fs, "api-key", "QST_WEB_API_KEY", "Publisher API key")
	localOnly := fs.Bool("local", false, "List only locally recorded graphs from published.json")
	includeAll := fs.Bool("all", false, "Include deleted graphs when listing from the Publish API")
	asJSON := fs.Bool("json", false, "Output list as JSON")

	if err := fs.Parse(args); err != nil {
		return err
	}

	if *localOnly {
		store, err := publish.DefaultStore()
		if err != nil {
			return err
		}
		bindings, err := store.List()
		if err != nil {
			return err
		}
		entries := make([]localGraphEntry, 0, len(bindings))
		for ws, b := range bindings {
			entries = append(entries, localGraphEntry{
				Workspace: ws,
				GraphID:   b.GraphID,
				URL:       b.URL,
				APIURL:    b.APIURL,
				UpdatedAt: b.UpdatedAt,
			})
		}
		sort.Slice(entries, func(i, j int) bool {
			if entries[i].UpdatedAt != entries[j].UpdatedAt {
				return entries[i].UpdatedAt > entries[j].UpdatedAt
			}
			return entries[i].Workspace < entries[j].Workspace
		})

		if *asJSON {
			enc := json.NewEncoder(os.Stdout)
			enc.SetIndent("", "  ")
			return enc.Encode(entries)
		}
		if len(entries) == 0 {
			fmt.Println("No locally published graphs found.")
			return nil
		}
		tw := tabwriter.NewWriter(os.Stdout, 0, 0, 2, ' ', 0)
		fmt.Fprintln(tw, "URL\tUPDATED\tWORKSPACE")
		for _, e := range entries {
			fmt.Fprintf(tw, "%s\t%s\t%s\n", e.URL, e.UpdatedAt, e.Workspace)
		}
		return tw.Flush()
	}

	resolvedAPI := strings.TrimSpace(*apiURL)
	resolvedKey := strings.TrimSpace(*apiKey)
	if resolvedAPI == "" || resolvedKey == "" {
		return errors.New("listing remote graphs requires --api (or QST_WEB_API_URL) and --api-key (or QST_WEB_API_KEY); use --local to list locally tracked graphs")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	client := publish.NewClient(resolvedAPI, nil)
	resp, err := client.ListGraphs(ctx, resolvedKey, *includeAll)
	if err != nil {
		return err
	}

	// Best-effort match against local workspace bindings.
	graphToWorkspace := make(map[string]string)
	if store, err := publish.DefaultStore(); err == nil {
		if bindings, err := store.List(); err == nil {
			for ws, b := range bindings {
				graphToWorkspace[b.GraphID] = ws
			}
		}
	}

	entries := make([]listGraphEntry, 0, len(resp.Graphs))
	for _, g := range resp.Graphs {
		entries = append(entries, listGraphEntry{
			PublicGraphInfo: g,
			Workspace:       graphToWorkspace[g.GraphID],
		})
	}

	if *asJSON {
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		return enc.Encode(entries)
	}
	if len(entries) == 0 {
		fmt.Println("No published graphs found.")
		return nil
	}

	tw := tabwriter.NewWriter(os.Stdout, 0, 0, 2, ' ', 0)
	fmt.Fprintln(tw, "STATUS\tURL\tUPDATED\tWORKSPACE")
	for _, e := range entries {
		ws := e.Workspace
		if ws == "" {
			ws = "-"
		}
		fmt.Fprintf(tw, "%s\t%s\t%s\t%s\n", e.Status, e.URL, e.UpdatedAt, ws)
	}
	return tw.Flush()
}

func runSettings(args []string) error {
	fs := flag.NewFlagSet("settings", flag.ContinueOnError)
	apiURL := fs.String("api", os.Getenv("QST_WEB_API_URL"), "Publish API base URL")
	apiKey := secretFlag(fs, "api-key", "QST_WEB_API_KEY", "Publisher API key")
	graphID := fs.String("graph-id", os.Getenv("QST_WEB_GRAPH_ID"), "Target graph_id")
	manageToken := secretFlag(fs, "token", "QST_WEB_MANAGE_TOKEN", "Per-graph manage token")
	var allowEmbed stringSliceFlag
	fs.Var(&allowEmbed, "allow-embed", "Allow iframe embedding on HTTPS origin (repeatable)")
	clearEmbed := fs.Bool("clear-embed", false, "Clear iframe embed allowlist")
	viewerVersion := fs.String("viewer-version", "", "Set viewer version (e.g. latest or v0.1.0)")
	statusVal := fs.String("status", "", "Set status (active or suspended; requires publisher API key)")

	workspaceDir, flagArgs := splitLeadingPositional(args)
	if err := fs.Parse(flagArgs); err != nil {
		return err
	}
	if workspaceDir == "" && fs.NArg() > 0 {
		workspaceDir = fs.Arg(0)
	}

	resolvedAPI, resolvedID, token, _, err := resolveGraphTarget(workspaceDir, *apiURL, *graphID, *manageToken, *apiKey)
	if err != nil {
		return err
	}

	var req publish.UpdateSettingsRequest
	if *clearEmbed {
		empty := []string{}
		req.EmbedOrigins = &empty
	} else if len(allowEmbed) > 0 {
		list := []string(allowEmbed)
		req.EmbedOrigins = &list
	}
	if strings.TrimSpace(*viewerVersion) != "" {
		v := strings.TrimSpace(*viewerVersion)
		req.ViewerVersion = &v
	}
	if strings.TrimSpace(*statusVal) != "" {
		s := strings.TrimSpace(*statusVal)
		req.Status = &s
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	client := publish.NewClient(resolvedAPI, nil)
	info, err := client.UpdateSettings(ctx, token, resolvedID, req)
	if err != nil {
		return err
	}

	fmt.Printf("Updated settings for %s\n", info.GraphID)
	fmt.Printf("  Status         : %s\n", info.Status)
	fmt.Printf("  Viewer version : %s\n", info.ViewerVersion)
	fmt.Printf("  Embed origins  : %v\n", info.EmbedOrigins)
	return nil
}

func runDelete(args []string) error {
	fs := flag.NewFlagSet("delete", flag.ContinueOnError)
	apiURL := fs.String("api", os.Getenv("QST_WEB_API_URL"), "Publish API base URL")
	apiKey := secretFlag(fs, "api-key", "QST_WEB_API_KEY", "Publisher API key")
	graphID := fs.String("graph-id", os.Getenv("QST_WEB_GRAPH_ID"), "Target graph_id")
	manageToken := secretFlag(fs, "token", "QST_WEB_MANAGE_TOKEN", "Per-graph manage token")

	workspaceDir, flagArgs := splitLeadingPositional(args)
	if err := fs.Parse(flagArgs); err != nil {
		return err
	}
	if workspaceDir == "" && fs.NArg() > 0 {
		workspaceDir = fs.Arg(0)
	}

	resolvedAPI, resolvedID, token, store, err := resolveGraphTarget(workspaceDir, *apiURL, *graphID, *manageToken, *apiKey)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	client := publish.NewClient(resolvedAPI, nil)
	resp, err := client.DeleteGraph(ctx, token, resolvedID)
	if err != nil {
		return err
	}

	if workspaceDir != "" && store != nil {
		_ = store.Delete(workspaceDir)
	}

	fmt.Printf("Deleted graph %s (status: %s)\n", resp.GraphID, resp.Status)
	return nil
}

func splitLeadingPositional(args []string) (string, []string) {
	if len(args) > 0 && !strings.HasPrefix(args[0], "-") {
		return args[0], args[1:]
	}
	return "", args
}

// detectViewerDir finds one of the viewer's builds, "dist" or "dist-export", from a folder of this repository.
func detectViewerDir(build string) string {
	candidates := []string{
		filepath.Join("apps", "web-viewer", build),
		filepath.Join("..", "web-viewer", build),
		filepath.Join("..", "..", "apps", "web-viewer", build),
	}
	for _, c := range candidates {
		if _, err := os.Stat(filepath.Join(c, "index.html")); err == nil {
			if abs, err := filepath.Abs(c); err == nil {
				return abs
			}
			return c
		}
	}
	return ""
}
