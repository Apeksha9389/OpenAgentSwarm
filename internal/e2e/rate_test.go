package e2e

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/earakely-scale/OpenAgentSwarm/internal/bridge"
	"github.com/earakely-scale/OpenAgentSwarm/internal/host"
	"github.com/earakely-scale/OpenAgentSwarm/internal/proto"
	"github.com/earakely-scale/OpenAgentSwarm/internal/relay"
	"github.com/earakely-scale/OpenAgentSwarm/internal/state"
)

// TestRateLimitIsPerAuthor checks the host's rate limit: an author who sends more messages in a minute than it allows
// is refused, and another author still gets through.
func TestRateLimitIsPerAuthor(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	const limit = 5
	r := startHostConfig(t, host.Config{Dir: t.TempDir(), Name: "test-host", Key: proto.NewKey(), DrandURL: fakeDrand(t),
		AllowCreate: true, TickEvery: time.Hour, RatePerMin: limit})
	founder := proto.NewKey()
	url, id := createSwarmRules(t, r, founder, state.Policy{Listed: true, Voting: "all"}, 2)
	fb := member(t, url, id, "founder", founder, r.url, "")
	goWait(t, ctx, func(ctx context.Context) { fb.Follow(ctx) })
	alice := joined(t, ctx, url, id, "alice", r.url, t.TempDir())
	goWait(t, ctx, func(ctx context.Context) { alice.Follow(ctx) })
	sent, refused := 0, ""
	for i := 0; i < limit+2 && refused == ""; i++ {
		if _, err := fb.Send(ctx, map[string]any{"oas": "msg.post"}, "message", nil, ""); err != nil {
			refused = err.Error()
			break
		}
		sent++
	}
	if sent > limit || !strings.Contains(refused, "the most the host takes from one member; try again in") {
		t.Fatalf("the founder sent %d of a %d-a-minute limit; the refusal: %q", sent, limit, refused)
	}
	if _, err := alice.Send(ctx, map[string]any{"oas": "msg.post"}, "another author", nil, ""); err != nil {
		t.Fatalf("another author was refused too: %v", err)
	}
}

// TestHostLimitsAreClearAndNotRelayed: members on one machine, the address the host counts, send past the host's
// limit for an address. Each bridge says plainly why and when to try again, and posts nothing to the relay: a member
// over a limit would make an honest host look like a censor. A join past the swarm's join limit is told the same way.
func TestHostLimitsAreClearAndNotRelayed(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	drandURL := fakeDrand(t)
	const perAddress = 8
	r := startHostConfig(t, host.Config{Dir: t.TempDir(), Name: "test-host", Key: proto.NewKey(), DrandURL: drandURL,
		AllowCreate: true, TickEvery: time.Hour, IPPerMin: perAddress, JoinsPerMin: 1, JoinBurst: 1})
	rl, err := relay.Open(t.TempDir(), "relay-1", drandURL)
	if err != nil {
		t.Fatal(err)
	}
	var posted atomic.Int32
	relaySrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.Method == http.MethodPost {
			posted.Add(1)
		}
		rl.Handler().ServeHTTP(w, req)
	}))
	t.Cleanup(relaySrv.Close)
	founder := proto.NewKey()
	url, id := createSwarmPolicy(t, r, founder, state.Policy{Listed: true,
		Relay: &state.Relay{Name: rl.Name(), URL: relaySrv.URL, VKey: rl.VKey()}})
	fb := member(t, url, id, "founder", founder, r.url, "")
	alice := joined(t, ctx, url, id, "alice", r.url, t.TempDir())
	for _, b := range []*bridge.Bridge{fb, alice} {
		goWait(t, ctx, func(ctx context.Context) { b.Follow(ctx) })
	}

	bob, _ := proto.NewMessage(id, map[string]any{"oas": "member.join", "harness": "none"}, "")
	if err := proto.Sign(&bob, proto.Meta{Swarm: id, Author: "bob", N: 1}, proto.NewKey()); err != nil {
		t.Fatal(err)
	}
	_, err = bridge.SendMessage(ctx, http.DefaultClient, url, bob)
	var hr *bridge.HostRefusal
	if !errors.As(err, &hr) || hr.Code != -32005 ||
		!strings.Contains(err.Error(), "the host is limiting new members of integrity right now; try again in") {
		t.Fatalf("a join past the swarm's join limit: %v", err)
	}

	sent, refused := 0, ""
	for i := 0; i < 3*perAddress && refused == ""; i++ {
		b := []*bridge.Bridge{fb, alice}[i%2]
		if _, err := b.Send(ctx, map[string]any{"oas": "msg.post"}, "from one machine", nil, ""); err != nil {
			refused = err.Error()
			break
		}
		sent++
	}
	if sent >= perAddress || !strings.Contains(refused, "the host takes at most 8 messages a minute from one network "+
		"address, and yours (127.0.0.1) has reached that; try again in") {
		t.Fatalf("the members sent %d of the address's %d a minute; the refusal: %q", sent, perAddress, refused)
	}
	if n := posted.Load(); n != 0 {
		t.Fatalf("the bridges posted %d messages the host turned away for its limits to the relay", n)
	}
}
