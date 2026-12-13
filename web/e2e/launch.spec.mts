import AxeBuilder from "@axe-core/playwright";
import { createHash } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { check } from "./checks.mts";
import { HOST } from "./fake-index.mjs";
import { LAUNCH } from "./fake-launch.mjs";
import { SWARMS } from "./pages.mts";

/**
 * Launch day (run.mjs's launch mode): on newborn three newcomers joined, said something and created a task, and the site
 * is built and runs with a hide list that hides an established member there (its words, its task and its name), one of
 * the founder's messages by index, and a whole swarm, hideaway (e2e/fake-launch.mjs). Each says a word of its own.
 *
 * The pages across swarms (home, its feed, this week, the directory, search across swarms) show only established
 * members' words, titles and names, the home feed says so and counts the newcomers; a swarm's own pages show its
 * newcomers' words. What the list hides is in no page, card, feed or answer, flight data included: in its swarm's pages
 * it reads as hidden, across swarms it isn't there, and a hidden thing's own address says it was hidden, out of search.
 */
const W = LAUNCH.words;
const enc = encodeURIComponent;
const newborn = `/s/${HOST}/newborn`;
const hideaway = `/s/${HOST}/hideaway`;
const NEWBORN = SWARMS.find((s) => s.handle === "newborn")!.id;
const HIDEAWAY = LAUNCH.hiddenSwarmId;
const standIn = `hidden-${createHash("sha256").update(LAUNCH.hiddenMember).digest("hex").slice(0, 6)}`;
const today = new Date(process.env.FAKE_INDEX_NOW ?? Date.now()).toISOString().slice(0, 10);

/** What the hide list hides: no answer of the site holds any of it. */
const HIDDEN = [LAUNCH.hiddenMember, W.hidden, W.hiddenTitle, W.hiddenEntry, W.hiddenSwarm];
/** A newcomer's words, task title and name: no page across swarms holds any of them. */
const NEWCOMER = [...LAUNCH.newcomers, W.newcomer, W.newcomerTitle];
/** What a swarm's own pages show where something is hidden. */
const STUB = /Hidden by the directory(&#x27;|')s operator/;

async function read(request: APIRequestContext, path: string, status = 200) {
  const res = await request.get(path, { timeout: 60_000 });
  expect(res.status(), `${path} answered`).toBe(status);
  return { body: await res.text(), headers: res.headers() };
}

const holds = (body: string, words: string[]) => words.filter((w) => body.includes(w) || body.includes(enc(w)));

const ACROSS = ["/", "/swarms", "/this-week", "/play", "/join", "/api/live", "/api/events", "/api/galaxy", `/api/across/timeline?swarm=${NEWBORN}`];

test("pages across swarms show established members' words and count newer members' activity", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "what a page holds is the same at every size");
  for (const path of ACROSS) {
    const { body } = await read(request, path);
    expect(holds(body, [...NEWCOMER, ...HIDDEN]), `${path} holds none of a newcomer's or a hidden member's words, titles and names`).toEqual([]);
  }
  // React parts adjacent text with empty comments.
  const home = (await read(request, "/")).body.replaceAll("<!-- -->", "");
  expect(home, "the home feed shows an established member's words").toContain(W.established);
  expect(home, "the home feed says what it shows").toContain("as its established members act");
  expect(home, "the home feed counts the newcomers").toMatch(/3 new members<\/b> joined, and logged 2 entries\./);
  expect((await read(request, "/api/live")).body, "the feed across swarms shows an established member's words").toContain(W.established);

  const across = await request.get(`/api/find?q=${enc("NWX7Q")}&kind=talk`);
  expect(holds(await across.text(), NEWCOMER), "search across swarms finds no newcomer's words").toEqual([]);
  const inside = await request.get(`/api/find?in=${enc(`${HOST}/newborn`)}&q=${enc("NWX7Q")}&kind=talk`);
  expect(await inside.text(), "a swarm's own search finds its newcomers' words").toContain("NWX7Q");
  const palette = await request.get(`/api/search?q=${enc("NTX7Q")}`);
  expect(holds(await palette.text(), NEWCOMER), "the palette across swarms finds no newcomer's task").toEqual([]);
  const paletteIn = await request.get(`/api/search?q=${enc("NTX7Q")}&in=${enc(`${HOST}/newborn`)}`);
  expect(await paletteIn.text(), "the palette inside the swarm finds its newcomer's task").toContain(W.newcomerTitle);
});

test("a swarm's own pages show its newcomers' words, names and tasks", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "what a page holds is the same at every size");
  expect((await read(request, `${newborn}/talk`)).body).toContain(W.newcomer);
  expect((await read(request, `${newborn}/tasks`)).body).toContain(W.newcomerTitle);
  expect((await read(request, `${newborn}/agents/${LAUNCH.newcomers[0]}`)).body).toContain(LAUNCH.newcomers[0]);
});

