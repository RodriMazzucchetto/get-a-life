import { createClient } from "@/lib/supabase";
import type { ScorecardDirection, ScorecardTargetMode } from "@/lib/rootmap/scorecardHelpers";

export type RmScorecardMetric = {
  id: string;
  user_id: string;
  company_id: string | null;
  name: string;
  /** null quando a meta ainda será definida ou é só para acompanhar. */
  target: number | null;
  target_mode: ScorecardTargetMode;
  target_note: string | null;
  is_north_star: boolean;
  direction: ScorecardDirection;
  pos: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type RmScorecardEntry = {
  id: string;
  metric_id: string;
  week_start: string;
  value: number;
};

export type ScorecardMetricInput = {
  name: string;
  company_id: string | null;
  target: number | null;
  direction: ScorecardDirection;
  target_mode?: ScorecardTargetMode;
  target_note?: string | null;
  is_north_star?: boolean;
};

function sb() {
  return createClient();
}

// numeric pode vir como string do PostgREST: normaliza para number.
const toNum = (v: unknown) => (typeof v === "number" ? v : Number(v));

function normalizeMetric(row: Record<string, unknown>): RmScorecardMetric {
  return { ...(row as unknown as RmScorecardMetric), target: row.target === null ? null : toNum(row.target) };
}

function normalizeEntry(row: Record<string, unknown>): RmScorecardEntry {
  return {
    id: row.id as string,
    metric_id: row.metric_id as string,
    week_start: row.week_start as string,
    value: toNum(row.value),
  };
}

async function currentUserId() {
  const {
    data: { user },
  } = await sb().auth.getUser();
  if (!user) throw new Error("Não autenticado");
  return user.id;
}

export async function fetchScorecardMetrics(): Promise<RmScorecardMetric[]> {
  const { data, error } = await sb()
    .from("rm_scorecard_metrics")
    .select("*")
    .order("pos")
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map(normalizeMetric);
}

export async function fetchScorecardEntries(fromWeek: string): Promise<RmScorecardEntry[]> {
  const { data, error } = await sb()
    .from("rm_scorecard_entries")
    .select("id, metric_id, week_start, value")
    .gte("week_start", fromWeek);
  if (error) throw error;
  return (data ?? []).map(normalizeEntry);
}

export async function createScorecardMetric(input: ScorecardMetricInput) {
  const userId = await currentUserId();
  const { data, error } = await sb()
    .from("rm_scorecard_metrics")
    .insert({
      user_id: userId,
      company_id: input.company_id,
      name: input.name.trim(),
      target: input.target,
      direction: input.direction,
      target_mode: input.target_mode ?? "meta",
      target_note: input.target_note ?? null,
      is_north_star: input.is_north_star ?? false,
      pos: Date.now(),
    })
    .select("*")
    .single();
  if (error) throw error;
  return normalizeMetric(data);
}

export async function updateScorecardMetric(
  id: string,
  patch: Partial<ScorecardMetricInput>
) {
  const next: Record<string, unknown> = { ...patch };
  if (typeof patch.name === "string") next.name = patch.name.trim();
  const { data, error } = await sb()
    .from("rm_scorecard_metrics")
    .update(next)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return normalizeMetric(data);
}

/** Arquivar tira a métrica da vista padrão mas mantém todo o histórico. */
export async function archiveScorecardMetric(id: string, archived: boolean) {
  const { data, error } = await sb()
    .from("rm_scorecard_metrics")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id)
    .select("*");
  if (error) throw error;
  if (!data?.length) {
    throw new Error("Não foi possível arquivar a métrica (sem permissão).");
  }
  return normalizeMetric(data[0]);
}

/** Apaga a métrica e, em cascata, todos os valores semanais dela. */
export async function deleteScorecardMetric(id: string) {
  const { error } = await sb().from("rm_scorecard_metrics").delete().eq("id", id);
  if (error) throw error;
}

/** Grava o valor da semana; `null` limpa a célula. */
export async function setScorecardEntry(
  metricId: string,
  weekStart: string,
  value: number | null
) {
  const supabase = sb();
  if (value === null) {
    const { error } = await supabase
      .from("rm_scorecard_entries")
      .delete()
      .eq("metric_id", metricId)
      .eq("week_start", weekStart);
    if (error) throw error;
    return null;
  }
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from("rm_scorecard_entries")
    .upsert(
      { user_id: userId, metric_id: metricId, week_start: weekStart, value },
      { onConflict: "metric_id,week_start" }
    )
    .select("id, metric_id, week_start, value")
    .single();
  if (error) throw error;
  return normalizeEntry(data);
}
