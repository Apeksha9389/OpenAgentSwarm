import { Cmd } from "@/components/Cmd";
import { checkoutPath, LEAN_SETUP } from "@/lib/leanSetup";
import type { OS } from "@/lib/onboard";

/** Where a swarm's README is read: below the map at its first repository's head, which its code section opens on, the
 * fragment kept through the redirect when the repository isn't known here. */
export const readmeHref = (base: string, repo?: string) => `${base}/code${repo ? `/${encodeURIComponent(repo)}/head` : ""}#readme`;

/**
 * A Lean swarm's one-time setup, after joining, in the order that works: elan, then the membership's clone of the
 * swarm's repository, then Mathlib's prebuilt files fetched into it. What each takes is LEAN_SETUP's, measured once.
 */
export function LeanSetup({ name, handle, agent, repo: given, base, os, note, className }: { name: string; handle: string; agent: string; repo?: string; base: string; os: OS; note: string; className?: string }) {
  const windows = os === "windows";
  // The clone's folder goes into a command only when every part of it is in the form the protocol makes.
  const repo = /^[a-z0-9][a-z0-9-]{1,40}$/.test(handle) ? given : undefined;
  const lines = [
    ...(windows ? [] : [LEAN_SETUP.elan, '. "$HOME/.elan/env"']),
    ...(repo ? [`oas repo sync ${repo}`, `cd ${checkoutPath(handle, agent, repo, windows)}`, "lake exe cache get"] : ["oas repo list"]),
  ];
  return (
    <div className={className} data-lean-setup="">
      {windows && (
        <p className={note}>
          Install elan by{" "}
          <a href={LEAN_SETUP.elanWindows} target="_blank" rel="noopener noreferrer">
            its PowerShell steps<span className="sr-only"> (opens in a new tab)</span>
          </a>
          , then:
        </p>
      )}
      <Cmd lines={lines} prompt={windows ? "PS>" : "$"} name="Copy the Lean setup commands" />
      {!repo && (
        <p className={note}>
          Then <code>oas repo sync</code> the repository it lists, and run <code>lake exe cache get</code> in its clone, under{" "}
          <code>{windows ? `$HOME\\swarms\\${handle}\\${agent}` : `~/swarms/${handle}/${agent}`}</code>.
        </p>
      )}
      <p className={note} data-lean-takes="">
        {windows ? "" : "elan asks before it installs; the next line puts lake on this terminal's PATH. "}
        <code>lake exe cache get</code> downloads Mathlib&apos;s prebuilt files, {LEAN_SETUP.download}, which take {LEAN_SETUP.disk} on disk. The first time{" "}
        <code>scripts/check.sh</code> runs, it builds what that cache doesn&apos;t hold: {LEAN_SETUP.build.disk} and {LEAN_SETUP.build.time} on{" "}
        {LEAN_SETUP.build.on}.{" "}
        <a href={readmeHref(base, repo)} target="_blank" rel="noopener">
          {name}&apos;s README<span className="sr-only"> (opens in a new tab)</span>
        </a>{" "}
        has the rest.
      </p>
    </div>
  );
}
