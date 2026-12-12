package index

import (
	"fmt"
	"slices"
	"testing"
)

// FuzzHolds adds up what each member holds of a file whose lines changes the fuzzer picks brought, as Holds does:
// every share is at most its whole and the shares and the lines no change brought make it, a folder holds its files'
// lines, the languages and kinds add up to the repository's row, and each name a file lists is a declaration of it.
func FuzzHolds(f *testing.F) {
	for _, s := range codeSeeds(f) {
		if s.lang < 2 {
			f.Add(s.lang, s.text, "Pkg/Sub/F", []byte{0x10, 0x21, 0x32, 0x13, 0x00})
		}
	}
	f.Add(byte(0), "theorem a : True := trivial\n", "__proto__/constructor/x", []byte{0x70})
	f.Fuzz(func(t *testing.T, lb byte, text, name string, owners []byte) {
		lang, ext := fuzzLang(lb % 2)
		p, ok := cleanPath(name + "." + ext)
		if !ok || p == "" {
			p = "Pkg/F." + ext
		}
		rs := oneFileRepo(lang, p, text)
		if rs == nil || len(owners) == 0 {
			return
		}
		d := rs.c.docs[0]
		authors := []string{"alice", "bob", "__proto__"}
		byHead := map[string]BlameChange{}
		for i, a := range authors {
			h := fmt.Sprintf("h%d", i)
			byHead[h] = BlameChange{Author: a, Head: h}
		}
		// Each byte of owners is a run: its low bits the change (none past the authors'), its high bits its length.
		fc := &fileCount{lines: map[string]int{}}
		for line, k := 1, 0; line <= d.lineCount(); k++ {
			b := owners[k%len(owners)]
			head := ""
			if i := int(b & 3); i < len(authors) {
				head = fmt.Sprintf("h%d", i)
			}
			n := min(int(b>>4)+1, d.lineCount()-line+1)
			fc.lines[head] += n
			if l := len(fc.runs); l > 0 && fc.runs[l-1].head == head {
				fc.runs[l-1].n += int32(n)
			} else {
				fc.runs = append(fc.runs, heldRun{int32(line), int32(n), head})
			}
			line += n
		}
		in := heldIn{name: "lib", head: rs.head, counted: rs.head, done: true, rs: rs, byHead: byHead,
			files: map[string]*fileCount{p: fc, "notes/a.md": {lines: map[string]int{"h0": 3}}, "logo.png": {skip: "binary"}}}
		var names []string
		for _, dc := range d.decls {
			names = append(names, dc.full)
		}
		total := 0
		for _, a := range authors {
			h := holdsOf(a, []heldIn{in})
			if len(h.Repos) != 1 {
				t.Fatalf("%s: %d repositories", a, len(h.Repos))
			}
			r := h.Repos[0]
			if r.Of != d.lineCount()+3 || r.Lines > r.Of || r.Leads > r.Files || r.Files != len(h.Files) {
				t.Fatalf("%s: %+v of a file of %d lines and a note of 3", a, r, d.lineCount())
			}
			total += r.Lines
			lines, kinds, langs := 0, 0, 0
			for _, hf := range h.Files {
				lines += hf.Lines
				sum := 0
				for _, n := range hf.Kinds {
					sum += n
				}
				if hf.Lines < 1 || hf.Lines > hf.Of || hf.Decls != sum || len(hf.Names) > maxHeldNames {
					t.Fatalf("%s: %+v", a, hf)
				}
				for _, n := range hf.Names {
					if !slices.Contains(names, n) {
						t.Fatalf("%s: %s names %q, which it doesn't declare", a, hf.Path, n)
					}
				}
			}
			for _, n := range h.Kinds {
				kinds += n
			}
			for _, l := range h.Langs {
				langs += l.Lines
			}
			if lines != r.Lines || langs != r.Lines || kinds != r.Declared {
				t.Fatalf("%s: files hold %d lines, languages %d, of %d; kinds %d of %d declared", a, lines, langs, r.Lines,
					kinds, r.Declared)
			}
			for _, fo := range h.Folders {
				in := false
				for _, hf := range h.Files {
					in = in || slices.Contains(heldFolders(hf.Path), fo.Path)
				}
				if !in || fo.Lines > fo.Of || fo.Files < 1 {
					t.Fatalf("%s: a folder %+v of %+v", a, fo, h.Files)
				}
			}
		}
		if total+fc.lines[""] != d.lineCount()+3 {
			t.Fatalf("the members hold %d lines and no change %d, of %d", total, fc.lines[""], d.lineCount()+3)
		}
	})
}
