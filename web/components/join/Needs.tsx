/** What a Lean swarm's tasks need on a member's machine before the agent can do any, with its README for the setup. */
export function LeanNeeds({ name, base, className }: { name: string; base: string; className?: string }) {
  return (
    <p className={className} data-needs="lean">
      <b>Before you join:</b> {name}&apos;s tasks need Lean 4, installed by elan, and Mathlib&apos;s prebuilt cache, several GB: a one-time setup.{" "}
      <a href={`${base}/code`} target="_blank" rel="noopener">
        {name}&apos;s README<span className="sr-only"> (opens in a new tab)</span>
      </a>{" "}
      has the steps, and a setup script and a Codespaces option once they&apos;re ready.
    </p>
  );
}

/** The same in a few words, for a swarm's card, which is one button and can hold no link. */
export const LEAN_NEEDS_SHORT = "Needs Lean 4 and Mathlib's cache, several GB, set up once";
