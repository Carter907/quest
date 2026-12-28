// Command quest works with a library of graphs on this computer.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"runtime/debug"
	"syscall"

	"github.com/Carter907/quest/apps/local/internal/library"
	"github.com/Carter907/quest/apps/local/internal/mcpserver"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const usage = `quest works with a library of Quest graphs on this computer.

Usage:
  quest mcp <library>   Let Claude work with the library, over standard input and output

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
	case "mcp":
		return runMCP(args[1:])
	case "-h", "--help", "help":
		fmt.Print(usage)
		return nil
	default:
		fmt.Fprint(os.Stderr, usage)
		return fmt.Errorf("unknown command %q", args[0])
	}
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
	configDir, err := os.UserConfigDir()
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	server := mcpserver.New(lib, filepath.Join(configDir, "quest", "learners"), version())
	// Standard output carries the protocol, so nothing else may print to it.
	if err := server.Run(ctx, &mcp.StdioTransport{}); err != nil && ctx.Err() == nil {
		return err
	}
	return nil
}

func version() string {
	if info, ok := debug.ReadBuildInfo(); ok && info.Main.Version != "" {
		return info.Main.Version
	}
	return "unknown"
}
