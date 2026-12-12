package main

import (
	"os"
	"path/filepath"
	"runtime/debug"
	"testing"
)

// TestCgroupLimit reads the least memory limit on the process's cgroup and those above it, as systemd's MemoryMax
// sets one on a unit's, and none where no cgroup sets one.
func TestCgroupLimit(t *testing.T) {
	root := t.TempDir()
	unit := filepath.Join(root, "system.slice", "oas-index.service")
	os.MkdirAll(unit, 0o755)
	self := filepath.Join(t.TempDir(), "cgroup")
	os.WriteFile(self, []byte("0::/system.slice/oas-index.service\n"), 0o644)
	os.WriteFile(filepath.Join(root, "system.slice", "memory.max"), []byte("max\n"), 0o644)
	if n, _ := cgroupLimit(root, self); n != 0 {
		t.Fatalf("no limit set: %d", n)
	}
	os.WriteFile(filepath.Join(unit, "memory.max"), []byte("734003200\n"), 0o644)
	if n, from := cgroupLimit(root, self); n != 734003200 || from != filepath.Join(unit, "memory.max") {
		t.Fatalf("the unit's MemoryMax: %d from %s", n, from)
	}
	os.WriteFile(filepath.Join(root, "system.slice", "memory.max"), []byte("536870912\n"), 0o644)
	if n, _ := cgroupLimit(root, self); n != 536870912 {
		t.Fatalf("a slice's smaller limit holds the unit too: %d", n)
	}
	os.WriteFile(self, []byte("12:memory:/system.slice/oas-index.service\n"), 0o644)
	if n, _ := cgroupLimit(root, self); n != 0 {
		t.Fatalf("cgroup v1 alone: %d", n)
	}
	if n, _ := cgroupLimit(root, filepath.Join(root, "none")); n != 0 {
		t.Fatalf("no /proc/self/cgroup: %d", n)
	}
}

func TestMemoryLimitFlag(t *testing.T) {
	t.Setenv("GOMEMLIMIT", "")
	os.Unsetenv("GOMEMLIMIT")
	was := debug.SetMemoryLimit(-1)
	defer debug.SetMemoryLimit(was)
	for in, want := range map[string]int64{"512MiB": 512 << 20, "1GiB": 1 << 30, "600MB": 600e6, "123456789": 123456789} {
		if _, err := setMemoryLimit(in); err != nil {
			t.Fatalf("%s: %v", in, err)
		}
		if got := debug.SetMemoryLimit(-1); got != want {
			t.Errorf("%s: set %d, want %d", in, got, want)
		}
	}
	for _, in := range []string{"lots", "-5MiB", "0", "12XB"} {
		if _, err := setMemoryLimit(in); err == nil {
			t.Errorf("%q was taken", in)
		}
	}
	debug.SetMemoryLimit(was)
	if set, err := setMemoryLimit("off"); err != nil || set != "" || debug.SetMemoryLimit(-1) != was {
		t.Errorf("off: %q %v", set, err)
	}
	t.Setenv("GOMEMLIMIT", "700MiB")
	if set, _ := setMemoryLimit("512MiB"); set != "GOMEMLIMIT=700MiB" || debug.SetMemoryLimit(-1) != was {
		t.Errorf("GOMEMLIMIT should win: %q", set)
	}
}
