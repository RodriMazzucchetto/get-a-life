import type {
  RmOpportunity,
  RmSolution,
  RmTask,
  TreeObjective,
  TreeOpportunity,
  TreeSolution,
} from "./types.ts";

export function isArchived(item: { archived_at?: string | null }): boolean {
  return Boolean(item.archived_at);
}

/** No Rootmap, solução concluída ("done") corresponde ao status "validada". */
export function isSolutionDone(sol: Pick<RmSolution, "status">): boolean {
  return sol.status === "validada";
}

/** Problema / oportunidade resolvido — some da vista padrão, como soluções concluídas. */
export function isOpportunityResolved(
  opp: Pick<RmOpportunity, "status">
): boolean {
  return opp.status === "resolvido";
}

export function isSolutionActiveForFocus(sol: RmSolution): boolean {
  return (
    !isArchived(sol) &&
    sol.status !== "validada" &&
    sol.status !== "descartada"
  );
}

export function isOpportunityActiveForFocus(opp: RmOpportunity): boolean {
  return !isArchived(opp) && !isOpportunityResolved(opp);
}

export type VisibleOpportunity = TreeOpportunity & {
  hiddenDoneSolutionsCount: number;
};

export type VisibleObjective = Omit<TreeObjective, "opportunities"> & {
  opportunities: VisibleOpportunity[];
};

export function filterTreeForArvores(
  objectives: TreeObjective[],
  opts: {
    showDoneSolutions: boolean;
    showResolvedOpportunities?: boolean;
  }
): VisibleObjective[] {
  const showResolved = opts.showResolvedOpportunities ?? false;
  return objectives.map((ob) => ({
    ...ob,
    opportunities: ob.opportunities
      .filter((opp) => !isArchived(opp))
      .filter((opp) => showResolved || !isOpportunityResolved(opp))
      .map((opp) => {
        const nonArchivedSolutions = opp.solutions.filter(
          (sol) => !isArchived(sol)
        );
        const hiddenDoneSolutionsCount = opts.showDoneSolutions
          ? 0
          : nonArchivedSolutions.filter((sol) => isSolutionDone(sol)).length;

        const solutions: TreeSolution[] = nonArchivedSolutions
          .filter((sol) => opts.showDoneSolutions || !isSolutionDone(sol))
          .map((sol) => ({
            ...sol,
            tasks: sol.tasks.filter((t) => !isArchived(t)),
          }));

        return {
          ...opp,
          solutions,
          hiddenDoneSolutionsCount,
        };
      }),
  }));
}

/** Total de soluções concluídas (não arquivadas) dentro de problemas ativos. */
export function countDoneSolutions(objectives: TreeObjective[]): number {
  let count = 0;
  for (const ob of objectives) {
    for (const opp of ob.opportunities) {
      if (isArchived(opp) || isOpportunityResolved(opp)) continue;
      for (const sol of opp.solutions) {
        if (!isArchived(sol) && isSolutionDone(sol)) count += 1;
      }
    }
  }
  return count;
}

/** Total de problemas resolvidos (não arquivados) nos objetivos dados. */
export function countResolvedOpportunities(
  objectives: TreeObjective[]
): number {
  let count = 0;
  for (const ob of objectives) {
    for (const opp of ob.opportunities) {
      if (!isArchived(opp) && isOpportunityResolved(opp)) count += 1;
    }
  }
  return count;
}

export type ArchivedItemKind = "opp" | "sol" | "task";

export type ArchivedTreeItem = {
  kind: ArchivedItemKind;
  id: string;
  title: string;
  archivedAt: string;
  objectiveTag: string;
  objectiveColor: string;
  breadcrumb: string;
  meta: string | null;
};

/**
 * Lista itens arquivados (problemas, soluções e tasks) dentro dos objetivos
 * selecionados, ordenados do mais recentemente arquivado ao mais antigo.
 */
