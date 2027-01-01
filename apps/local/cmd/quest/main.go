// Command quest works with a library of graphs on this computer.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"path/filepath"
	"runtime/debug"
	"strings"
	"syscall"

	"github.com/Carter907/qst/engine/graph"
	"github.com/Carter907/qst/engine/workspace"
	"github.com/Carter907/quest/apps/local/frontend"
	"github.com/Carter907/quest/apps/local/internal/library"
	"github.com/Carter907/quest/apps/local/internal/mcpserver"
	"github.com/Carter907/quest/apps/local/internal/publish"
	"github.com/Carter907/quest/apps/local/internal/webserver"
	webviewer "github.com/Carter907/quest/apps/web-viewer"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const usage = `quest works with a library of Quest graphs on this computer.

Usage:
  quest check [graph] [--publish]
                        Find problems in a graph's guides, links, questions, quizzes and curriculums
  quest build [graph] [--out public] [--include <course file>]... [--allow-search]
                        Make the website that Share makes, in a folder
  quest build --library [folder] [--out public] [--allow-search]
                        Make one website from every graph in a folder
  quest mcp <library>   Let Claude work with the library, over standard input and output
  quest serve [library] [--port 4180]
                        Open the library in a browser on this computer. Without one, reopen the last
  quest version         Print the version

<graph> is one graph's folder, and is the current folder if you leave it out. "quest check" exits with 1 if it
finds errors. It can't tell whether an answer is right. With --publish, it also checks the rules of the public
archive, such as authors, a license, sizes and safe images.

"quest build" makes nothing if the graph has errors. Building again updates the folder, and leaves files you added
alone. Course files are left out unless you name them with --include, by their paths in the graph's folder. Only
share files you have the right to. Search engines are asked not to list the website unless you use --allow-search.

With --library, every folder directly inside must be a graph, and its name becomes its address, such as
linear-algebra. Use lowercase letters, numbers and single hyphens. Course files are always left out, and HTML in
guides and questions shows as typed. The website goes outside the library, and graphs.json in it lists the graphs.

<library> is a folder that holds graphs, or a single graph. Claude Code and Claude Desktop start
"quest mcp" themselves. To add it to Claude Code:

  claude mcp add quest -- quest mcp /path/to/library
`

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintf(os.Stderr, "error: %v\n", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) == 0 {
		fmt.Print(usage)
		return nil
	}
	switch args[0] {
	case "build":
		return runBuild(args[1:])
	case "check":
		return runCheck(args[1:])
	case "mcp":
		return runMCP(args[1:])
	case "serve":
		return runServe(args[1:])
	case "version", "--version":
		fmt.Println(version())
		return nil
	case "-h", "--help", "help":
		fmt.Print(usage)
		return nil
	default:
		fmt.Fprint(os.Stderr, usage)
		return fmt.Errorf("unknown command %q", args[0])
	}
}

// runCheck prints what the check_graph tool reports, and with --publish also what the public archive's rules find.
func runCheck(args []string) error {
	flags := flag.NewFlagSet("check", flag.ContinueOnError)
	flags.Usage = func() { fmt.Fprint(os.Stderr, usage) }
	forArchive := flags.Bool("publish", false, "also check the public archive's rules")
	folders, err := parseFolders(flags, args)
	if errors.Is(err, flag.ErrHelp) {
		return nil
	} else if err != nil {
		return err
	}
	dir := "."
	if len(folders) == 1 {
		dir = folders[0]
	} else if len(folders) > 1 {
		return errors.New("quest check needs one graph folder")
	}
	if !graph.IsGraph(dir) {
		return notGraph(dir)
	}
	check := workspace.Check
	if *forArchive {
		check = publish.Check
	}
	res, err := check(dir)
	if err != nil {
		return err
	}
	return printIssues(os.Stdout, res.Issues)
}

func notGraph(dir string) error {
	return fmt.Errorf("%s isn't a graph, because it has no manifest.yaml", dir)
}

