package index

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"unicode"
	"unicode/utf8"

	"github.com/earakely-scale/OpenAgentSwarm/internal/state"
)

// erdosSeeds are small files of the erdos swarm's repository (Apache-2.0, testdata/erdos/NOTICE), by language: what
// the fuzz targets start from beside the tests' own fixtures.
func erdosSeeds(t testing.TB) map[string][]string {
	out := map[string][]string{}
	list, err := os.ReadDir(filepath.Join("testdata", "erdos"))
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range list {
		lang := langOf(e.Name())
		if lang != "lean" && lang != "python" {
			continue
		}
		raw, err := os.ReadFile(filepath.Join("testdata", "erdos", e.Name()))
		if err != nil {
			t.Fatal(err)
		}
		out[lang] = append(out[lang], string(raw))
	}
	return out
}

// fuzzLangs are the languages a fuzzed file is read in, by a byte of the input.
var fuzzLangs = []struct{ lang, ext string }{{"lean", "lean"}, {"python", "py"}, {"markdown", "md"}, {"text", "txt"}}

func fuzzLang(b byte) (string, string) {
	l := fuzzLangs[int(b)%len(fuzzLangs)]
	return l.lang, l.ext
}

// oneFileRepo is a repository of one file, read as the search reads a repository, or nil for a file it reads as
// binary.
func oneFileRepo(lang, path, text string) *repoSearch {
	d := textDoc([]byte(text), false)
	if d == nil {
		return nil
	}
	d.lang, d.repo, d.path = lang, "lib", path
	d.decls, d.scopes = outline(lang, d.text, d.starts)
	rs := &repoSearch{name: "lib", head: "h", c: buildCorpus([]*sdoc{d})}
	rs.defs = defsOf(rs.c.docs)
	rs.buildIntel()
	return rs
}

// FuzzParseQuery reads any query as both searches do: at most maxTerms terms, each folded, valid, free of control
// characters and given once, and its name-like runs the tokens of its text.
func FuzzParseQuery(f *testing.F) {
	for _, q := range []string{"", "sidon", `"card le" h`, "Erdos30.card_le_h", "\xff\xfe a\x00b \"unclosed phrase",
		strings.Repeat("é", 500), strings.Repeat("w ", 30), "#card_le, \"h\"", "İstanbul STRASSE straße", "ﬃ Ǆ ǅ",
		"constructor __proto__", "a　b c", ".*+?[](){}|^$", "😀 ⟨x⟩ ℕ → x₁"} {
		f.Add(q)
	}
	f.Fuzz(func(t *testing.T, q string) {
		terms := parseQuery(q)
		if len(terms) > maxTerms {
			t.Fatalf("%d terms", len(terms))
		}
		seen := map[string]bool{}
		for _, tm := range terms {
			if tm.text == "" || !utf8.ValidString(tm.text) || seen[tm.text] || len(tm.text) > 4*maxQuery {
				t.Fatalf("term %q", tm.text)
			}
			if strings.IndexFunc(tm.text, unicode.IsControl) >= 0 {
				t.Fatalf("term %q holds a control character", tm.text)
			}
			seen[tm.text] = true
			var runs []string
			tokens([]byte(tm.text), func(tok []byte) { runs = append(runs, string(tok)) })
			if !slices.Equal(runs, tm.runs) {
				t.Fatalf("term %q runs %q, its tokens %q", tm.text, tm.runs, runs)
			}
		}
		names := nameTerms(q)
		if len(names) > maxTerms {
			t.Fatalf("%d name terms", len(names))
		}
		seen = map[string]bool{}
		for _, n := range names {
			if n.text == "" || !utf8.ValidString(n.text) || seen[n.text] || len(n.parts) > maxNameParts {
				t.Fatalf("name term %+v", n)
			}
			seen[n.text] = true
			for _, p := range n.parts {
				if p == "" || !strings.Contains(n.text, p) {
					t.Fatalf("name term %q has part %q", n.text, p)
				}
			}
		}
	})
}

// checkRanges checks ranges into shown, in UTF-16 code units: each within it, non-empty, in order and apart, and,
// when needles are given, each folding to text that holds one of them, as the snippet a browser highlights.
func checkRanges(t *testing.T, what, shown string, ranges [][]int, needles []string) {
	t.Helper()
	n := utf16Len(shown)
	last := -1
	for _, r := range ranges {
		if len(r) != 2 || r[0] < 0 || r[0] >= r[1] || r[1] > n || r[0] <= last {
			t.Fatalf("%s: ranges %v of %q, %d units long", what, ranges, shown, n)
		}
		last = r[1]
		if len(needles) == 0 {
			continue
		}
		got := foldString(utf16Slice(shown, r[0], r[1]))
		if !slices.ContainsFunc(needles, func(n string) bool { return strings.Contains(got, n) }) {
			t.Fatalf("%s: range %v of %q holds %q, which none of %q matches", what, r, shown, got, needles)
		}
	}
}

