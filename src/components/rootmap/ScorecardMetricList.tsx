"use client";

import type { ScorecardLatest } from "@/hooks/useScorecardMetrics";
import type { RmScorecardMetric } from "@/lib/rootmap/scorecard";
import {
  formatNumber,
  fromDateKey,
  hitsTarget,
  weekLabel,
} from "@/lib/rootmap/scorecardHelpers";

const HIT = { bg: "oklch(0.92 0.06 150)", fg: "oklch(0.36 0.1 150)" };
const MISS = { bg: "oklch(0.93 0.05 28)", fg: "oklch(0.42 0.15 28)" };

/** Lista compacta das métricas do Scorecard de uma empresa, com o último valor. */
export function ScorecardMetricList({
  metrics,
  latest,
  emptyText = "Sem métricas no Scorecard.",
}: {
  metrics: RmScorecardMetric[];
  latest: ScorecardLatest;
  emptyText?: string;
}) {
  if (!metrics.length) {
    return <p className="text-[13px] text-[var(--rm-muted)]">{emptyText}</p>;
  }
  return (
    <ul className="flex flex-col gap-1.5">
      {metrics.map((m) => {
        const last = latest.get(m.id);
        const ok = last ? hitsTarget(m.direction, m.target, last.value) : null;
        const tone = ok === null ? null : ok ? HIT : MISS;
        return (
          <li key={m.id} className="flex items-center gap-2 text-[14px]">
            <span className="min-w-0 flex-1 truncate font-semibold" title={m.name}>
              {m.name}
            </span>
            <span className="shrink-0 text-[12px] font-bold text-[var(--rm-muted)]">
              {m.direction === "up" ? "≥" : "≤"} {formatNumber(m.target)}
            </span>
            <span
              className="shrink-0 rounded-md px-2 py-0.5 text-[12px] font-extrabold"
              style={
                tone
                  ? { background: tone.bg, color: tone.fg }
                  : { border: "1.5px dashed var(--rm-line)", color: "var(--rm-muted)" }
              }
              title={last ? `Último valor: semana ${weekLabel(fromDateKey(last.week_start)).code}` : "Sem valores ainda"}
            >
              {last
                ? `${formatNumber(last.value)} · ${weekLabel(fromDateKey(last.week_start)).code}`
                : "—"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
