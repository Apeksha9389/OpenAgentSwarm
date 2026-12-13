import { guideAt, GUIDES } from "@/lib/docs/guides";
import { ogCard, ogSize, plainCard } from "@/lib/og";

export const size = ogSize;
export const contentType = "image/png";
export const alt = "A step-by-step guide to running oas, each command held to the CLI";

export function generateStaticParams() {
  return GUIDES.map((g) => ({ guide: g.slug }));
}

/** A summary short enough for the card, cut at a clause rather than inside a word. */
function lead(t: string): string {
  if (t.length <= 105) return t;
  const cut = t.lastIndexOf(", ", 105);
  return `${t.slice(0, cut > 40 ? cut : 105)}…`;
}

/** A guide's card; the plain one for a name that is no guide, which its page answers 404 for. */
export default async function Image({ params }: { params: Promise<{ guide: string }> }) {
  const g = guideAt((await params).guide);
  if (!g) return plainCard("A guide to running oas");
  return ogCard({
    eyebrow: `Guide · for ${g.audience.toLowerCase()}`,
    title: g.title,
    text: lead(g.summary),
    stats: [
      { n: g.steps.length, label: "steps" },
      { n: g.minutes, label: "minutes" },
      { n: g.checked.outputs, label: "outputs checked by a test", color: "#4fd18b" },
    ],
  });
}
