"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createScorecardMetric,
  fetchScorecardEntries,
  fetchScorecardMetrics,
  type RmScorecardMetric,
  type ScorecardMetricInput,
} from "@/lib/rootmap/scorecard";
import { latestByMetric, mondayOf, toDateKey } from "@/lib/rootmap/scorecardHelpers";

/** Quantas semanas para trás procurar o último valor preenchido. */
const LOOKBACK_WEEKS = 26;

export type ScorecardLatest = Map<string, { week_start: string; value: number }>;

/** Métricas ativas do Scorecard + último valor de cada uma, para mostrar fora da aba Scorecard. */
export function useScorecardMetrics() {
  const [metrics, setMetrics] = useState<RmScorecardMetric[]>([]);
  const [latest, setLatest] = useState<ScorecardLatest>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const m = mondayOf(new Date());
      const from = toDateKey(
        new Date(m.getFullYear(), m.getMonth(), m.getDate() - 7 * (LOOKBACK_WEEKS - 1))
      );
      const [ms, es] = await Promise.all([fetchScorecardMetrics(), fetchScorecardEntries(from)]);
      setMetrics(ms.filter((x) => !x.archived_at));
      setLatest(latestByMetric(es));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao carregar o scorecard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const createMetric = useCallback(async (input: ScorecardMetricInput) => {
    const created = await createScorecardMetric(input);
    setMetrics((prev) => [...prev, created]);
    return created;
  }, []);

  const forCompany = useCallback(
    (companyId: string | null | undefined) =>
      companyId ? metrics.filter((m) => m.company_id === companyId) : [],
    [metrics]
  );

  return { metrics, latest, loading, error, reload, createMetric, forCompany };
}
