package host

import (
	"errors"
	"fmt"
	"log"
	"math"
	"net/http"
	"net/netip"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/earakely-scale/OpenAgentSwarm/internal/proto"
)

// The host takes members' messages over HTTP within limits its operator sets (Config): joins per swarm, joins and
// messages per client address, messages per key, and a file whose presence pauses joins. They bound only what arrives
// at the a2a route: the host's own appends, a relay's messages it drains and a takeover's forced inclusion, never pass
// through them.

// Limits bound what members send a host over HTTP, each off at 0. JoinsPerMin, after a burst of JoinBurst, bounds one
// swarm's member.join messages; IPJoinsPerHour bounds those from one client address across the host's swarms, and
// IPPerMin every message from one, whatever key signed it.
type Limits struct {
	JoinsPerMin    int
	JoinBurst      int
	IPJoinsPerHour int
	IPPerMin       int
	// JoinPauseFile, if set, is a file whose presence has the host refuse every member.join sent over HTTP.
	JoinPauseFile string
	// TrustedProxies are the peers whose X-Forwarded-For the host reads a request's client address from.
	TrustedProxies []netip.Prefix
}

// rateLimited is the JSON-RPC code of a message the host turns away for its limits rather than its rules. A member's
// bridge doesn't relay it: an honest host would look like a censor.
const rateLimited = -32005

// limit is a token bucket: it holds burst tokens, and refills rate of them each per.
type limit struct {
	rate, burst int
	per         time.Duration
}

type bucket struct {
	lim    limit
	tokens float64
	at     time.Time
	noted  bool // the host logged that it ran dry; it logs again once the bucket has refilled and been swept away
}

// level is the bucket's tokens at now.
func (b *bucket) level(now time.Time) float64 {
	refill := float64(now.Sub(b.at)) / float64(proto.Paced(b.lim.per)) * float64(b.lim.rate)
	return min(float64(b.lim.burst), b.tokens+refill)
}

// throttle holds the host's buckets, by what they count: a swarm's joins, or one client address's joins or messages.
type throttle struct {
	mu      sync.Mutex
	now     func() time.Time
	buckets map[string]*bucket
	swept   time.Time
}

// want is a bucket a message takes from: by its key, with its limit, what a refusal says to the sender and what the
// host logs when the bucket first runs dry.
type want struct {
	key, say, note string
	lim            limit
}

