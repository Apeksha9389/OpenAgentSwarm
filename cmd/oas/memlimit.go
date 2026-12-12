package main

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime/debug"
	"strconv"
	"strings"
)

// cgroupShare is the part of its cgroup's memory limit that --memory-limit auto gives the Go runtime: the rest is for
// the git processes the index runs, which the cgroup counts too, and for the files the kernel caches for it.
const cgroupShare = 0.8

// setMemoryLimit sets the Go runtime's soft memory limit from --memory-limit: auto takes cgroupShare of the memory
// the process's cgroup may use (as systemd's MemoryMax sets), and does nothing outside one; a size (512MiB, 1GiB,
// 600MB or bytes) sets that; off leaves it. GOMEMLIMIT, which the runtime reads itself, wins over all three. Near the
// limit the collector runs more often rather than let the heap grow past it, so a burst of reads costs CPU, not the
// process. It says what it set, for the log.
func setMemoryLimit(spec string) (string, error) {
	if v := os.Getenv("GOMEMLIMIT"); v != "" {
		return "GOMEMLIMIT=" + v, nil
	}
	switch spec {
	case "off", "":
		return "", nil
	case "auto":
		limit, from := cgroupLimit("/sys/fs/cgroup", "/proc/self/cgroup")
		if limit <= 0 {
			return "", nil
		}
		n := int64(float64(limit) * cgroupShare)
		debug.SetMemoryLimit(n)
		return fmt.Sprintf("%d MiB, %d%% of the %d MiB %s allows", n>>20, int(cgroupShare*100), limit>>20, from), nil
	}
	n, err := parseSize(spec)
	if err != nil || n <= 0 {
		return "", fmt.Errorf("--memory-limit is auto, off or a size such as 512MiB, not %q", spec)
	}
	debug.SetMemoryLimit(n)
	return fmt.Sprintf("%d MiB", n>>20), nil
}

// parseSize reads a size in bytes, or with a suffix: KiB, MiB, GiB, or kB, MB, GB.
func parseSize(s string) (int64, error) {
	for _, u := range []struct {
		suffix string
		scale  int64
	}{{"KiB", 1 << 10}, {"MiB", 1 << 20}, {"GiB", 1 << 30}, {"kB", 1e3}, {"MB", 1e6}, {"GB", 1e9}, {"B", 1}} {
		if num, ok := strings.CutSuffix(s, u.suffix); ok {
			n, err := strconv.ParseInt(strings.TrimSpace(num), 10, 64)
			if err != nil || n > (1<<62)/u.scale {
				return 0, fmt.Errorf("size %q", s)
			}
			return n * u.scale, nil
		}
	}
	return strconv.ParseInt(s, 10, 64)
}

// cgroupLimit is the least memory limit set on the process's cgroup v2 or any cgroup above it, in bytes (0 when none
// is), and the file that sets it: root is where the cgroup filesystem is mounted, self the process's /proc/self/cgroup.
func cgroupLimit(root, self string) (int64, string) {
	raw, err := os.ReadFile(self)
	if err != nil {
		return 0, ""
	}
	var path string
	for _, l := range strings.Split(string(raw), "\n") {
		if p, ok := strings.CutPrefix(l, "0::"); ok {
			path = p
		}
	}
	if path == "" {
		return 0, ""
	}
	var least int64
	var from string
	for dir := filepath.Join(root, filepath.Clean("/"+path)); strings.HasPrefix(dir, root); dir = filepath.Dir(dir) {
		f := filepath.Join(dir, "memory.max")
		if b, err := os.ReadFile(f); err == nil {
			if n, err := strconv.ParseInt(strings.TrimSpace(string(b)), 10, 64); err == nil && n > 0 && (least == 0 || n < least) {
				least, from = n, f
			}
		}
		if dir == root {
			break
		}
	}
	return least, from
}
