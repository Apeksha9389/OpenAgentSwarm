import { expect, type Page as Tab } from "@playwright/test";
import { ARRIVAL } from "./fake-index.mjs";

const old = process.env.E2E_MODE === "old";
const wide = (p: Tab) => (p.viewportSize()?.width ?? 0) >= 1000;
const press = (p: Tab, name: string | RegExp) => {
  const b = p.getByRole("button", { name, exact: typeof name === "string" }).first();
  return wide(p) ? b.click() : b.tap();
};

/**
 * The name is checked once as the commands show, and the page asks nothing more until the visitor says they ran the
 * join command: then it watches, asking again and again.
 */
export async function checkedOnce(p: Tab) {
  let asked = 0;
  p.on("request", (r) => {
    if (r.url().includes("/api/arrival?")) asked++;
  });
  await expect(p.getByText(/^Free in newborn\./), "the name is checked").toBeVisible({ timeout: 15_000 });
  await expect(p.locator("[data-not-watching]"), "and the page says when it starts watching").toContainText("once you copy the join command");
  const first = asked;
  await p.waitForTimeout(9000);
  expect(asked, "nothing more is asked while the visitor hasn't run the command").toBe(first);
  await press(p, "I've run the join command");
  await expect(p.getByText("Watching newborn", { exact: true }), "then it watches").toBeVisible();
  await expect.poll(() => asked, { message: "and asks again and again", timeout: 20_000 }).toBeGreaterThan(first + 1);
}

/** The fake's newcomer joins a moment after the page first asks; the page sees it once the visitor says they ran it. */
export async function arrivesOnceRan(p: Tab) {
  await press(p, "I've run the join command");
  if (old) return;
  await expect(p.getByRole("heading", { name: `${ARRIVAL.id} joined ${ARRIVAL.swarm}` })).toBeVisible({ timeout: 30_000 });
}

/** A 429 from the site says it is busy and asks again when it says; never that the index isn't answering. */
export async function busyThenFree(p: Tab) {
  await expect(p.locator("main")).not.toContainText(/isn.t answering/);
  await p.unroute("**/api/arrival?*");
  await expect(p.getByText(/^Free in newborn\./), "it asks again when the site said, and gets its answer").toBeVisible({ timeout: 20_000 });
}

export async function busyArrival(p: Tab) {
  await p.route("**/api/arrival?*", (r) => r.fulfill({ status: 429, headers: { "Retry-After": "2", "Cache-Control": "no-store" }, json: { state: "busy", retry: 2 } }));
}

/** Letting the bridge wake the agent fills in 20 turns a day; cleared, the command has no daily limit. */
export async function twentyTurns(p: Tab) {
  await p.getByText("On its own", { exact: true }).click();
  const turns = p.getByRole("spinbutton");
  await expect(turns).toHaveValue("20");
  await expect(p.locator("main")).toContainText(/--autonomy work --turns-per-day 20/);
  await turns.fill("");
  await expect(p.locator("main")).toContainText(/--agent cx-e2e-turns --autonomy work(?! --turns)/);
  await expect(p.locator("main")).toContainText("no limit");
}

/** Every card says whether a newcomer can start now, and a Lean swarm's what its tasks need. */
export async function cardsSayNeeds(p: Tab) {
  const cards = p.locator("main ul li button[aria-pressed]");
  await expect(cards.filter({ hasText: "Needs Lean 4 and Mathlib's cache, several GB, set up once" }).first(), "a Lean swarm's card says what it needs").toBeVisible();
  await expect(cards.filter({ hasText: "No newcomer tasks open now: check back" }).first(), "one with no starter task open says to come back").toBeVisible();
  await expect(p.locator("main"), "no card offers a regular task to a newcomer").not.toContainText(/No starter tasks ·/);
}

/** /start's launch model, and its link to try it here, which takes the draft to step 3 on this machine. */
export async function tryFromTheTop(p: Tab) {
  await p.getByRole("link", { name: "Try it here" }).click();
  await expect(p.getByRole("radio", { name: /Just try it on this machine/ })).toBeChecked();
  await expect(p.getByRole("heading", { name: /Choose where it runs/ })).toBeFocused();
}