// printIssues prints problems and how many there are. It fails if any is an error.
func printIssues(w io.Writer, issues []graph.ValidationIssueDTO) error {
	errorCount := 0
	for _, issue := range issues {
		if issue.Severity == "error" {
			errorCount++
		}
		if _, err := fmt.Fprintf(w, "%s: %s\n", issue.Severity, issue.Message); err != nil {
			return err
		}
	}
	if _, err := fmt.Fprintf(w, "%d errors, %d warnings\n", errorCount, len(issues)-errorCount); err != nil {
		return err
	}
	if errorCount > 0 {
		return errors.New("the graph has errors")
	}
	return nil
}

func runMCP(args []string) error {
	flags := flag.NewFlagSet("mcp", flag.ContinueOnError)
	flags.Usage = func() { fmt.Fprint(os.Stderr, usage) }
	if err := flags.Parse(args); errors.Is(err, flag.ErrHelp) {
		return nil
	} else if err != nil {
		return err
	}
	if flags.NArg() != 1 {
		return errors.New("quest mcp needs one library folder")
	}
	lib, err := library.Open(flags.Arg(0))
	if err != nil {
		return err
	}
	config, err := configDir()
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	server := mcpserver.New(lib, learnersDir(config), version())
	// Standard output carries the protocol, so nothing else may print to it.
	if err := server.Run(ctx, &mcp.StdioTransport{}); err != nil && ctx.Err() == nil {
		return err
	}
	return nil
}

func runServe(args []string) error {
	flags := flag.NewFlagSet("serve", flag.ContinueOnError)
	flags.Usage = func() { fmt.Fprint(os.Stderr, usage) }
	port := flags.Int("port", 4180, "")
	folders, err := parseFolders(flags, args)
	if errors.Is(err, flag.ErrHelp) {
		return nil
	} else if err != nil {
		return err
	}
	if len(folders) > 1 {
		return errors.New("quest serve needs one library folder")
	}
	config, err := configDir()
	if err != nil {
		return err
	}
	recent := library.NewRecent(filepath.Join(config, "recent-folders.json"))
	opened := library.NewOpened(filepath.Join(config, "opened-graphs.json"))
	if len(folders) == 0 {
		if folders = recent.List(); len(folders) == 0 {
			return errors.New("quest serve needs one library folder the first time. After that, it can reopen the last one")
		}
		fmt.Printf("Reopening %s\n\n", folders[0])
	}
	lib, err := library.Open(folders[0])
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	return webserver.Run(ctx, lib, recent, opened, learnersDir(config), frontend.Files(), webviewer.Files(), *port, os.Stdout)
}

// parseFolders parses flags that may come before or after folders, and returns the folders.
func parseFolders(flags *flag.FlagSet, args []string) ([]string, error) {
	var folders []string
	// The flag package stops at a folder, so parse again after it.
	for rest := args; ; rest = flags.Args()[1:] {
		if err := flags.Parse(rest); err != nil {
			return nil, err
		}
		if flags.NArg() == 0 {
			return folders, nil
		}
		folders = append(folders, flags.Arg(0))
	}
}

// configDir is the user's private folder for what every library shares.
func configDir() (string, error) {
	dir, err := os.UserConfigDir()
	return filepath.Join(dir, "quest"), err
}

func learnersDir(config string) string {
	return filepath.Join(config, "learners")
}

// release is the version of a download. scripts/build-quest-release.sh sets it.
var release string

func version() string {
	if release != "" {
		return release
	}
	if info, ok := debug.ReadBuildInfo(); ok && info.Main.Version != "" {
		return moduleVersion(info)
	}
	return "unknown"
}

// moduleVersion is the version that Go recorded for a source build, written like the version of a download.
func moduleVersion(info *debug.BuildInfo) string {
	return strings.TrimPrefix(info.Main.Version, "v")
}
