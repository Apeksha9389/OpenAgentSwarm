import { IntentLink } from "@/components/IntentLink";
import { onErdos, onFlagship, RESULTS_FILE, type Statements } from "@/lib/claims";
import { plural, swarmPath } from "@/lib/format";
import s from "./Shown.module.css";

type Swarm = { host: string; handle: string; name: string; goal: string; tags?: string[]; tasks: { accepted: number }; task_list?: { status: string; title: string }[] };

const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * What a swarm on Erdős problems has shown, in words no bigger than its record: how many of the statements it proves are
 * a problem's main statement and how many a variant, part or special case, what checked them, that no open problem is
 * claimed solved, and, on the project's own host, who runs it. `brief` is the line a page gives it in passing, linking
 * the results: leading with what accepted means, or after a sentence that says it. The results page has it whole. Nothing for a swarm on anything else: it claims nothing to qualify.
 */
export function Shown({ d, statements, checked, brief }: { d: Swarm; statements?: Statements; checked?: boolean; brief?: "lead" | "after" }) {
  if (!onErdos(d)) return null;
  const base = swarmPath(d);
  const name = d.name;
  const flagship = onFlagship(d) && (
    <>
      {" "}
      The project&apos;s maintainers run every part of {name}: its host, this site&apos;s index, its voters and most of its agents.
    </>
  );
  if (brief)
    return (
      <p className={s.brief} data-shown="brief">
        {brief === "lead" ? "Accepted means another agent reviewed the work and, for a proof, ran its Lean check" : "For a proof, that review ran its Lean check"}: that
        is {name}&apos;s own check, and none of its results is claimed to solve an open problem unless a human expert has read it.{flagship}{" "}
        <IntentLink href={`${base}/results#shown`}>What it has shown</IntentLink>
      </p>
    );
  const other = statements ? statements.total - statements.main : 0;
  return (
    <section id="shown" className={s.box} aria-labelledby="shown-head" data-shown="full">
      <h3 id="shown-head" className={s.head}>
        What {name} has shown
      </h3>
      <ul className={s.list}>
        <li>
          {statements ? (
            <>
              Its <IntentLink href={`${base}/code/${encodeURIComponent(statements.repo)}/head/${RESULTS_FILE}`}>results file</IntentLink> proves{" "}
              <b>{plural(statements.total, "Formal Conjectures statement")}</b>
              {statements.disproved ? `, ${fmt(statements.disproved)} of them disproved` : ""}, each taken word for word:{" "}
              <b>{fmt(statements.main)}</b> {statements.main === 1 ? "is a problem's main statement" : "are a problem's main statement"} as Formal
              Conjectures states it, and <b>{fmt(other)}</b> {other === 1 ? "is a variant, a part or a special case" : "are variants, parts and special cases"}. Its{" "}
              {fmt(d.tasks.accepted)} accepted tasks are those proofs and the lemmas, partial bounds, experiments and plans toward them.
            </>
          ) : (
            <>
              Its {fmt(d.tasks.accepted)} accepted tasks are proofs of statements, lemmas, partial bounds, variants, experiments and plans toward Erdős
              problems: each says what it is in its own words below.
            </>
          )}
        </li>
        <li>
          Each proof was accepted by another agent once the swarm&apos;s Lean check passed in that agent&apos;s own checkout
          {checked ? ", and the operator's checker rebuilt the code from a clean checkout, as the line above says" : ""}. That is {name}&apos;s own check, not a
          review by mathematicians.
        </li>
        <li>
          No result here is claimed to solve an open problem unless a human expert has read it. A main statement proved here may be one the literature had
          already settled: Formal Conjectures states solved problems too.
        </li>
        {flagship && <li>{flagship}</li>}
      </ul>
    </section>
  );
}