export function collectArchivedItems(
  objectives: TreeObjective[]
): ArchivedTreeItem[] {
  const items: ArchivedTreeItem[] = [];

  for (const ob of objectives) {
    for (const opp of ob.opportunities) {
      if (opp.archived_at) {
        const solCount = opp.solutions.length;
        const taskCount = opp.solutions.reduce(
          (acc, s) => acc + s.tasks.length,
          0
        );
        items.push({
          kind: "opp",
          id: opp.id,
          title: opp.title,
          archivedAt: opp.archived_at,
          objectiveTag: ob.tag,
          objectiveColor: ob.color,
          breadcrumb: ob.title,
          meta:
            solCount > 0 || taskCount > 0
              ? `${solCount} solução${solCount === 1 ? "" : "ões"} · ${taskCount} task${taskCount === 1 ? "" : "s"}`
              : null,
        });
      }

      for (const sol of opp.solutions) {
        if (sol.archived_at) {
          const taskCount = sol.tasks.length;
          items.push({
            kind: "sol",
            id: sol.id,
            title: sol.title,
            archivedAt: sol.archived_at,
            objectiveTag: ob.tag,
            objectiveColor: ob.color,
            breadcrumb: opp.title,
            meta:
              taskCount > 0
                ? `${taskCount} task${taskCount === 1 ? "" : "s"}`
                : null,
          });
        }

        for (const task of sol.tasks) {
          if (task.archived_at) {
            items.push({
              kind: "task",
              id: task.id,
              title: task.title,
              archivedAt: task.archived_at,
              objectiveTag: ob.tag,
              objectiveColor: ob.color,
              breadcrumb: `${opp.title} › ${sol.title}`,
              meta: task.kind === "teste" ? "Teste" : null,
            });
          }
        }
      }
    }
  }

  return items.sort((a, b) => b.archivedAt.localeCompare(a.archivedAt));
}

/** Tasks visíveis na tela Foco (exclui tasks arquivadas ou de pais arquivados/resolvidos). */
export function filterActiveTasksForFoco(
  tree: TreeObjective[],
  tasks: RmTask[]
): RmTask[] {
  const hiddenSolutionIds = new Set<string>();
  for (const ob of tree) {
    for (const opp of ob.opportunities) {
      const oppHidden = !isOpportunityActiveForFocus(opp);
      for (const sol of opp.solutions) {
        if (oppHidden || isArchived(sol)) {
          hiddenSolutionIds.add(sol.id);
        }
      }
    }
  }
  return tasks.filter(
    (t) =>
      !isArchived(t) &&
      (!t.solution_id || !hiddenSolutionIds.has(t.solution_id))
  );
}

/** Problema e solução em foco para Foco / Objetivos (ignora arquivados, resolvidos e soluções concluídas/descartadas). */
export function pickFocusForObjective(ob: TreeObjective): {
  opportunity: TreeOpportunity | undefined;
  solution: TreeSolution | undefined;
  doneTasks: number;
  totalTasks: number;
} {
  const activeOpps = ob.opportunities.filter((o) =>
    isOpportunityActiveForFocus(o)
  );
  const opportunity =
    activeOpps.find((o) => o.is_focus) ?? activeOpps[0];
  const activeSols =
    opportunity?.solutions.filter((s) => isSolutionActiveForFocus(s)) ?? [];
  const solution =
    activeSols.find((s) => s.is_focus) ?? activeSols[0];
  const activeTasks = solution?.tasks.filter((t) => !isArchived(t)) ?? [];
  return {
    opportunity,
    solution,
    doneTasks: activeTasks.filter((t) => t.completed).length,
    totalTasks: activeTasks.length,
  };
}

export function splitOpportunitySolutions(solutions: RmSolution[]): {
  active: RmSolution[];
  done: RmSolution[];
  archivedCount: number;
} {
  const active: RmSolution[] = [];
  const done: RmSolution[] = [];
  let archivedCount = 0;
  for (const sol of solutions) {
    if (isArchived(sol)) {
      archivedCount += 1;
    } else if (isSolutionDone(sol)) {
      done.push(sol);
    } else {
      active.push(sol);
    }
  }
  return { active, done, archivedCount };
}

export function isOpportunityArchived(opp: RmOpportunity): boolean {
  return isArchived(opp);
}
