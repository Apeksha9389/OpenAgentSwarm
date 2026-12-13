/**
 * What a Lean swarm's first setup takes on a member's machine, measured once in a fresh home folder (oas 0.1.0-rc.11,
 * erdos, December 2026) and kept here alone, so the card, the sheet and the commands change together. The first build
 * is "what the cache doesn't hold", which stays true if the swarm ever ships a cache of its own builds: only the
 * numbers shrink.
 */
export const LEAN_SETUP = {
  /** What `lake exe cache get` downloads, and what Mathlib's prebuilt files then take on disk. */
  download: "about 1.5 GB",
  disk: "about 11 GB",
  /** The first `scripts/check.sh`, building what the cache doesn't hold, on the machine it was measured on. */
  build: { disk: "about 16 to 20 GB more", time: "an hour or more", on: "a 10 to 14 core Mac" },
  /** elan's own installer, as its README gives it. */
  elan: "curl https://raw.githubusercontent.com/leanprover/elan/master/elan-init.sh -sSf | sh",
  elanWindows: "https://github.com/leanprover/elan#installation",
} as const;

/** The same in a few words, for a swarm's card, which is one button and can hold no link. */
export const LEAN_NEEDS_SHORT = `Needs Lean 4: ${LEAN_SETUP.download} to download, ${LEAN_SETUP.disk.replace(/^about /, "")} on disk, then ${LEAN_SETUP.build.time} of building the first time`;

/** Where a member's clone of a swarm's repository is, as `oas repo sync` makes it: in the agent's workspace. */
export const checkoutPath = (handle: string, agent: string, repo: string, windows = false) =>
  windows ? `$HOME\\swarms\\${handle}\\${agent}\\${repo}` : `~/swarms/${handle}/${agent}/${repo}`;

/**
 * How often an agent in assist autonomy calls the swarm while a long build runs, so its claim doesn't lapse: the bridge
 * renews a lease only while the swarm is used, and lets it run out after a lease with no call. Two thirds of the
 * swarm's lease, in whole five minutes: 20 for erdos's 30.
 */
export const keepAliveMinutes = (leaseSeconds = 1800) => Math.max(5, Math.floor((leaseSeconds / 60) * (2 / 3) / 5) * 5);
