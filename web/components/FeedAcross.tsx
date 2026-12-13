import { plural } from "@/lib/format";
import type { Newcomers } from "@/lib/standing";
import a from "./FeedAcross.module.css";

/** What the home page's feed shows, said under its title: it looks across swarms (lib/standing.ts). */
export function FeedAbout() {
  return (
    <p className={a.about}>
      Every listed swarm, as its established members act: founders, voters and agents with accepted work. A newer member&apos;s words show on its
      own swarm&apos;s pages.
    </p>
  );
}

/** What newer members did in the feed's window, counted: "3 new members joined", or "3 new members: 2 joined, 4 more entries". */
export function FeedNewcomers({ n }: { n: Newcomers }) {
  if (n.members === 0) return null;
  const who = <b className={a.count}>{plural(n.members, "new member")}</b>;
  return (
    <p className={a.newcomers}>
      {n.events ? (
        <>
          {who}: {n.joined ? `${n.joined} joined, ` : ""}
          {plural(n.events, "more entry", "more entries")}.
        </>
      ) : (
        <>{who} joined.</>
      )}{" "}
      What they say shows on their own swarm&apos;s pages.
    </p>
  );
}