// FuzzSearchHits searches a file for a query as Search does, by its code and its declarations' names, and its text as
// a task's and a post's: every hit's snippets, title and names highlight where a term matches, within the text shown.
func FuzzSearchHits(f *testing.F) {
	seeds := erdosSeeds(f)
	for _, c := range []struct {
		lang byte
		text string
		q    string
	}{
		{0, namesLean["ErdosSwarm/Erdos30.lean"], "card_le"},
		{0, namesLean["ErdosSwarm/Other.lean"], "card le_h ⱥcard"},
		{1, namesLean["tools/check.py"], "card_le inner"},
		{2, "# Erdős ERDŐS\nStraße and İstanbul\n", "erdos strasse"},
		{3, "ßxß æble Ĳssel œuvre", "sx ae ij oe"},
		{0, "theorem «a b» : True := trivial\n#check «a b»\n", "«a b»"},
		{0, seeds["lean"][0], "tent_sum_le kernel"},
		{1, seeds["python"][0], "def verify"},
	} {
		f.Add(c.lang, c.text, c.q)
	}
	f.Fuzz(func(t *testing.T, lb byte, text, q string) {
		lang, ext := fuzzLang(lb)
		path := "dir/Ⱥ ß " + strings.ReplaceAll(q[:min(len(q), 20)], "/", "_") + "." + ext
		if _, ok := cleanPath(path); !ok {
			path = "dir/f." + ext
		}
		rs := oneFileRepo(lang, path, text)
		if rs == nil {
			return
		}
		terms := parseQuery(q)
		var texts []string
		for _, tm := range terms {
			texts = append(texts, tm.text)
		}
		ctx := context.Background()
		var fl folded
		for _, m := range rankCode(ctx, rs, terms, "", map[string]bool{"lean": true}) {
			h := m.hit("code", terms, &state.State{}, nil, &fl)
			checkRanges(t, "path", h.Path, h.PathRanges, texts)
			for _, sn := range h.Snippets {
				if sn.Line < 1 || sn.Line+len(sn.Lines)-1 > m.doc.lineCount() {
					t.Fatalf("snippet at line %d of %d lines, %d long", sn.Line, m.doc.lineCount(), len(sn.Lines))
				}
				for _, l := range sn.Lines {
					if len(l.Text) > maxLineShown+16 {
						t.Fatalf("a line shown is %d bytes", len(l.Text))
					}
					if len(m.names) == 0 {
						checkRanges(t, "snippet", l.Text, l.Ranges, texts)
					} else {
						checkRanges(t, "snippet", l.Text, l.Ranges, nil)
					}
				}
			}
		}
		nts := nameTerms(q)
		var parts []string
		for _, nt := range nts {
			parts = append(parts, nt.text)
			parts = append(parts, nt.parts...)
		}
		for _, m := range rankNames(ctx, rs, nts, "", "", nil) {
			h := m.hit()
			if h.Symbol == nil {
				t.Fatalf("a declaration hit without its symbol: %+v", h)
			}
			checkRanges(t, "full name", h.Symbol.Full, h.FullRanges, parts)
		}
		var fold folded
		_, count, top := rs.c.docs[0].scan(terms, &fold)
		if count > len(terms)*maxOccur || len(top) > maxAnchors {
			t.Fatalf("%d matches, %d anchors", count, len(top))
		}

		// The text as a task's and a post's, as the log's JSON gives them: valid UTF-8.
		tx := strings.ToValidUTF8(text, "\uFFFD")
		st := &state.State{SwarmID: "oas1x", Tasks: map[string]*state.Task{"t-1": {ID: "t-1", Title: clip(tx, 200), Body: tx,
			Criteria: tx, Status: "open"}}}
		ti := buildText(1, st, []*postDocText{{text: tx, post: postDoc{index: 5, kind: "msg.post", task: "t-1"}}})
		for kind, ms := range map[string][]docMatch{"tasks": rankTasks(ctx, ti.tasks, st, terms),
			"talk": rankTalk(ctx, ti.talk, st, terms)} {
			for _, m := range ms {
				h := m.hit(kind, terms, st, nil, &fl)
				checkRanges(t, kind+" title", h.Title, h.TitleRanges, texts)
				for _, sn := range h.Snippets {
					for _, l := range sn.Lines {
						checkRanges(t, kind, l.Text, l.Ranges, texts)
					}
				}
			}
		}
	})
}

// FuzzFold folds any text and maps every place a needle matches the fold back to whole characters of the original.
func FuzzFold(f *testing.F) {
	for _, s := range []string{"Erdős ERDŐS Straße İstanbul", "ßxß", "æ Æ œ Œ Ĳ ĳ ŉ", "ⱥⱥ Ⱥ x", "\xff\xfe\xc3", "K ſ ı",
		"plain ascii and ℕ → ⟨x⟩"} {
		f.Add(s, "s")
	}
	f.Fuzz(func(t *testing.T, s, needle string) {
		var fl folded
		fl.fold(s)
		if !utf8.Valid(fl.b) {
			t.Fatalf("fold of %q is not UTF-8: %q", s, fl.b)
		}
		n := foldString(needle)
		if n == "" {
			return
		}
		// Where characters start, a byte that isn't UTF-8 one of its own.
		starts := map[int]bool{len(s): true}
		for i := range s {
			starts[i] = true
		}
		for i := 0; i <= len(fl.b); {
			k := strings.Index(string(fl.b[i:]), n)
			if k < 0 {
				break
			}
			oi, oj := fl.orig(s, i+k, i+k+len(n))
			if oi < 0 || oi > oj || oj > len(s) || !starts[oi] || !starts[oj] {
				t.Fatalf("%q in the fold of %q at %d maps to [%d, %d)", n, s, i+k, oi, oj)
			}
			if got := foldString(s[oi:oj]); !strings.Contains(got, n) {
				t.Fatalf("%q in the fold of %q maps to %q, which folds to %q", n, s, s[oi:oj], got)
			}
			i += k + 1
		}
	})
}
