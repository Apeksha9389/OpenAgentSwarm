package index

import (
	"context"
	"log"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
)

// TestRequestLogLines logs each request on one line with its route, swarm, status, time, bytes and query; only a slow,
// large or heavy one adds the heap before and after; slow logs those alone, and a stream still flushes through it.
func TestRequestLogLines(t *testing.T) {
	var out strings.Builder
	x := New(t.TempDir(), func() ([]string, error) { return nil, nil })
	x.Log, x.RequestLog = log.New(&out, "", 0), LogAll
	x.Discover(context.Background())
	out.Reset()
	h := x.Handler()
	for _, p := range []string{"/v1/swarms", "/v1/swarms/oas1x/timeline?limit=5"} {
		h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", p, nil))
	}
	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	want := []*regexp.Regexp{
		regexp.MustCompile(`^req route="GET /v1/swarms" swarm=- status=200 ms=[0-9.]+ bytes=3$`),
		regexp.MustCompile(`^req route="GET /v1/swarms/\{id\}/timeline" swarm=oas1x status=404 ms=[0-9.]+ bytes=\d+ q="limit=5"$`),
	}
	if len(lines) != len(want) {
		t.Fatalf("lines:\n%s", out.String())
	}
	for i, re := range want {
		if !re.MatchString(lines[i]) {
			t.Errorf("line %d: %q", i, lines[i])
		}
	}

	out.Reset()
	x.RequestLog = LogSlow
	big := x.logged(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write(make([]byte, LargeRequest))
		if err := http.NewResponseController(w).Flush(); err != nil {
			t.Errorf("a flush through the log: %v", err)
		}
	}))
	small := x.logged(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.Write([]byte("[]")) }))
	small.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/v1/stats", nil))
	big.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/v1/swarms/oas1y", nil))
	re := regexp.MustCompile(`^req route="GET /v1/swarms/oas1y" swarm=oas1y status=200 ms=[0-9.]+ bytes=1048576 heap_mib=\d+>\d+ alloc_mib=\d+ go_mib=\d+$`)
	if got := strings.TrimSpace(out.String()); !re.MatchString(got) {
		t.Fatalf("slow logs the large request alone, with the heap: %q", got)
	}

	out.Reset()
	x.RequestLog = LogOff
	x.Handler().ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/v1/swarms", nil))
	if out.Len() != 0 {
		t.Fatalf("off logged %q", out.String())
	}
}
