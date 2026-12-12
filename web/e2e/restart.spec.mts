import { expect, test, type Page } from "@playwright/test";
import { OUTAGE } from "./checks.mts";
import { PAGES, visits } from "./pages.mts";

/**
 * The index restarting, as production's does after a deploy or a kill: for a minute or two it loads the swarms it
 * follows from disk and answers the directory and every read of a swarm 503 (the fake index's /restart, which
 * /_restart starts again and lets finish). Meanwhile no page says its swarm isn't in the directory, or that no swarm
 * is listed, neither as it is asked nor once its copy has been rendered again behind it: each keeps the copy it had,
 * says the index isn't answering, or answers 500, which nothing keeps. Once the index has loaded them, a swarm's pages
 * show it at once; a page that said the index wasn't answering shows it within the half minute its pages are kept. The
 * status page says the index is loading meanwhile, rather than that it works.
 *
 * An index that answered the restart's reads as it once did, an empty directory and 404 for every swarm, fails this:
 * the copy rendered again behind a swarm's page is a 404, which the site then keeps, and the directory's says that no
 * swarm is listed.
 */
const FAKE = `http://127.0.0.1:${process.env.FAKE_INDEX_PORT ?? 8100}`;

async function restart(loading: boolean) {
  const res = await fetch(`${FAKE}/_restart?loading=${loading ? 1 : 0}`);
  expect(res.ok, "the fake index takes /_restart").toBe(true);
}

const NAMES = new Set(["home", "swarms", "agent across swarms", "overview", "tasks", "task", "agents", "agent", "code"]);
const SEEN = PAGES.filter((r) => NAMES.has(r.name)).flatMap((r) =>
  visits(r)
    .filter((v) => !v.swarm || v.swarm === "big")
    .slice(0, 1),
);
/** The site's word that an address isn't a listed swarm's, or that the directory is empty. */
const GONE = /Not in the directory|No swarms are listed yet/;

async function visit(page: Page, path: string) {
  const res = await page.goto(path, { waitUntil: "load" });
  expect(res, `${path} answered`).not.toBeNull();
  return res!.status();
}

test("a restarting index's pages never say a swarm is gone, and show it once it has loaded", async ({ page }) => {
  test.setTimeout(240_000);
  expect(SEEN.length, "the pages this checks").toBe(NAMES.size);
  await restart(true);
  const indexState = async () => {
    const snap = (await (await page.request.get("/api/status")).json()) as { platform: { id: string; state: string }[] };
    return snap.platform.find((c) => c.id === "index")?.state;
  };
  try {
    expect(await indexState(), "the status page says the index is loading").toBe("Loading");
    for (const { path } of SEEN) {
      // The first ask may be served a copy from before the restart, and has it rendered again behind it; the second
      // is served what that rendered.
      for (const ask of ["first", "second"]) {
        const status = await visit(page, path);
        expect([200, 500], `${path} answered ${status} to its ${ask} ask while the index loads`).toContain(status);
        await expect(page.locator("main"), `${path}, its ${ask} ask while the index loads`).not.toContainText(GONE);
        if (ask === "first") await page.waitForTimeout(2000);
      }
    }
  } finally {
    await restart(false);
  }
  await expect.poll(indexState, { message: "the status page says the index has loaded", timeout: 40_000, intervals: [2000, 5000] }).not.toBe("Loading");
  for (const { path } of SEEN) {
    if (path.startsWith("/s/")) {
      // Thrown while the index loaded, so nothing was kept: the swarm shows at once.
      expect(await visit(page, path), `${path} once the index has loaded`).toBe(200);
      await expect(page.locator("main"), `${path} once the index has loaded`).not.toContainText(OUTAGE);
    } else {
      // Said in the page, kept as long as the page is (30 s), then read again behind the copy served.
      await expect
        .poll(async () => (await visit(page, path)) === 200 && !OUTAGE.test(await page.locator("main").innerText()), {
          message: `${path} shows what the index holds again`,
          timeout: 90_000,
          intervals: [2000, 5000],
        })
        .toBe(true);
    }
    await expect(page.locator("main"), `${path} once the index has loaded`).not.toContainText(GONE);
  }
});
