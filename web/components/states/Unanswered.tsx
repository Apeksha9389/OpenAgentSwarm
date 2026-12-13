import type { CSSProperties, ReactNode } from "react";
import { StateCard } from "./StateCard";
import { TryAgain } from "./TryAgain";

type Props = {
  /** What can't be read right now. */
  title: ReactNode;
  /** Why, in the reader's words (lib/states.ts because()), and what goes on meanwhile. */
  children: ReactNode;
  actions?: ReactNode;
  style?: CSSProperties;
};

/**
 * A page that can't go without a read the index didn't answer, or didn't answer in time: said in the page's own flow,
 * which answers 200 and reads itself again every 30 seconds. Thrown instead, a render with none from before to fall
 * back on (the first of its address after a deploy) answers 500. Kept out of search.
 */
export function Unanswered({ title, children, actions, style }: Props) {
  return (
    <>
      <meta name="robots" content="noindex" />
      <StateCard
        kind="down"
        as="h1"
        size="page"
        title={title}
        style={style}
        actions={
          <>
            <TryAgain primary />
            {actions}
          </>
        }
      >
        {children}
      </StateCard>
    </>
  );
}
