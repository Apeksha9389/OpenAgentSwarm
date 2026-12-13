package bridge

import (
	"context"
	"testing"

	"github.com/earakely-scale/OpenAgentSwarm/internal/state"
)

// TestStatusShowsARepositoryRebuild checks that oas status says which repository the bridge is rebuilding from its
// bundles and how far it has got, so a command waiting on it can say so, and that it says nothing once it's done.
func TestStatusShowsARepositoryRebuild(t *testing.T) {
	st, _ := reviewSwarm(1)
	b := &Bridge{st: st, Dir: t.TempDir(), cfg: Config{Agent: "a0"}}
	lib := state.Repo{Name: "lib", Steps: make([]state.RepoStep, 1401)}
	b.rebuildAt(lib, 12)
	if got, _ := b.Status()["repo_rebuild"].(RepoRebuild); got != (RepoRebuild{Repo: "lib", Done: 12, Steps: 1401}) {
		t.Fatalf("mid-rebuild, status says %+v", b.Status()["repo_rebuild"])
	}
	if err := b.rebuild(context.Background(), state.Repo{Name: "empty"}); err != nil {
		t.Fatal(err)
	}
	if got, ok := b.Status()["repo_rebuild"]; ok {
		t.Fatalf("after the rebuild, status still says %+v", got)
	}
}
