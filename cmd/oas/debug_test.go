package main

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

// TestDebugAddrIsLoopbackOnly serves the profiles on a loopback address and refuses any other, a name included.
func TestDebugAddrIsLoopbackOnly(t *testing.T) {
	for _, addr := range []string{":6060", "0.0.0.0:6060", "[::]:6060", "localhost:6060", "192.0.2.1:6060", "6060", ""} {
		if ln, err := listenDebug(addr); err == nil {
			ln.Close()
			t.Errorf("%q: served off loopback", addr)
		}
	}
	ln, err := listenDebug("127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go http.Serve(ln, debugHandler())
	resp, err := http.Get("http://" + ln.Addr().String() + "/debug/pprof/heap?debug=1")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK || !strings.Contains(string(body), "heap profile") {
		t.Fatalf("the heap profile: %d %.200s", resp.StatusCode, body)
	}
}