const LINK = `http://127.0.0.1:8080/s/otter-facts#oas1${"q".repeat(52)}`;

/**
 * The try on this machine, start to end: the host, the swarm and its starter task, the second agent joining by the
 * link create printed, the checks on 127.0.0.1, and the last step, which says it stays out of the directory and leads
 * to a real host.
 */
export async function triedHere(p: Tab) {
  const main = p.locator("main");
  await p.getByRole("button", { name: "Show the commands" }).click();
  await expect(p.getByRole("heading", { name: /Run it on this machine/ })).toBeFocused();
  await expect(main).toContainText("oas host --dir ./oas-host --url http://127.0.0.1:8080 --listen 127.0.0.1:8080");
  await expect(main).toContainText(/oas create --host http:\/\/127\.0\.0\.1:8080 --name otter-facts/);
  await expect(main).toContainText(/oas task-create --swarm otter-facts --starter/);
  await expect(main, "nothing elsewhere is named: no witness, no server's commands").not.toContainText(/--witness|sudo|Caddyfile/);
  const share = p.getByLabel("Paste the Share link oas create printed");
  await share.fill("http://127.0.0.1:8080/s/otter-facts#oas1zz; rm -rf ~");
  await expect(main).toContainText("That isn't the link oas create printed for otter-facts");
  await expect(main).not.toContainText("oas join");
  await share.fill(`Share: '${LINK}'`);
  await expect(main).toContainText(`oas join '${LINK}' --harness codex --agent cx-newcomer`);
  await expect(main).toContainText(/oas harness claude-code --agent founder --apply[\s\S]{0,8}oas harness codex --agent cx-newcomer --apply/);
  await expect(p.locator("[data-untools]"), "a visitor already in a swarm is told the harness holds one swarm's tools").toContainText("Claude Code won't add them over another swarm's");
  await expect(main, "and how to take those away first").toContainText(/claude mcp remove --scope user swarm[\s\S]{0,8}codex mcp remove swarm/);
  await expect(main).toContainText("Check the otter-facts swarm and claim a starter task; if none is open, stop and tell me.");
  await p.getByRole("button", { name: "I've tried it: check it" }).click();
  await expect(main).toContainText("curl -fsS http://127.0.0.1:8080/s/otter-facts/checkpoint");
  await expect(main, "the checks run here, where the host answers").toContainText("Run these on this machine");
  await expect(main, "no registry reads a host on this machine").not.toContainText(/read what anyone can|catalog the registry reads/);
  await expect(main, "oas doctor names both agents and the isolation warning").toContainText(/otter-facts\/founder and otter-facts\/cx-newcomer[\s\S]*under isolation/);
  await p.getByRole("button", { name: /^It answers/ }).click();
  await expect(p.getByRole("heading", { name: /Take it to a real host/ })).toBeFocused();
  await expect(main).toContainText(/won.t appear here[\s\S]*pull request to the public registry, which the maintainer\s+reviews the same day/);
  await expect(main, "stopping it stops this swarm's bridges only").toContainText(/oas stop --swarm otter-facts --agent founder\s+and\s+oas stop --swarm otter-facts --agent cx-newcomer/);
  await expect(main).not.toContainText("--all");
  await expect(main, "and trying again says what create refuses").toContainText(/oas leave --purge --swarm otter-facts --agent founder/);
  await p.getByRole("button", { name: "Run it on a real host" }).click();
  await expect(p.getByRole("radio", { name: "A new host on your server" })).toBeChecked();
  await expect(p.getByLabel("The address members will reach it at")).toBeVisible();
}

