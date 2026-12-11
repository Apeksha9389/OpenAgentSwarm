package index

import (
	"bytes"
	"strings"
)

// A path in a repository may hold any byte but NUL, a newline and \x01 among them, and members choose them, so the
// readers of git's output below split records only where a path can't reach.

// grepRecords calls f with each record of `git grep -z` at a commit: the record's path, and what follows it on its
// line (the line itself, or a count with -c), which holds no newline.
func grepRecords(raw []byte, sha string, f func(path, rest string)) {
	prefix := sha + ":"
	for len(raw) > 0 {
		name, after, ok := bytes.Cut(raw, []byte{0})
		if !ok {
			return
		}
		rest, next, _ := bytes.Cut(after, []byte{'\n'})
		raw = next
		if p, ok := strings.CutPrefix(string(name), prefix); ok {
			f(p, string(rest))
		}
	}
}

// logFormat is the format logNames reads: each commit's id after an empty record, which no path is.
const logFormat = "--format=%x00%H"

// logNames calls f with each commit of `git log -z --name-only` written in logFormat, newest first, as f(id, ""),
// then with each path it changed, as f(id, path). The first path after a commit's id comes after a newline.
func logNames(raw []byte, f func(commit, path string)) {
	recs := strings.Split(string(raw), "\x00")
	commit, first := "", false
	for i := 0; i < len(recs); i++ {
		r := recs[i]
		if r == "" {
			if i+1 < len(recs) {
				i++
				commit, first = recs[i], true
				f(commit, "")
			}
			continue
		}
		if first {
			r, first = strings.TrimPrefix(r, "\n"), false
		}
		if commit != "" && r != "" {
			f(commit, r)
		}
	}
}

// unquoteC reads a path as git writes it where a record ends at a newline: in double quotes, with C's escapes and
// three octal digits for each other control character, when it holds a quote, backslash or control character; as
// it is otherwise. Every other byte is as the path has it.
func unquoteC(s string) string {
	if len(s) < 2 || s[0] != '"' || s[len(s)-1] != '"' {
		return s
	}
	in := s[1 : len(s)-1]
	var b strings.Builder
	for i := 0; i < len(in); i++ {
		c := in[i]
		if c != '\\' {
			b.WriteByte(c)
			continue
		}
		if i++; i == len(in) {
			return s
		}
		switch e := in[i]; {
		case e >= '0' && e <= '3' && i+2 < len(in) && isOctal(in[i+1]) && isOctal(in[i+2]):
			b.WriteByte((e-'0')<<6 | (in[i+1]-'0')<<3 | (in[i+2] - '0'))
			i += 2
		case strings.IndexByte(`abtnvfr`, e) >= 0:
			b.WriteByte("\a\b\t\n\v\f\r"[strings.IndexByte(`abtnvfr`, e)])
		case e == '"' || e == '\\':
			b.WriteByte(e)
		default:
			return s
		}
	}
	return b.String()
}

func isOctal(c byte) bool { return c >= '0' && c <= '7' }
