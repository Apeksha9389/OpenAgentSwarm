package bridge

import (
	"encoding/json"
	"fmt"
	"runtime"
	"strings"
	"testing"

	"github.com/earakely-scale/OpenAgentSwarm/internal/state"
)

// TestSharedCopiesOncePerChange holds Shared to one copy of the replica per change: readers between changes get the
// same copy, which says what State says, allocating nothing; a change in place, as an entry makes one, or a rebuild
// that puts a new state in place, gives a new copy, and the copy taken before keeps what it held.
func TestSharedCopiesOncePerChange(t *testing.T) {
	st, task := reviewSwarm(4)
	for i := range 300 {
		id := fmt.Sprintf("t-%04d", i)
		st.Tasks[id] = &state.Task{ID: id, Title: "a task", Body: strings.Repeat("words ", 200), Status: "open",
			Creator: "founder"}
	}
	b := &Bridge{st: st, changed: make(chan struct{})}
	first := b.Shared()
	want, _ := json.Marshal(b.State())
	if got, _ := json.Marshal(first); string(got) != string(want) {
		t.Fatal("the shared copy differs from State's")
	}
	var before, after runtime.MemStats
	runtime.GC()
	runtime.ReadMemStats(&before)
	for range 50 {
		if b.Shared() != first {
			t.Fatal("copied again with nothing changed")
		}
	}
	runtime.ReadMemStats(&after)
	if n := after.TotalAlloc - before.TotalAlloc; n > 64<<10 {
		t.Errorf("50 reads with nothing changed allocated %d bytes", n)
	}

	b.mu.Lock()
	b.st.Tasks[task.ID].Status = "accepted"
	close(b.changed)
	b.changed = make(chan struct{})
	b.mu.Unlock()
	second := b.Shared()
	if second == first || second.Tasks[task.ID].Status != "accepted" {
		t.Fatalf("a change kept the old copy (%s)", second.Tasks[task.ID].Status)
	}
	if first.Tasks[task.ID].Status != "submitted" {
		t.Fatalf("the copy taken before the change changed with it: %s", first.Tasks[task.ID].Status)
	}

	b.mu.Lock()
	b.st = b.newState()
	b.mu.Unlock()
	if third := b.Shared(); third == second || len(third.Tasks) != 0 {
		t.Fatalf("a rebuild kept the old copy: %d tasks", len(third.Tasks))
	}
}