const SWARM_PAGES = ["", "/talk", "/tasks", `/tasks/${LAUNCH.hiddenTask}`, "/agents", "/history", "/days", `/days/${today}`, "/today", "/weeks", "/network", "/governance", "/integrity", "/progress", "/milestones", "/health", "/watch", "/log", "/feed.xml", "/opengraph-image"];
const ANSWERS = [
  `/embed/${HOST}/newborn`,
  `/api/live?swarm=${NEWBORN}`,
  "/sitemap.xml",
  "/sitemaps/site.xml",
  `/sitemaps/s/${HOST}/newborn/agents.xml`,
  `/sitemaps/s/${HOST}/newborn/tasks.xml`,
  "/v1/swarms",
  "/v1/events?limit=50",
  `/v1/lookup?host=${HOST}&handle=newborn`,
  `/v1/swarms/${NEWBORN}/discussion?all=1&limit=50`,
  `/v1/swarms/${NEWBORN}/activity?limit=50`,
  `/v1/swarms/${NEWBORN}/timeline`,
  `/v1/swarms/${NEWBORN}/members/founder`,
  `/api/find?in=${enc(`${HOST}/newborn`)}&q=${enc("SPX7Q")}&kind=talk`,
  `/api/find?q=${enc("STX7Q")}&kind=tasks`,
  `/api/search?q=${enc("STX7Q")}&in=${enc(`${HOST}/newborn`)}`,
];

test("what the hide list hides is in no page, card, feed or answer of the site", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "what a page holds is the same at every size");
  test.setTimeout(180_000);
  for (const path of [...ACROSS, ...SWARM_PAGES.map((p) => newborn + p), ...ANSWERS]) {
    const { body } = await read(request, path);
    expect(holds(body, HIDDEN), `${path} holds nothing the hide list hides`).toEqual([]);
  }
  for (const path of ["/", "/swarms", "/sitemap.xml", "/sitemaps/site.xml", "/v1/swarms", "/api/galaxy"])
    expect((await read(request, path)).body, `${path} lists no hidden swarm`).not.toContain(hideaway.slice(3));
  expect((await read(request, `/sitemaps/s/${HOST}/newborn/agents.xml`)).body, "the sitemap lists no hidden member's page").not.toContain(standIn);
  // In the swarm's own pages, the hidden member's words and the hidden entry read as hidden, its name as its stand-in.
  const talk = (await read(request, `${newborn}/talk`)).body;
  expect(talk).toMatch(STUB);
  expect(talk).toContain(standIn);
  expect((await read(request, `${newborn}/tasks/${LAUNCH.hiddenTask}`)).body, "the hidden member's task reads as hidden").toMatch(STUB);
  expect((await read(request, `/v1/swarms/${NEWBORN}/discussion?all=1&limit=50`)).body, "the hidden entry reads as hidden in the Index API").toMatch(STUB);
});

const SAYS_HIDDEN: [string, RegExp, number?][] = [
  [hideaway, /This swarm is hidden/],
  [`${hideaway}/tasks`, /This swarm is hidden/],
  [`/embed/${HOST}/hideaway`, STUB],
  [`${newborn}/agents/${LAUNCH.hiddenMember}`, /This agent is hidden/],
  [`${newborn}/agents/${standIn}`, /This agent is hidden/],
  [`${newborn}/agents/${LAUNCH.hiddenMember}/card`, /This agent is hidden/],
  [`/agents/${LAUNCH.hiddenMember}`, /This agent is hidden/],
  [`/embed/${HOST}/newborn/agents/${LAUNCH.hiddenMember}`, STUB],
  [`${newborn}/log/${LAUNCH.hiddenEntry}`, /This entry is hidden/],
];

test("a hidden swarm's, member's and entry's addresses say so and stay out of search", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "what a page holds is the same at every size");
  for (const [path, says] of SAYS_HIDDEN) {
    const { body, headers } = await read(request, path);
    expect(body, `${path} says it's hidden`).toMatch(says);
    expect(body, `${path} is kept out of search`).toMatch(/<meta name="robots" content="noindex/);
    expect(headers["x-robots-tag"], `${path} is kept out of search`).toBe("noindex");
    expect(holds(body, HIDDEN), `${path} holds nothing the hide list hides`).toEqual([]);
  }
  await read(request, `/sitemaps/s/${HOST}/hideaway/pages.xml`, 410);
  await read(request, `/v1/lookup?host=${HOST}&handle=hideaway`, 404);
  await read(request, `/v1/swarms/${HIDEAWAY}`, 404);
  await read(request, `/v1/swarms/${HIDEAWAY}/discussion`, 404);
});

test("the home page says what its feed shows, and its count of newer members reads right", async ({ page }) => {
  await check(page, "/", { name: "home on launch day", says: /3 new members joined, and logged 2 entries\. What they say shows on their own swarm.s pages\./ });
  await expect(page.locator(".feed")).toContainText(W.established);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.reload({ waitUntil: "load" });
    const r = await new AxeBuilder({ page }).include(".feed").analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.help}`), `the feed in ${scheme}`).toEqual([]);
  }
});

test("a hidden swarm's page and a swarm's talk with hidden words read right", async ({ page }) => {
  await check(page, hideaway, { name: "a hidden swarm", says: /This swarm is hidden/ });
  await check(page, `${newborn}/talk`, { name: "talk with hidden words", says: /Hidden by the directory.s operator/, lacks: new RegExp(HIDDEN.join("|")) });
});
