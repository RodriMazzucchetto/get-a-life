import { createClient } from "@/lib/supabase";
import {
  initialPlan,
  sumByQuarter,
  type MilestoneStatus,
  type QuarterStatus,
  type ReviewDecision,
} from "@/lib/rootmap/yearPlanHelpers";

export type RmQuarter = {
  id: string;
  user_id: string;
  objective_id: string;
  year: number;
  n: number;
  target: number | null;
  /** Tema do quarter, ex.: "Arrumar a casa". */
  theme: string | null;
  /** Critério de fecho: "Fecha quando …". */
  done_when: string | null;
  status: QuarterStatus;
  review_learned: string | null;
  review_changed: string | null;
  reviewed_at: string | null;
};

export type RmMilestone = {
  id: string;
  user_id: string;
  quarter_id: string;
  solution_id: string | null;
  title: string;
  status: MilestoneStatus;
  moved: boolean;
  dropped: boolean;
  from_quarter_id: string | null;
  pos: number;
};

export type YearPlan = {
  metricId: string | null;
  quarters: (RmQuarter & { milestones: RmMilestone[] })[];
};

function sb() {
  return createClient();
}

async function currentUserId() {
  const {
    data: { user },
  } = await sb().auth.getUser();
  if (!user) throw new Error("Não autenticado");
  return user.id;
}

async function fetchQuarters(objectiveId: string): Promise<RmQuarter[]> {
  const { data, error } = await sb()
    .from("rm_quarters")
    .select("*")
    .eq("objective_id", objectiveId)
    .order("year", { ascending: false })
    .order("n");
  if (error) throw error;
  const rows = (data ?? []) as RmQuarter[];
  // Mostra o plano do ano mais recente. numeric pode vir como string.
  return rows
    .filter((q) => q.year === rows[0]?.year)
    .map((q) => ({ ...q, target: q.target === null ? null : Number(q.target) }));
}

/** Carrega o plano; na primeira abertura do objetivo cria os quatro quarters. */
export async function loadYearPlan(objectiveId: string): Promise<YearPlan> {
  const supabase = sb();
  let quarters = await fetchQuarters(objectiveId);
  if (!quarters.length) {
    const userId = await currentUserId();
    const { year, current } = initialPlan(new Date());
    // ignoreDuplicates: duas abas abrindo juntas não duplicam nem sobrescrevem.
    const { error } = await supabase.from("rm_quarters").upsert(
      [1, 2, 3, 4].map((n) => ({
        user_id: userId,
        objective_id: objectiveId,
        year,
        n,
        status: n === current ? "agora" : "planejado",
      })),
      { onConflict: "objective_id,year,n", ignoreDuplicates: true }
    );
    if (error) throw error;
    quarters = await fetchQuarters(objectiveId);
  }

  const [milestones, objective] = await Promise.all([
    supabase
      .from("rm_milestones")
      .select("*")
      .in("quarter_id", quarters.map((q) => q.id))
      .order("pos")
      .order("created_at"),
    supabase
      .from("rm_objectives")
      .select("plan_metric_id")
      .eq("id", objectiveId)
      .single(),
  ]);
  if (milestones.error) throw milestones.error;
  if (objective.error) throw objective.error;

  const ms = (milestones.data ?? []) as RmMilestone[];
  return {
    metricId: (objective.data as { plan_metric_id: string | null }).plan_metric_id,
    quarters: quarters.map((q) => ({
      ...q,
      milestones: ms.filter((m) => m.quarter_id === q.id),
    })),
  };
}

/** Real de cada quarter: soma das semanas da métrica no Scorecard. */
export async function fetchQuarterActuals(metricId: string, year: number): Promise<number[]> {
  const { data, error } = await sb()
    .from("rm_scorecard_entries")
    .select("week_start, value")
    .eq("metric_id", metricId)
    .gte("week_start", `${year - 1}-12-25`)
    .lte("week_start", `${year}-12-31`);
  if (error) throw error;
  return sumByQuarter(
    ((data ?? []) as { week_start: string; value: unknown }[]).map((e) => ({
      week_start: e.week_start,
      value: Number(e.value),
    })),
    year
  );
}

export async function setPlanMetric(objectiveId: string, metricId: string | null) {
  const { error } = await sb()
    .from("rm_objectives")
    .update({ plan_metric_id: metricId })
    .eq("id", objectiveId);
  if (error) throw error;
}

export async function updateQuarter(
  id: string,
  patch: Partial<Pick<RmQuarter, "target" | "theme" | "done_when">>
) {
  const { error } = await sb().from("rm_quarters").update(patch).eq("id", id);
  if (error) throw error;
}

export async function createMilestone(input: {
  quarter_id: string;
  title: string;
  pos: number;
}): Promise<RmMilestone> {
  const userId = await currentUserId();
  const { data, error } = await sb()
    .from("rm_milestones")
    .insert({ ...input, user_id: userId })
    .select("*")
    .single();
  if (error) throw error;
  return data as RmMilestone;
}

export async function updateMilestone(
  id: string,
  patch: Partial<Pick<RmMilestone, "title" | "status" | "solution_id">>
) {
  const { error } = await sb().from("rm_milestones").update(patch).eq("id", id);
  if (error) throw error;
}

export async function closeQuarterReview(input: {
  quarterId: string;
  decisions: Record<string, ReviewDecision>;
  learned: string;
  changed: string;
}) {
  const { error } = await sb().rpc("rm_close_quarter_review", {
    p_quarter_id: input.quarterId,
    p_decisions: input.decisions,
    p_learned: input.learned,
    p_changed: input.changed,
  });
  if (error) throw error;
}
