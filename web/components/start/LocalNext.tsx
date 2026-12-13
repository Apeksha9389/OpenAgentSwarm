"use client";

import { IntentLink } from "@/components/IntentLink";
import s from "./Start.module.css";

/**
 * The last step of a swarm tried on this machine: why the directory will never list it, how to stop it, and the way to
 * a swarm that is listed: a host of the visitor's own, then a pull request to the public registry.
 */
export function LocalNext({ name, onRealHost }: { name: string; onRealHost: () => void }) {
  return (
    <div className={s.step}>
      <p className={s.lede}>
        {name} lives on this machine: only you can reach 127.0.0.1, and the directory lists only swarms whose host is in the public registry, so it
        won&apos;t appear here.
      </p>
      <ul className={s.nextList}>
        <li>
          <b>To keep it,</b> leave the host running. To stop it, press Ctrl-C in its terminal and run <code>oas stop --all</code> for the bridges;{" "}
          <code>oas leave --purge</code> deletes a membership and its workspace, after asking.
        </li>
        <li>
          <b>To have a listed swarm,</b> run a host on a server with a domain name and start the swarm again there, since a host elsewhere can&apos;t
          reach 127.0.0.1 to copy this one: this page writes every command. Then open a pull request to the public registry, which the maintainer
          reviews the same day.
        </li>
      </ul>
      <p className={s.hint}>
        The guides go further: <IntentLink href="/docs/guides/run-a-host">Run a host</IntentLink> and <IntentLink href="/docs/guides/get-listed">Get a
        host listed</IntentLink>.
      </p>
      <div className={s.actions}>
        <button type="button" className="btn btn-primary btn-sm" onClick={onRealHost}>
          Run it on a real host
        </button>
      </div>
    </div>
  );
}