// take takes a token from each bucket wanted, or from none: when one is dry it returns its index, how long until it
// holds a token again, and whether this is the first time it ran dry since it was last full.
func (t *throttle) take(now time.Time, wants []want) (int, time.Duration, bool) {
	if len(wants) == 0 {
		return -1, 0, false
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if now.Sub(t.swept) > time.Minute {
		// A full bucket is one that isn't there: dropping them keeps the map to the addresses sending now.
		for k, b := range t.buckets {
			if b.level(now) >= float64(b.lim.burst) {
				delete(t.buckets, k)
			}
		}
		t.swept = now
	}
	bs := make([]*bucket, len(wants))
	for i, w := range wants {
		b := t.buckets[w.key]
		if b == nil {
			b = &bucket{lim: w.lim, tokens: float64(w.lim.burst), at: now}
			t.buckets[w.key] = b
		}
		b.lim = w.lim
		if lv := b.level(now); lv < 1 {
			first := !b.noted
			b.noted = true
			wait := time.Duration((1 - lv) / float64(b.lim.rate) * float64(proto.Paced(b.lim.per)))
			return i, wait, first
		}
		bs[i] = b
	}
	for _, b := range bs {
		b.tokens, b.at = b.level(now)-1, now
	}
	return -1, 0, false
}

// refusal is a message the host turns away for its limits.
type refusal struct {
	status int
	wait   time.Duration // 0 for no Retry-After
	msg    string
}

// retryIn is a wait in whole seconds, as Retry-After gives it, and in words.
func retryIn(d time.Duration) (int, string) {
	secs := max(1, int(math.Ceil(d.Seconds())))
	if secs < 120 {
		return secs, fmt.Sprintf("%d s", secs)
	}
	return secs, fmt.Sprintf("%d min", (secs+59)/60)
}

// write answers the refused JSON-RPC request: 429 with Retry-After for a limit, 503 while joins are paused, and the
// error a member's bridge reads either way.
func (rf *refusal) write(w http.ResponseWriter, id any) {
	if rf.wait > 0 {
		secs, _ := retryIn(rf.wait)
		w.Header().Set("Retry-After", strconv.Itoa(secs))
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(rf.status)
	writeJSON(w, map[string]any{"jsonrpc": "2.0", "id": id, "error": map[string]any{"code": rateLimited,
		"message": rf.msg}})
}

// errJoinsPaused is what a join gets while the operator's pause file exists.
var errJoinsPaused = errors.New("this host isn't taking new members right now: its operator has paused joins. " +
	"Members already in its swarms carry on as before; try joining again later")

// joinsPaused says whether the operator's pause file exists, and logs when that changes.
func (h *Host) joinsPaused() bool {
	if h.cfg.JoinPauseFile == "" {
		return false
	}
	_, err := os.Stat(h.cfg.JoinPauseFile)
	paused := err == nil
	if h.paused.Swap(paused) != paused {
		if paused {
			log.Printf("joins paused: %s exists, so the host refuses every member.join until it is removed",
				h.cfg.JoinPauseFile)
		} else {
			log.Printf("joins resumed: %s is gone", h.cfg.JoinPauseFile)
		}
	}
	return paused
}

// admit applies the host's limits to a message signed with key that reached swarm s over r, taking from every one
// that counts it, or from none when one turns it away.
func (h *Host) admit(s *Swarm, key string, r *http.Request, join bool) *refusal {
	if join && h.joinsPaused() {
		return &refusal{status: http.StatusServiceUnavailable, msg: errJoinsPaused.Error()}
	}
	addr, outside := h.clientAddr(r)
	s.rateMu.Lock()
	defer s.rateMu.Unlock()
	now := h.limits.now()
	window := proto.Paced(time.Minute)
	var keep []time.Time
	for _, t := range s.rate[key] {
		if now.Sub(t) < window {
			keep = append(keep, t)
		}
	}
	if len(keep) >= h.cfg.RatePerMin {
		s.rate[key] = keep
		wait := keep[0].Add(window).Sub(now)
		_, in := retryIn(wait)
		return &refusal{status: http.StatusTooManyRequests, wait: wait, msg: fmt.Sprintf("this key sent "+
			"%d messages in the last minute, the most the host takes from one member; try again in %s", len(keep), in)}
	}
	var wants []want
	if a := addrKey(addr); outside && h.cfg.IPPerMin > 0 {
		wants = append(wants, want{key: "msg " + a, lim: limit{h.cfg.IPPerMin, h.cfg.IPPerMin, time.Minute},
			say: fmt.Sprintf("the host takes at most %d messages a minute from one network address, and yours (%s) "+
				"has reached that", h.cfg.IPPerMin, a),
			note: fmt.Sprintf("%s is past %d messages a minute: refusing its messages for now", a, h.cfg.IPPerMin)})
	}
	if a := addrKey(addr); join && outside && h.cfg.IPJoinsPerHour > 0 {
		wants = append(wants, want{key: "join " + a, lim: limit{h.cfg.IPJoinsPerHour, h.cfg.IPJoinsPerHour, time.Hour},
			say: fmt.Sprintf("the host takes at most %d new members an hour from one network address, and yours (%s) "+
				"has reached that", h.cfg.IPJoinsPerHour, a),
			note: fmt.Sprintf("%s is past %d joins an hour: refusing its joins for now", a, h.cfg.IPJoinsPerHour)})
	}
	if join && h.cfg.JoinsPerMin > 0 {
		wants = append(wants, want{key: "swarm " + s.Handle, lim: limit{h.cfg.JoinsPerMin, h.cfg.JoinBurst, time.Minute},
			say: "the host is limiting new members of " + s.Handle + " right now",
			note: fmt.Sprintf("past %d joins a minute (burst %d): refusing joins for now", h.cfg.JoinsPerMin,
				h.cfg.JoinBurst)})
	}
	if i, wait, first := h.limits.take(now, wants); i >= 0 {
		if first {
			log.Printf("swarm %s: %s", s.Handle, wants[i].note)
		}
		_, in := retryIn(wait)
		return &refusal{status: http.StatusTooManyRequests, wait: wait, msg: wants[i].say + "; try again in " + in}
	}
	s.rate[key] = append(keep, now)
	return nil
}

// clientAddr is the address a request came from: its TCP peer, or, when the peer is a trusted proxy, the right-most
// address in X-Forwarded-For that isn't one. Each trusted proxy appends the address it took the request from, so no
// client can choose that address. outside is false when every address on the way is a trusted proxy's, a request
// from the operator's own machines, which the per-address limits leave alone, as they do one whose peer isn't an IP.
func (h *Host) clientAddr(r *http.Request) (addr netip.Addr, outside bool) {
	peer, err := netip.ParseAddrPort(r.RemoteAddr)
	if err != nil {
		return netip.Addr{}, false
	}
	addr = peer.Addr().Unmap()
	if !h.trusted(addr) {
		return addr, true
	}
	var hops []string
	for _, v := range r.Header.Values("X-Forwarded-For") {
		hops = append(hops, strings.Split(v, ",")...)
	}
	for i := len(hops) - 1; i >= 0; i-- {
		hop := strings.TrimSpace(hops[i])
		a, err := netip.ParseAddr(hop)
		if err != nil {
			ap, err := netip.ParseAddrPort(hop)
			if err != nil {
				return addr, true // a hop no proxy wrote: count the request against the proxy that passed it on
			}
			a = ap.Addr()
		}
		a = a.Unmap()
		if !h.trusted(a) {
			return a, true
		}
		addr = a
	}
	return addr, false
}

func (h *Host) trusted(a netip.Addr) bool {
	for _, p := range h.cfg.TrustedProxies {
		if p.Contains(a) {
			return true
		}
	}
	return false
}

// addrKey is what the per-address limits count by: an IPv4 address, or an IPv6 address's /64, since one machine
// commonly holds a whole /64.
func addrKey(a netip.Addr) string {
	if a.Is6() {
		p, _ := a.Prefix(64)
		return p.String()
	}
	return a.String()
}

// ParseTrustedProxies reads a comma-separated list of CIDRs or single addresses, such as "127.0.0.0/8,::1".
func ParseTrustedProxies(s string) ([]netip.Prefix, error) {
	var out []netip.Prefix
	for _, f := range strings.Split(s, ",") {
		if f = strings.TrimSpace(f); f == "" {
			continue
		}
		p, err := netip.ParsePrefix(f)
		if err != nil {
			a, aerr := netip.ParseAddr(f)
			if aerr != nil {
				return nil, fmt.Errorf("trusted proxy %q is neither a CIDR nor an address", f)
			}
			a = a.Unmap()
			p = netip.PrefixFrom(a, a.BitLen())
		}
		out = append(out, p.Masked())
	}
	return out, nil
}

// Limits describes the host's limits on one line, as it logs them at start.
func (h *Host) Limits() string {
	c := h.cfg
	rate := func(n int, unit string) string {
		if n <= 0 {
			return "unlimited"
		}
		return fmt.Sprintf("%d/%s", n, unit)
	}
	swarm := "unlimited"
	if c.JoinsPerMin > 0 {
		swarm = fmt.Sprintf("%d/min burst %d", c.JoinsPerMin, c.JoinBurst)
	}
	pause := "none"
	if c.JoinPauseFile != "" {
		state := "absent"
		if _, err := os.Stat(c.JoinPauseFile); err == nil {
			state = "present: joins are paused"
		}
		pause = fmt.Sprintf("%s (%s)", c.JoinPauseFile, state)
	}
	proxies := "none"
	if len(c.TrustedProxies) > 0 {
		var ps []string
		for _, p := range c.TrustedProxies {
			ps = append(ps, p.String())
		}
		proxies = strings.Join(ps, ", ")
	}
	return fmt.Sprintf("limits: joins %s per swarm, %s per IP; messages %s per key, %s per IP; join pause file %s; "+
		"trusted proxies %s", swarm, rate(c.IPJoinsPerHour, "h"), rate(c.RatePerMin, "min"), rate(c.IPPerMin, "min"),
		pause, proxies)
}
