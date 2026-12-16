import { createClient } from "@/lib/supabase";
import type {
  AssumptionStatus,
  HorizonStatus,
  OpportunityStatus,
  RmAssumption,
  RmCompany,
  RmDiaryEntry,
  RmEvidence,
  RmObjective,
  RmOpportunity,
  RmSolution,
  RmTask,
  RmTaskStep,
  SolutionStatus,
  TaskKind,
  TestResult,
  TreeObjective,
} from "@/lib/rootmap/types";

function sb() {
  return createClient();
}

/** Árvore + tasks numa só ida (sem assumptions — painel carrega sob demanda). */
export async function fetchTreeData(): Promise<{
  tree: TreeObjective[];
  tasks: RmTask[];
}> {
  const supabase = sb();
  const [
    { data: objectives, error: e1 },
    { data: opportunities, error: e2 },
    { data: solutions, error: e3 },
    { data: tasks, error: e5 },
  ] = await Promise.all([
    supabase.from("rm_objectives").select("*").order("pos"),
    supabase.from("rm_opportunities").select("*").order("pos"),
    supabase.from("rm_solutions").select("*").order("pos"),
    supabase.from("rm_tasks").select("*").order("pos"),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  if (e3) throw e3;
  if (e5) throw e5;

  // Objetivos arquivados (e tudo o que pende deles) saem da árvore e do Foco.
  const allObjectives = (objectives ?? []) as RmObjective[];
  const activeObjectives = allObjectives.filter((o) => !o.archived_at);
  const activeObjectiveIds = new Set(activeObjectives.map((o) => o.id));
  const opps = ((opportunities ?? []) as RmOpportunity[]).filter((o) =>
    activeObjectiveIds.has(o.objective_id)
  );
  const activeOppIds = new Set(opps.map((o) => o.id));
  const sols = ((solutions ?? []) as RmSolution[]).filter((s) =>
    activeOppIds.has(s.opportunity_id)
  );
  const activeSolIds = new Set(sols.map((s) => s.id));
  const tks = ((tasks ?? []) as RmTask[]).filter(
    (t) =>
      (!t.objective_id || activeObjectiveIds.has(t.objective_id)) &&
      (!t.solution_id || activeSolIds.has(t.solution_id))
  );

  const tree = activeObjectives.map((ob) => ({
    ...ob,
    opportunities: opps
      .filter((o) => o.objective_id === ob.id)
      .map((o) => ({
        ...o,
        solutions: sols
          .filter((s) => s.opportunity_id === o.id)
          .map((s) => ({
            ...s,
            assumptions: [] as RmAssumption[],
            tasks: tks.filter((t) => t.solution_id === s.id),
          })),
      })),
  }));

  return { tree, tasks: tks };
}

export async function fetchTree(): Promise<TreeObjective[]> {
  const { tree } = await fetchTreeData();
  return tree;
}

/** Só evidências + diário — opp/sols já vêm da árvore em memória. */
export async function fetchOpportunityExtras(id: string) {
  const supabase = sb();
  const [{ data: evidences }, { data: diary }] = await Promise.all([
    supabase
      .from("rm_evidences")
      .select("*")
      .eq("opportunity_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("rm_diary_entries")
      .select("*")
      .eq("opportunity_id", id)
      .order("created_at", { ascending: false }),
  ]);
  return {
    evidences: (evidences ?? []) as RmEvidence[],
    diary: (diary ?? []) as RmDiaryEntry[],
  };
}

export async function fetchOpportunityBundle(id: string) {
  const supabase = sb();
  const [{ data: opportunity, error }, extras, { data: solutions }] =
    await Promise.all([
      supabase.from("rm_opportunities").select("*").eq("id", id).single(),
      fetchOpportunityExtras(id),
      supabase
        .from("rm_solutions")
        .select("*")
        .eq("opportunity_id", id)
        .order("pos"),
    ]);
  if (error) throw error;
  return {
    opportunity: opportunity as RmOpportunity,
    evidences: extras.evidences,
    diary: extras.diary,
    solutions: (solutions ?? []) as RmSolution[],
  };
}

/** Só premissas — solução/tasks já estão na árvore. */
export async function fetchSolutionAssumptions(id: string) {
  const supabase = sb();
  const { data, error } = await supabase
    .from("rm_assumptions")
    .select("*")
    .eq("solution_id", id)
    .order("pos");
  if (error) throw error;
  return (data ?? []) as RmAssumption[];
}

export async function fetchSolutionBundle(id: string) {
  const supabase = sb();
  const { data: solution, error } = await supabase
    .from("rm_solutions")
    .select("*")
    .eq("id", id)
    .single();
  if (error) throw error;

  const [{ data: assumptions }, { data: tasks }] = await Promise.all([
    supabase
      .from("rm_assumptions")
      .select("*")
      .eq("solution_id", id)
      .order("pos"),
    supabase.from("rm_tasks").select("*").eq("solution_id", id).order("pos"),
  ]);

  return {
    solution: solution as RmSolution,
    assumptions: (assumptions ?? []) as RmAssumption[],
    tasks: (tasks ?? []) as RmTask[],
  };
}

/** Só passos (+ premissa se houver) — a task já está na árvore. */
export async function fetchTaskExtras(id: string, assumptionId?: string | null) {
  const supabase = sb();
  const [{ data: steps }, assumption] = await Promise.all([
    supabase.from("rm_task_steps").select("*").eq("task_id", id).order("pos"),
    assumptionId
      ? supabase
          .from("rm_assumptions")
          .select("*")
          .eq("id", assumptionId)
          .maybeSingle()
          .then((r) => r.data as RmAssumption | null)
      : Promise.resolve(null),
  ]);
  return {
    steps: (steps ?? []) as RmTaskStep[],
    assumption,
  };
}

export async function fetchTaskBundle(id: string) {
  const supabase = sb();
  const { data: task, error } = await supabase
    .from("rm_tasks")
    .select("*")
    .eq("id", id)
    .single();
  if (error) throw error;
  const extras = await fetchTaskExtras(
    id,
    (task as RmTask).assumption_id
  );
  return {
    task: task as RmTask,
    steps: extras.steps,
    assumption: extras.assumption,
  };
}

export async function fetchCompanies(): Promise<RmCompany[]> {
  const supabase = sb();
  const { data, error } = await supabase
    .from("rm_companies")
    .select("*")
    .order("pos");
  if (error) throw error;
  return (data ?? []) as RmCompany[];
}

export async function createCompany(input: {
  tag: string;
  name?: string | null;
  color?: string;
  soft_color?: string;
  pos?: number;
}) {
  const supabase = sb();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Não autenticado");
  const { data, error } = await supabase
    .from("rm_companies")
    .insert({
      user_id: user.id,
      tag: input.tag.trim().toUpperCase().slice(0, 8),
      name: input.name?.trim() || null,
      color: input.color ?? "oklch(0.55 0.2 28)",
      soft_color: input.soft_color ?? "oklch(0.94 0.04 28)",
      pos: input.pos ?? Date.now(),
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as RmCompany;
}

export async function updateCompany(
  id: string,
  patch: {
    tag?: string;
    name?: string | null;
    color?: string;
    soft_color?: string;
    pos?: number;
  }
) {
  const supabase = sb();
  const next: Record<string, unknown> = { ...patch };
  if (typeof patch.tag === "string") {
    next.tag = patch.tag.trim().toUpperCase().slice(0, 8);
  }
  const { data, error } = await supabase
    .from("rm_companies")
    .update(next)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  const company = data as RmCompany;
  // Mantém tag/cor denormalizadas nos objetivos ligados
  await supabase
    .from("rm_objectives")
    .update({
      tag: company.tag,
      color: company.color,
      soft_color: company.soft_color,
    })
    .eq("company_id", id);
  return company;
}

export async function deleteCompany(id: string) {
  const supabase = sb();
  const { count } = await supabase
    .from("rm_objectives")
    .select("*", { count: "exact", head: true })
    .eq("company_id", id);
  if ((count ?? 0) > 0) {
    throw new Error(
      "Esta empresa tem objetivos. Remova ou mova os objetivos antes."
    );
  }
  const { error } = await supabase.from("rm_companies").delete().eq("id", id);
  if (error) throw error;
}

export async function createObjective(input: {
  company_id: string;
  title: string;
  description?: string | null;
  metric?: string;
  pos?: number;
}) {
  const supabase = sb();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Não autenticado");
  const { data: company, error: cErr } = await supabase
    .from("rm_companies")
    .select("*")
    .eq("id", input.company_id)
    .single();
  if (cErr) throw cErr;
  const c = company as RmCompany;
  const { data, error } = await supabase
    .from("rm_objectives")
    .insert({
      user_id: user.id,
      company_id: c.id,
      tag: c.tag,
      title: input.title,
      description: input.description ?? null,
      metric: input.metric ?? null,
      color: c.color,
      soft_color: c.soft_color,
      pos: input.pos ?? Date.now(),
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as RmObjective;
}

export async function updateObjective(
  id: string,
  patch: {
    company_id?: string;
    title?: string;
    description?: string | null;
    metric?: string | null;
    pos?: number;
  }
) {
  const supabase = sb();
  const next: Record<string, unknown> = { ...patch };
  if (patch.company_id) {
    const { data: company, error: cErr } = await supabase
      .from("rm_companies")
      .select("*")
      .eq("id", patch.company_id)
      .single();
    if (cErr) throw cErr;
    const c = company as RmCompany;
    next.tag = c.tag;
    next.color = c.color;
    next.soft_color = c.soft_color;
  }
  const { data, error } = await supabase
    .from("rm_objectives")
    .update(next)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data as RmObjective;
}

export async function deleteObjective(id: string) {
  const supabase = sb();
  const { error } = await supabase.from("rm_objectives").delete().eq("id", id);
  if (error) throw error;
}

export async function deleteOpportunity(id: string) {
  const supabase = sb();
  const { data, error } = await supabase
    .from("rm_opportunities")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw error;
  if (!data?.length) {
    throw new Error("Não foi possível remover o problema (sem permissão ou já removido).");
  }
}

export async function createOpportunity(input: {
  objective_id: string;
  title: string;
  status?: OpportunityStatus;
  is_focus?: boolean;
  pos?: number;
}) {
  const supabase = sb();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Não autenticado");
  if (input.is_focus) {
    await supabase
      .from("rm_opportunities")
      .update({ is_focus: false })
      .eq("objective_id", input.objective_id)
      .eq("is_focus", true);
  }
  const { data, error } = await supabase
    .from("rm_opportunities")
    .insert({
      user_id: user.id,
      objective_id: input.objective_id,
      title: input.title,
      status: input.status ?? "agora",
      is_focus: !!input.is_focus,
      pos: input.pos ?? Date.now(),
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as RmOpportunity;
}

export async function createSolution(input: {
  opportunity_id: string;
  title: string;
  status?: SolutionStatus;
  is_focus?: boolean;
  pos?: number;
}) {
  const supabase = sb();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Não autenticado");
  if (input.is_focus) {
    await supabase
      .from("rm_solutions")
      .update({ is_focus: false })
      .eq("opportunity_id", input.opportunity_id)
      .eq("is_focus", true);
  }
  const { data, error } = await supabase
    .from("rm_solutions")
    .insert({
      user_id: user.id,
      opportunity_id: input.opportunity_id,
      title: input.title,
      status: input.status ?? "agora",
      is_focus: !!input.is_focus,
      focused_at: input.is_focus ? new Date().toISOString() : null,
      pos: input.pos ?? Date.now(),
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as RmSolution;
}

export async function createAssumption(input: {
  solution_id: string;
  title: string;
  pos?: number;
}) {
  const supabase = sb();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Não autenticado");
  const { data, error } = await supabase
    .from("rm_assumptions")
    .insert({
      user_id: user.id,
      solution_id: input.solution_id,
      title: input.title,
      status: "nao_testada" satisfies AssumptionStatus,
      pos: input.pos ?? Date.now(),
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as RmAssumption;
}

export async function createTask(input: {
  title: string;
  kind?: TaskKind;
  status?: HorizonStatus;
  objective_id?: string | null;
  solution_id?: string | null;
  assumption_id?: string | null;
  hypothesis?: string | null;
  wait_reason?: string | null;
  recurrence?: string | null;
  pos?: number;
}) {
  const supabase = sb();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Não autenticado");
  const { data, error } = await supabase
    .from("rm_tasks")
    .insert({
      user_id: user.id,
      title: input.title,
      kind: input.kind ?? "entrega",
      status: input.status ?? "agora",
      objective_id: input.objective_id ?? null,
      solution_id: input.solution_id ?? null,
      assumption_id: input.assumption_id ?? null,
      hypothesis: input.hypothesis ?? null,
      wait_reason: input.wait_reason ?? null,
      recurrence: input.recurrence ?? null,
      pos: input.pos ?? Date.now(),
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as RmTask;
}

export async function toggleTaskDone(task: RmTask, completed: boolean) {
  const supabase = sb();
  const { error } = await supabase
    .from("rm_tasks")
    .update({
      completed,
      completed_at: completed ? new Date().toISOString() : null,
    })
    .eq("id", task.id);
  if (error) throw error;
}

export async function applyTestResult(taskId: string, result: TestResult) {
  const supabase = sb();
  const { error } = await supabase.rpc("rm_apply_test_result", {
    p_task_id: taskId,
    p_result: result,
  });
  if (error) throw error;
}

export async function updateOpportunityStatus(
  id: string,
  status: OpportunityStatus
) {
  const supabase = sb();
  const patch: Partial<RmOpportunity> = { status };
  if (status === "resolvido") {
    patch.is_focus = false;
  }
  const { data, error } = await supabase
    .from("rm_opportunities")
    .update(patch)
    .eq("id", id)
    .select("id, status, is_focus");
  if (error) throw error;
  if (!data?.length) {
    throw new Error(
      "Não foi possível atualizar o problema (sem permissão ou já removido)."
    );
  }
  return patch;
}

export async function updateOpportunity(
  id: string,
  patch: {
    title?: string;
    description?: string | null;
    success_signal?: string | null;
  }
) {
  const supabase = sb();
  const { data, error } = await supabase
    .from("rm_opportunities")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data as RmOpportunity;
}

export async function updateSolution(
  id: string,
  patch: {
    title?: string;
    description?: string | null;
  }
) {
  const supabase = sb();
  const { data, error } = await supabase
    .from("rm_solutions")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data as RmSolution;
}

export async function setOpportunityFocus(
  opportunityId: string,
  objectiveId: string,
  focus: boolean
) {
  const supabase = sb();
  if (focus) {
    await supabase
      .from("rm_opportunities")
      .update({ is_focus: false })
      .eq("objective_id", objectiveId)
      .eq("is_focus", true);
  }
  const { error } = await supabase
    .from("rm_opportunities")
    .update({ is_focus: focus })
    .eq("id", opportunityId);
  if (error) throw error;
}

export async function updateSolutionStatus(id: string, status: SolutionStatus) {
  const supabase = sb();
  const patch: Partial<RmSolution> = { status };
  if (status === "validada") {
    patch.validated_at = new Date().toISOString();
    patch.is_focus = false;
  } else if (status === "descartada") {
    patch.is_focus = false;
  } else {
    patch.validated_at = null;
  }
  const { error } = await supabase.from("rm_solutions").update(patch).eq("id", id);
  if (error) throw error;
  return patch;
}

export async function archiveOpportunity(id: string, archived: boolean) {
  const supabase = sb();
  const patch: Partial<RmOpportunity> = archived
    ? { archived_at: new Date().toISOString(), is_focus: false }
    : { archived_at: null };
  const { data, error } = await supabase
    .from("rm_opportunities")
    .update(patch)
    .eq("id", id)
    .select("id, archived_at, is_focus");
  if (error) throw error;
  if (!data?.length) {
    throw new Error(
      "Não foi possível arquivar o problema (sem permissão ou coluna ausente)."
    );
  }
  return patch;
}

export async function archiveSolution(id: string, archived: boolean) {
  const supabase = sb();
  const patch: Partial<RmSolution> = archived
    ? { archived_at: new Date().toISOString(), is_focus: false }
    : { archived_at: null };
  const { data, error } = await supabase
    .from("rm_solutions")
    .update(patch)
    .eq("id", id)
    .select("id, archived_at, is_focus");
  if (error) throw error;
  if (!data?.length) {
    throw new Error(
      "Não foi possível arquivar a solução (sem permissão ou coluna ausente)."
    );
  }
  return patch;
}

export async function archiveTask(id: string, archived: boolean) {
  const supabase = sb();
  const patch: Partial<RmTask> = {
    archived_at: archived ? new Date().toISOString() : null,
  };
  const { data, error } = await supabase
    .from("rm_tasks")
    .update(patch)
    .eq("id", id)
    .select("id, archived_at");
  if (error) throw error;
  if (!data?.length) {
    throw new Error(
      "Não foi possível arquivar a task (sem permissão ou coluna ausente)."
    );
  }
  return patch;
}

export async function setSolutionFocus(
  solutionId: string,
  opportunityId: string,
  focus: boolean
) {
  const supabase = sb();
  if (focus) {
    await supabase
      .from("rm_solutions")
      .update({ is_focus: false })
      .eq("opportunity_id", opportunityId)
      .eq("is_focus", true);
  }
  const { error } = await supabase
    .from("rm_solutions")
    .update({
      is_focus: focus,
      focused_at: focus ? new Date().toISOString() : null,
    })
    .eq("id", solutionId);
  if (error) throw error;
}

export async function updateTaskStatus(id: string, status: HorizonStatus) {
  const supabase = sb();
  const { error } = await supabase.from("rm_tasks").update({ status }).eq("id", id);
  if (error) throw error;
}

export async function updateTask(
  id: string,
  patch: {
    title?: string;
    notes?: string | null;
    hypothesis?: string | null;
    objective_id?: string | null;
    solution_id?: string | null;
    assumption_id?: string | null;
  }
) {
  const supabase = sb();
  const { data, error } = await supabase
    .from("rm_tasks")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  return data as RmTask;
}

/** Coloca em espera (motivo) ou tira da espera. Em espera → fundo da fila (pos). */
export async function setTaskWait(taskId: string, reason: string | null) {
  const supabase = sb();
  const patch: { wait_reason: string | null; pos?: number } = {
    wait_reason: reason,
  };
  if (reason) {
    const { data: maxRow } = await supabase
      .from("rm_tasks")
      .select("pos")
      .order("pos", { ascending: false })
      .limit(1)
      .maybeSingle();
    patch.pos = (maxRow?.pos ?? Date.now()) + 1;
  }
  const { error } = await supabase
    .from("rm_tasks")
    .update(patch)
    .eq("id", taskId);
  if (error) throw error;
  return patch;
}

/** Persiste a ordem visual da fila (pos = 1000, 2000, …). */
export async function reorderTasks(orderedIds: string[]) {
  if (orderedIds.length === 0) return;
  const supabase = sb();
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      supabase
        .from("rm_tasks")
        .update({ pos: (index + 1) * 1000 })
        .eq("id", id)
    )
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}

/** Grava a ordem (prioridade) dos problemas: pos = 1000, 2000, … */
export async function reorderOpportunities(orderedIds: string[]) {
  if (orderedIds.length === 0) return;
  const supabase = sb();
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      supabase
        .from("rm_opportunities")
        .update({ pos: (index + 1) * 1000 })
        .eq("id", id)
    )
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw failed.error;
}

export async function deleteTask(taskId: string) {
  const supabase = sb();
  const { error } = await supabase.from("rm_tasks").delete().eq("id", taskId);
  if (error) throw error;
}

export async function addEvidence(opportunityId: string, body: string) {
  const supabase = sb();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Não autenticado");
  const { error } = await supabase.from("rm_evidences").insert({
    user_id: user.id,
    opportunity_id: opportunityId,
    body,
  });
  if (error) throw error;
}

export async function addDiary(opportunityId: string, body: string) {
  const supabase = sb();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Não autenticado");
  const { error } = await supabase.from("rm_diary_entries").insert({
    user_id: user.id,
    opportunity_id: opportunityId,
    body,
  });
  if (error) throw error;
}

export async function addTaskStep(taskId: string, title: string) {
  const supabase = sb();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Não autenticado");
  const { error } = await supabase.from("rm_task_steps").insert({
    user_id: user.id,
    task_id: taskId,
    title,
    pos: Date.now(),
  });
  if (error) throw error;
}

export async function toggleStep(id: string, done: boolean) {
  const supabase = sb();
  const { error } = await supabase
    .from("rm_task_steps")
    .update({ done })
    .eq("id", id);
  if (error) throw error;
}

/** Seed inicial alinhado ao mock Rootmap (KMN/EXT/MZCTO/OWN). */
export async function seedRootmapDemo() {
  const supabase = sb();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Não autenticado");

  const { count } = await supabase
    .from("rm_objectives")
    .select("*", { count: "exact", head: true });
  if ((count ?? 0) > 0) return { seeded: false };

  const cKmn = await createCompany({
    tag: "KMN",
    name: "KimonoLab",
    color: "oklch(0.55 0.2 28)",
    soft_color: "oklch(0.94 0.04 28)",
    pos: 1000,
  });
  const cExt = await createCompany({
    tag: "EXT",
    name: "ExitLag",
    color: "oklch(0.5 0.18 295)",
    soft_color: "oklch(0.94 0.04 295)",
    pos: 2000,
  });
  const cMzc = await createCompany({
    tag: "MZCTO",
    name: "MZCTO",
    color: "oklch(0.5 0.14 245)",
    soft_color: "oklch(0.94 0.035 245)",
    pos: 3000,
  });
  const cOwn = await createCompany({
    tag: "OWN",
    name: "Pessoal",
    color: "oklch(0.5 0.13 150)",
    soft_color: "oklch(0.94 0.04 150)",
    pos: 4000,
  });

  const kmn = await createObjective({
    company_id: cKmn.id,
    title: "Fazer a KimonoLab ganhar market share",
    metric: "Pedidos/mês: 18 → 60",
    pos: 1000,
  });
  const ext = await createObjective({
    company_id: cExt.id,
    title: "Reduzir o volume de suporte na ExitLag",
    metric: "Tickets/semana −30%",
    pos: 2000,
  });
  const mzc = await createObjective({
    company_id: cMzc.id,
    title: "Fazer a MZCTO rodar sem depender de mim",
    metric: "Minhas horas/semana: 15 → 5",
    pos: 3000,
  });
  const own = await createObjective({
    company_id: cOwn.id,
    title: "Casa e finanças prontas para o bebê",
    metric: "Até março",
    pos: 4000,
  });

  const opp = await createOpportunity({
    objective_id: kmn.id,
    title:
      "Cliente novo não confia na marca o suficiente para um pedido mínimo de 10–12 peças",
    status: "agora",
    is_focus: true,
    pos: 1000,
  });
  await supabase
    .from("rm_opportunities")
    .update({
      description:
        "O mercado exige lote de 10–12 peças a um preço alto, pago em 2x. O cliente novo precisa assumir esse compromisso antes de conhecer a marca e desiste na conversa.",
      success_signal:
        "Clientes novos fechando pedidos de 1–3 peças sem precisar de negociação.",
    })
    .eq("id", opp.id);

  await addEvidence(
    opp.id,
    "Os ads funcionam pra trazer gente pra conversar, e param aí."
  );
  await addEvidence(
    opp.id,
    "O cliente novo, frio, é obrigado a um compromisso grande antes de qualquer confiança existir, e some."
  );

  const sol = await createSolution({
    opportunity_id: opp.id,
    title: "Personalizado avulso, sem pedido mínimo",
    status: "agora",
    is_focus: true,
    pos: 1000,
  });
  await supabase
    .from("rm_solutions")
    .update({
      description:
        "Vender kimono personalizado a partir de 1 peça, com pagamento único no pedido. Ninguém no mercado faz personalizado sem lote mínimo.",
    })
    .eq("id", sol.id);

  const a1 = await createAssumption({
    solution_id: sol.id,
    title: "Cliente novo compra 1–3 peças se não houver pedido mínimo",
    pos: 1000,
  });
  const a2 = await createAssumption({
    solution_id: sol.id,
    title: "A margem continua positiva com lote unitário",
    pos: 2000,
  });
  await createAssumption({
    solution_id: sol.id,
    title: "Fornecedor entrega peça única em até 15 dias",
    pos: 3000,
  });
  await supabase
    .from("rm_assumptions")
    .update({
      status: "validada",
      status_note: "Validada em 8 nov · simulação de custos",
    })
    .eq("id", a2.id);

  await createTask({
    title: "Atualizar catálogo do WhatsApp — personalizado sem pedido mínimo",
    objective_id: kmn.id,
    solution_id: sol.id,
    status: "agora",
    pos: 1000,
  }).then(async (t) => toggleTaskDone(t, true));
  await createTask({
    title: "Preparar comunicação para ads do personalizado",
    objective_id: kmn.id,
    solution_id: sol.id,
    status: "agora",
    pos: 2000,
  }).then(async (t) => toggleTaskDone(t, true));
  await createTask({
    title: "Subir ads novas — personalizado individual",
    kind: "teste",
    objective_id: kmn.id,
    solution_id: sol.id,
    assumption_id: a1.id,
    hypothesis:
      'Se anunciarmos "a partir de 1 peça" para público frio, pelo menos 5% dos leads fecham pedido em 14 dias.',
    wait_reason: "aguardando mockup",
    status: "agora",
    pos: 3000,
  });
  await createTask({
    title: "Criar ferramenta de mockup com biblioteca de ícones",
    objective_id: kmn.id,
    solution_id: sol.id,
    status: "agora",
    pos: 4000,
  });
  await createTask({
    title: "Pedir orçamento de peça única a 3 fábricas",
    kind: "teste",
    objective_id: kmn.id,
    solution_id: sol.id,
    status: "proximo",
    pos: 5000,
  });

  await createSolution({
    opportunity_id: opp.id,
    title: "Pagamento 1x no pedido, em vez de 2x",
    status: "proximo",
    pos: 2000,
  });
  await createSolution({
    opportunity_id: opp.id,
    title: "Kit amostra pago, abatido no 1º pedido",
    status: "depois",
    pos: 3000,
  });

  // EXT / MZCTO / OWN minimal trees
  const extOpp = await createOpportunity({
    objective_id: ext.id,
    title: "Suporte recebe casos que o playbook de CS não prevê",
    status: "agora",
    is_focus: true,
    pos: 1000,
  });
  const extSol = await createSolution({
    opportunity_id: extOpp.id,
    title: "Playbook de CS com definições de suporte",
    status: "agora",
    is_focus: true,
    pos: 1000,
  });
  await createTask({
    title: "Atualizar playbook de CS com definições de suporte",
    objective_id: ext.id,
    solution_id: extSol.id,
    status: "agora",
    pos: 1000,
  });
  await createTask({
    title: "Analisar dados de CS e uso do SDK",
    kind: "teste",
    objective_id: ext.id,
    solution_id: extSol.id,
    status: "agora",
    pos: 2000,
  });

  const mzcOpp = await createOpportunity({
    objective_id: mzc.id,
    title: "Decisões do dia a dia travam esperando minha resposta",
    status: "agora",
    is_focus: true,
    pos: 1000,
  });
  const mzcSol = await createSolution({
    opportunity_id: mzcOpp.id,
    title: "Rito semanal de alinhamento com o time",
    status: "agora",
    is_focus: true,
    pos: 1000,
  });
  await createTask({
    title: "Definir pauta fixa do rito semanal",
    objective_id: mzc.id,
    solution_id: mzcSol.id,
    status: "agora",
    pos: 1000,
  });

  const ownOpp = await createOpportunity({
    objective_id: own.id,
    title: "Quarto do bebê ainda não está definido",
    status: "agora",
    is_focus: true,
    pos: 1000,
  });
  const ownSol = await createSolution({
    opportunity_id: ownOpp.id,
    title: "Usar o quarto de cima",
    status: "agora",
    is_focus: true,
    pos: 1000,
  });
  await createTask({
    title: "Definir quarto do bebê",
    objective_id: own.id,
    solution_id: ownSol.id,
    status: "agora",
    pos: 1000,
  });

  // Avulsas recorrentes
  await createTask({
    title: "Responder WhatsApp da Lab",
    objective_id: kmn.id,
    status: "agora",
    recurrence: "Diária",
    pos: 50,
  });
  await createTask({
    title: "Preparar as WBRs",
    objective_id: ext.id,
    status: "agora",
    recurrence: "Semanal",
    pos: 60,
  });
  await createTask({
    title: "Pagar contas do mês",
    objective_id: own.id,
    status: "agora",
    recurrence: "Mensal",
    pos: 70,
  });

  await addDiary(
    opp.id,
    "Catálogo do WhatsApp e comunicação prontos. Ads travados no mockup — ver a solução #1."
  );

  return { seeded: true };
}
