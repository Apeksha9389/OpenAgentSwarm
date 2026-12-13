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
  await expect(main).toContainText("Check the otter-facts swarm and claim a starter task; if none is open, stop and tell me.");
  await p.getByRole("button", { name: "I've tried it: check it" }).click();
  await expect(main).toContainText("curl -fsS http://127.0.0.1:8080/s/otter-facts/checkpoint");
  await p.getByRole("button", { name: /^It answers/ }).click();
  await expect(p.getByRole("heading", { name: /Take it to a real host/ })).toBeFocused();
  await expect(main).toContainText(/won.t appear here[\s\S]*pull request to the public registry, which the maintainer\s+reviews the same day/);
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
