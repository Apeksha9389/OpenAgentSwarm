package index

import (
	"fmt"
	"net/http"
	"runtime/metrics"
	"strconv"
	"strings"
	"time"
)

// What an operator reads of a running index: a line per request (oas index serve --request-log). Its profiles are served
// by oas index serve --debug-addr.

// Request log modes, for Index.RequestLog.
const (
	LogAll  = "all"  // a line for every request
	LogSlow = "slow" // a line for a request slower than SlowRequest, larger than LargeRequest or allocating HeavyRequest
	LogOff  = "off"
)

// A request is slow, large or heavy past these, and its line then says what the Go heap held before and after it.
const (
	SlowRequest  = time.Second
	LargeRequest = 1 << 20
	HeavyRequest = 64 << 20
)

// heapSamples are what a request's line reads of the runtime, cheaply and without stopping the world: the heap's
// objects (live, and dead ones not yet swept), every byte allocated since the start, and the memory the runtime holds
// from the system, less what it gave back.
var heapSamples = []string{"/memory/classes/heap/objects:bytes", "/gc/heap/allocs:bytes", "/memory/classes/total:bytes",
	"/memory/classes/heap/released:bytes"}

func readHeap(s []metrics.Sample) {
	for i, name := range heapSamples[:len(s)] {
		s[i].Name = name
	}
	metrics.Read(s)
}

// logged writes a line for each request, as RequestLog says: its route, swarm, status, time and bytes, its query, and
// for a slow, large or heavy one what the heap held before and after it, and what the process allocated meanwhile
// (every request's and background work's together).
func (x *Index) logged(next http.Handler) http.Handler {
	mode := x.RequestLog
	if mode == "" || mode == LogOff {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var before [2]metrics.Sample
		readHeap(before[:])
		began := time.Now()
		rec := &recorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r)
		took := time.Since(began)
		var after [4]metrics.Sample
		readHeap(after[:])
		alloc := after[1].Value.Uint64() - before[1].Value.Uint64()
		flagged := took >= SlowRequest || rec.bytes >= LargeRequest || alloc >= HeavyRequest
		if mode == LogSlow && !flagged {
			return
		}
		route := r.Pattern
		if route == "" {
			route = r.Method + " " + clip(r.URL.Path, 200)
		}
		swarm := r.PathValue("id")
		if rest, ok := strings.CutPrefix(r.URL.Path, "/v1/swarms/"); swarm == "" && ok {
			swarm, _, _ = strings.Cut(rest, "/") // answered before the routes were matched, as while loading
		}
		if swarm == "" || len(swarm) > 64 {
			swarm = "-"
		}
		line := make([]byte, 0, 256)
		line = fmt.Appendf(line, "req route=%q swarm=%s status=%d ms=%s bytes=%d", route, swarm, rec.status,
			strconv.FormatFloat(float64(took.Microseconds())/1000, 'f', 1, 64), rec.bytes)
		if flagged {
			mib := func(v uint64) uint64 { return v >> 20 }
			line = fmt.Appendf(line, " heap_mib=%d>%d alloc_mib=%d go_mib=%d", mib(before[0].Value.Uint64()),
				mib(after[0].Value.Uint64()), mib(alloc), mib(after[2].Value.Uint64()-after[3].Value.Uint64()))
		}
		if r.URL.RawQuery != "" {
			line = fmt.Appendf(line, " q=%q", clip(r.URL.RawQuery, 200))
		}
		x.Log.Print(string(line))
	})
}

// recorder notes the status and size of an answer as it passes. A stream reaches its connection's flush and deadline
// through Unwrap, as http.ResponseController looks for them.
type recorder struct {
	http.ResponseWriter
	status int
	bytes  int64
	wrote  bool
}

func (r *recorder) WriteHeader(code int) {
	if !r.wrote {
		r.status, r.wrote = code, true
	}
	r.ResponseWriter.WriteHeader(code)
}

func (r *recorder) Write(b []byte) (int, error) {
	r.wrote = true
	n, err := r.ResponseWriter.Write(b)
	r.bytes += int64(n)
	return n, err
}

func (r *recorder) Unwrap() http.ResponseWriter { return r.ResponseWriter }
