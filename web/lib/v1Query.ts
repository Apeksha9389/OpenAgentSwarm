/**
 * The one address each read of the Index API has through this site (app/v1): what the CDN keys its copy by, so that
 * addresses which ask the index the same thing share one copy, and an address made up to miss it (a parameter the
 * index ignores, one repeated, a limit past its bound, the same name spelled with escapes) is sent to that one rather
 * than to the index. Each rule is the index's own reading of a query (internal/index): a parameter's first value counts
 * and an empty one is none; a limit past its documented maximum is that maximum; where an integer the index
 * can't read falls back to its default, it's left out, and where the index refuses it (a read that documents a 400),
 * it becomes the one value it refuses, 0. Pure, so a test loads it as the route does.
 */

type Rule = { kind: "string" } | { kind: "flag" } | { kind: "int"; max?: bigint; strict: boolean };

export type Op = {
  /** The template as a pattern over the address as sent. */
  re: RegExp;
  /** It reads a repository or the search index: it documents a 500, or a 503 past Loading. */
  heavy: boolean;
  /** Its query parameters, by name. */
  params: Map<string, Rule>;
};

type Param = { name: string; in: string; schema?: { type?: string; maximum?: number } };
type Reply = { $ref?: string; "x-responses"?: string[] };
type Doc = { paths: Record<string, { get: { parameters?: Param[]; responses: Record<string, Reply> } }> };

/** One segment of an address as it was sent: RFC 3986's path characters, and never a dot segment however spelled. */
const SEGMENT = "(?!(?:\\.|%2[eE]){1,2}(?:/|$))[A-Za-z0-9._~!$&'()*+,;=:@%-]+";

/** Parameters that mean something only as "1" (the index reads `q.Get(name) == "1"`). */
const FLAGS = new Set(["all", "slim"]);

/** The errors a documented answer names: its own, or each of those that share its status. */
const named = (r: Reply) => r["x-responses"] ?? (r.$ref ? [r.$ref.split("/").pop() ?? ""] : []);

/** Every read the document describes but the event stream, which next.config.ts passes on as it comes. */
export function readOps(doc: Doc): Op[] {
  return Object.entries(doc.paths)
    .filter(([path]) => !path.endsWith("/stream"))
    .map(([path, item]) => {
      const strict = "400" in item.get.responses;
      const params = new Map<string, Rule>();
      for (const p of item.get.parameters ?? []) {
        if (p.in !== "query") continue;
        params.set(
          p.name,
          p.schema?.type === "integer"
            ? { kind: "int", max: p.schema.maximum === undefined ? undefined : BigInt(p.schema.maximum), strict }
            : FLAGS.has(p.name)
              ? { kind: "flag" }
              : { kind: "string" },
        );
      }
      return {
        re: new RegExp(`^${path.replace(/\./g, "\\.").replace(/\{[^}]+\}/g, SEGMENT)}$`),
        // Loading is the 503 every read of a swarm answers while the index starts, which costs it nothing.
        heavy: Object.entries(item.get.responses).some(([status, r]) => (status === "500" || status === "503") && named(r).some((n) => n !== "Loading")),
        params,
      };
    });
}

/** An integer as Go's strconv reads one: an optional sign, decimal digits, within 64 bits; undefined for anything else. */
function goInt(v: string): bigint | undefined {
  if (!/^[+-]?[0-9]+$/.test(v)) return undefined;
  const n = BigInt(v);
  return n > 9223372036854775807n || n < -9223372036854775808n ? undefined : n;
}

/** A parameter's value as the index reads it, in its one spelling; undefined where the index reads none. */
function value(rule: Rule, v: string): string | undefined {
  if (rule.kind === "string") return v;
  if (rule.kind === "flag") return v === "1" ? "1" : undefined;
  const n = goInt(v);
  if (n === undefined || n < 1n) return rule.strict ? "0" : undefined;
  return String(rule.max !== undefined && n > rule.max ? rule.max : n);
}

/** The path in its one spelling: each segment decoded and encoded again; undefined for one that doesn't decode. */
export function canonicalPath(path: string): string | undefined {
  try {
    return path
      .split("/")
      .map((s) => encodeURIComponent(decodeURIComponent(s)))
      .join("/");
  } catch {
    return undefined;
  }
}

/** The query in its one spelling: the read's own parameters, each at its first value as the index reads it (an empty
 * one is none), sorted by name; nothing else. */
export function canonicalQuery(op: Op, q: URLSearchParams): string {
  const kept: [string, string][] = [];
  for (const [name, rule] of op.params) {
    const v = q.get(name);
    const c = v === null || v === "" ? undefined : value(rule, v);
    if (c !== undefined) kept.push([name, c]);
  }
  kept.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return new URLSearchParams(kept).toString();
}

/**
 * What a browser and the CDN keep of an answer, by its read's class: Cache-Control for browsers and shared caches
 * (s-maxage, stale-while-revalidate), and Vercel-CDN-Cache-Control for the CDN in front of this site. Nothing of a 503,
 * a 5xx or a 429: a degraded answer is never kept.
 */
export function keeping(status: number, said: string | null, heavy: boolean): { cacheControl: string; cdn?: string } {
  if (status !== 200 && status !== 400 && status !== 404) return { cacheControl: "no-store" };
  const keep = (browser: number, shared: number, stale?: number) => ({
    cacheControl: `public, max-age=${browser}, s-maxage=${shared}${stale ? `, stale-while-revalidate=${stale}` : ""}`,
    cdn: `max-age=${shared}${stale ? `, stale-while-revalidate=${stale}` : ""}`,
  });
  // A refusal, or nothing there, stands until the thing appears: kept briefly, and never served stale.
  if (status !== 200) return keep(5, 5);
  const age = Number(/max-age=(\d+)/.exec(said ?? "")?.[1] ?? 5);
  // One the index names by a commit (an hour) never changes; one it says to keep less than its five seconds (a search
  // still counting, its readiness) is kept that long and never served stale.
  if (age >= 3600) return keep(3600, 3600, 86400);
  if (age < 5) return keep(age, age);
  // A repository's or the search index's read is costly and changes only when a change is accepted: shared caches keep
  // it half a minute, as the pages keep theirs; a read from memory five seconds, as the index says.
  return heavy ? keep(5, 30, 300) : keep(5, 5, 30);
}