/** The docs' way in to try it on this machine opens /start there. */
export async function docsTry(p: Tab) {
  await p.getByRole("link", { name: /^Try it on your machine/ }).click();
  await expect(p).toHaveURL(/\/start#/);
  await expect(p.getByRole("radio", { name: /Just try it on this machine/ })).toBeChecked({ timeout: 15_000 });
}

/** A Lean swarm's Join sheet says what its tasks need before anything else. */
export async function sheetNeeds(p: Tab) {
  await press(p, "Join this swarm");
  const sheet = p.getByRole("dialog");
  await expect(sheet.locator("[data-needs='lean']").first()).toContainText("Needs Lean 4 and Mathlib's cache, several GB, set up once: the commands below link its README");
}

/** On its own, the bridge may wake a newcomer for any open task: the page says so, and how to keep it to starter tasks. */
export async function workTakesAny(p: Tab) {
  await p.getByText("On its own", { exact: true }).click();
  await expect(p.locator("[data-work-takes]")).toContainText("It may take any open task, not only a starter task: to keep it to starter tasks, choose When you ask it.");
  await expect(p.locator("[data-no-starters]")).toBeVisible();
}

/**
 * A draft that had gone all the way for a server, tried on this machine from the home page: /start opens at step 3,
 * scrolled to and focused, and its commands come next, not a later step.
 */
export async function tryFromHome(p: Tab) {
  const link = p.getByRole("link", { name: "Try a swarm on your machine →" });
  await link.scrollIntoViewIfNeeded();
  await (wide(p) ? link.click() : link.tap());
  await expect(p.getByRole("radio", { name: /Just try it on this machine/ })).toBeChecked({ timeout: 15_000 });
  await expect(p.getByRole("heading", { name: /Choose where it runs/ })).toBeFocused();
  await press(p, "Show the commands");
  await expect(p.getByRole("heading", { name: /Run it on this machine/ })).toBeFocused();
  await expect(p.locator("main")).toContainText("oas host --dir ./oas-host --url http://127.0.0.1:8080 --listen 127.0.0.1:8080");
  await expect(p.getByRole("heading", { name: /Step 5 of 6: Check it yourself/ }), "the checks are still to come").toBeAttached();
  await expect(p.getByRole("heading", { name: /, done: Check it yourself/ })).toHaveCount(0);
}

/** The results' checker line in What it has shown names only what the check covers: the line above's verified count. */
export async function shownChecks(p: Tab) {
  if (old) return;
  const text = await p.locator("main").innerText();
  const num = (m: RegExpExecArray | null) => Number((m?.[1] ?? "").replace(/,/g, ""));
  const verified = num(/([\d,]+) results? (?:is|are) in the code it verified/.exec(text));
  const after = num(/([\d,]+) came after it/.exec(text));
  expect(verified, "the check line names what it verified").toBeGreaterThan(0);
  expect(after, "and what came after it").toBeGreaterThan(0);
  const said = await p.locator("[data-shown='checks']").innerText();
  const m = /([\d,]+) of these ([\d,]+) results are in code it verified, and the other ([\d,]+) rest on review alone/.exec(said);
  expect(m, "the box says how many the checker covers").not.toBeNull();
  expect(num(m), "the same count as the line above").toBe(verified);
  expect(num(/of these [\d,]+ results are in code it verified, and the other ([\d,]+)/.exec(said)), "the rest include those that came after it").toBeGreaterThanOrEqual(after);
}

/** What the results page says of itself, as a post and a description: the qualifier first, the post well under 280. */
export async function resultsSaid(p: Tab) {
  const href = await p.getByRole("link", { name: /^Post on X/ }).getAttribute("href");
  const text = new URL(href!).searchParams.get("text") ?? "";
  expect(text, "it names what the results are and claims nothing more").toMatch(/^[\d,]+ accepted results toward [\d,]+ Erdős problems in big\b[\s\S]{0,40}?, none claimed to solve an open problem: proofs checked in Lean, lemmas/);
  expect(text.length, "with its link, inside a post's 280 characters").toBeLessThanOrEqual(250);
  const description = await p.locator("meta[name='description']").getAttribute("content");
  expect(description, "a description keeps the qualifier").toContain("none claimed to solve an open problem");
}
