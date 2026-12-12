#!/usr/bin/env bash
# go-fuzz.sh [seconds] [package...]: every fuzz target of the packages (./internal/index when none is named), one after
# another for the given seconds each (5 when left out), as go test fuzzes one target at a time. FUZZ_PARALLEL sets the
# workers of each (2 when unset). A target that fails writes its input under its package's testdata/fuzz, which
# reproduces it as a test once committed there; the script runs the rest, then ends 1. See docs/testing.md, Fuzzing the
# index.
#
# Go before 1.27 can report its own time limit as a failure: when -fuzztime runs out as a worker answers, the
# coordinator takes the worker's "context deadline exceeded" for the target's (go.dev/issue/75804). A run that failed
# with that line alone, and no input, passes.
set -u
secs=${1:-5}
shift || true
[ $# -gt 0 ] || set -- ./internal/index
failed=()
for pkg in "$@"; do
  targets=$(go test -list '^Fuzz' "$pkg" | grep '^Fuzz') || { echo "$pkg lists no fuzz targets"; exit 1; }
  for t in $targets; do
    echo "== $pkg $t, ${secs}s"
    out=$(go test -run '^$' -fuzz "^${t}\$" -fuzztime "${secs}s" -parallel "${FUZZ_PARALLEL:-2}" "$pkg" 2>&1)
    status=$?
    grep -v '^fuzz: elapsed' <<<"$out"
    if [ "$status" != 0 ] && grep -qx '    context deadline exceeded' <<<"$out" &&
      ! grep -v -x -E -e "--- FAIL: ${t} \([0-9.]+s\)|    context deadline exceeded|FAIL|exit status 1|FAIL[[:space:]].*|fuzz: elapsed.*" <<<"$out" >/dev/null; then
      echo "$t: only Go's own time limit failed (go.dev/issue/75804), no input"
      status=0
    fi
    [ "$status" = 0 ] || failed+=("$pkg $t")
  done
done
if [ ${#failed[@]} -gt 0 ]; then
  printf 'failed: %s\n' "${failed[@]}"
  exit 1
fi
