package main

import (
	"fmt"
	"net"
	"net/http"
	"net/http/pprof"
)

// debugHandler serves Go's profiles as net/http/pprof does, under /debug/pprof/: the heap and allocations, goroutines,
// CPU, blocking and mutexes, and an execution trace.
func debugHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/debug/pprof/", pprof.Index)
	mux.HandleFunc("/debug/pprof/cmdline", pprof.Cmdline)
	mux.HandleFunc("/debug/pprof/profile", pprof.Profile)
	mux.HandleFunc("/debug/pprof/symbol", pprof.Symbol)
	mux.HandleFunc("/debug/pprof/trace", pprof.Trace)
	return mux
}

// listenDebug listens on addr for debugHandler. It takes a loopback address alone, an IP and a port such as
// 127.0.0.1:6060: the profiles hold the process's memory and command line, which only its machine should read.
func listenDebug(addr string) (net.Listener, error) {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return nil, fmt.Errorf("--debug-addr %q: %v", addr, err)
	}
	if ip := net.ParseIP(host); ip == nil || !ip.IsLoopback() {
		return nil, fmt.Errorf("--debug-addr %q: profiles are served on a loopback address alone, such as 127.0.0.1:6060", addr)
	}
	return net.Listen("tcp", addr)
}
