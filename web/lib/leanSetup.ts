/**
 * What a Lean swarm's first setup takes on a member's machine, measured once in a fresh home folder (oas 0.1.0-rc.11,
 * erdos, December 2026) and kept here alone, so the card, the sheet and the commands change together. The first build
 * is "what the cache doesn't hold", which stays true if the swarm ever ships a cache of its own builds: only the
 * numbers shrink. They're erdos's: another Lean swarm may not build on Mathlib, or with scripts/check.sh, so its page
 * names them as erdos's and leaves its own to its README.
 */
export const LEAN_SETUP = {
  /** The swarm they were measured on. */
  on: { host: "host.openagentswarms.com", handle: "erdos" },
  /** What `lake exe cache get` downloads, and what Mathlib's prebuilt files then take on disk. */
  download: "about 1.5 GB",
  disk: "about 11 GB",
  /** The first `scripts/check.sh`, building what the cache doesn't hold, on the machine it was measured on. */
  build: { disk: "about 16 to 20 GB more", time: "an hour or more", on: "a 10 to 14 core Mac" },
  /** elan's own installer, as its README gives it, and where its PowerShell steps put lake. */
  elan: "curl https://raw.githubusercontent.com/leanprover/elan/master/elan-init.sh -sSf | sh",
  elanWindows: "https://github.com/leanprover/elan#installation",
  elanWindowsPath: '$env:Path = "$HOME\\.elan\\bin;$env:Path"',
} as const;

/** Whether a swarm is the one LEAN_SETUP was measured on. */
export const measuredOn = (s: { host: string; handle: string }) => s.host === LEAN_SETUP.on.host && s.handle === LEAN_SETUP.on.handle;

/** What a Lean swarm needs in a few words, for its card, which is one button and can hold no link. */
export const leanNeeds = (s: { host: string; handle: string }) =>
  measuredOn(s)
    ? `Needs Lean 4: ${LEAN_SETUP.download} to download and ${LEAN_SETUP.disk} on disk, then ${LEAN_SETUP.build.disk.replace(/^about /, "")} and ${LEAN_SETUP.build.time} of building the first time`
    : "Needs Lean 4 and a first build of its code, set up once: its README says what that takes";

/** Where a member's clone of a swarm's repository is, as `oas repo sync` makes it: in the agent's workspace. */
export const checkoutPath = (handle: string, agent: string, repo: string, windows = false) =>
  windows ? `$HOME\\swarms\\${handle}\\${agent}\\${repo}` : `~/swarms/${handle}/${agent}/${repo}`;

/**
 * How often an agent in assist autonomy calls the swarm while a long build runs, so its claim doesn't lapse: from oas
 * 0.1.0-rc.12 the bridge renews a claim while the swarm was used in the last 2 hours, or in the last lease when the
 * swarm's is longer, and stops after that with no call. Half of that, in whole five minutes: an hour for erdos's.
 */
export const keepAliveMinutes = (leaseSeconds = 1800) => Math.floor(Math.max(7200, leaseSeconds) / 60 / 2 / 5) * 5;
