package limits

import (
	"fmt"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// TestABurstOfZeroIsTheRate: --join-burst 0 means a burst as large as --join-rate, in the buckets and in the line.
func TestABurstOfZeroIsTheRate(t *testing.T) {
	l := Limits{JoinsPerMin: 3}
	if !strings.Contains(l.Line(60), "joins 3/min burst 3 per swarm") {
		t.Fatalf("the line: %s", l.Line(60))
	}
	var b Buckets
	now := time.Unix(1_800_000_000, 0)
	wants := l.Wants("relay", "s", "this swarm", netip.Addr{}, false, true)
	for i := range 3 {
		if rf := b.Admit(now, wants, func(string) {}); rf != nil {
			t.Fatalf("join %d in the burst: %v", i, rf)
		}
	}
	if rf := b.Admit(now, wants, func(string) {}); rf == nil || rf.Status != 429 || rf.Wait != 20*time.Second {
		t.Fatalf("a join past the burst: %+v", rf)
	}
}

// TestThePauseLogsItsChanges: the pause file is looked for each time, and each change is logged once, in the words of
// whoever holds it.
func TestThePauseLogsItsChanges(t *testing.T) {
	file := filepath.Join(t.TempDir(), "joins-paused")
	var p Pause
	var logged []string
	logf := func(format string, args ...any) { logged = append(logged, fmt.Sprintf(format, args...)) }
	p.Start(file)
	if p.Paused(file, "relay", logf) || len(logged) != 0 {
		t.Fatalf("paused with no file: %q", logged)
	}
	os.WriteFile(file, nil, 0o644)
	for range 2 {
		if !p.Paused(file, "relay", logf) {
			t.Fatal("not paused while the file exists")
		}
	}
	os.Remove(file)
	if p.Paused(file, "relay", logf) {
		t.Fatal("paused once the file is gone")
	}
	want := []string{"joins paused: " + file + " exists, so the relay refuses every member.join until it is removed",
		"joins resumed: " + file + " is gone"}
	if fmt.Sprint(logged) != fmt.Sprint(want) {
		t.Fatalf("logged %q, want %q", logged, want)
	}
	if (&Pause{}).Paused("", "relay", logf) {
		t.Fatal("paused with no file named")
	}
}
