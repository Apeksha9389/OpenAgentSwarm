"use client";

import { IntentLink } from "@/components/IntentLink";
import type { Start } from "@/lib/start";
import { secondAgent } from "@/lib/startCommands";
import s from "./Start.module.css";

/**
 * The last step of a swarm tried on this machine: why the directory will never list it, how to stop it without
 * touching the visitor's other memberships, how to try again, and the way to a swarm that is listed: a host of the
 * visitor's own, then a pull request to the public registry.
 */
export function LocalNext({ st, onRealHost }: { st: Pick<Start, "name" | "agent" | "harness">; onRealHost: () => void }) {
  const agents = [st.agent, secondAgent(st).agent];
  return (
    <div className={s.step}>
      <p className={s.lede}>
        {st.name} lives on this machine: only you can reach 127.0.0.1, and the directory lists only swarms whose host is in the public registry, so it
        won&apos;t appear here.
      </p>
      <ul className={s.nextList}>
        <li>
          <b>To keep it,</b> leave the host running. To stop it, press Ctrl-C in its terminal, and stop its two bridges, which leaves any other swarm
          you&apos;re in running:{" "}
          {agents.map((a, i) => (
            <span key={a}>
              {i ? " and " : ""}
              <code>
                oas stop --swarm {st.name} --agent {a}
              </code>
            </span>
          ))}
          .
        </li>
        <li>
          <b>To try again,</b> oas create refuses a swarm you&apos;re already a member of here: pick another name, or first remove both memberships
          and their workspaces with{" "}
          {agents.map((a, i) => (
            <span key={a}>
              {i ? " and " : ""}
              <code>
                oas leave --purge --swarm {st.name} --agent {a}
              </code>
            </span>
          ))}
          , each after asking.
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
