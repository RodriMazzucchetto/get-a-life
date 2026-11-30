import { isArchived, isSolutionActiveForFocus } from "./treeVisibility.ts";
import type {
  RmTask,
  TreeObjective,
  TreeOpportunity,
  TreeSolution,
} from "./types.ts";

export type TaskAssignmentPatch = {
  objective_id: string | null;
  solution_id: string | null;
  assumption_id: string | null;
};

export function findObjectiveForSolution(
  tree: TreeObjective[],
  solutionId: string | null
): TreeObjective | null {
  if (!solutionId) return null;
  return (
    tree.find((ob) =>
      ob.opportunities.some((opp) =>
        opp.solutions.some((sol) => sol.id === solutionId)
      )
    ) ?? null
  );
}

export function resolveTaskObjectiveId(
  tree: TreeObjective[],
  task: Pick<RmTask, "objective_id" | "solution_id">
): string | null {
  if (task.solution_id) {
    const ob = findObjectiveForSolution(tree, task.solution_id);
    if (ob) return ob.id;
  }
  return task.objective_id ?? null;
}

/**
 * Monta o patch para mover uma task entre "Geral" (null) e um objetivo da árvore.
 * Ao trocar de objetivo (ou voltar para Geral), desvincula solução e premissa
 * para evitar referências cruzadas entre objetivos.
 */
export function buildObjectiveAssignmentPatch(
  tree: TreeObjective[],
  task: Pick<RmTask, "objective_id" | "solution_id">,
  nextObjectiveId: string | null
): TaskAssignmentPatch | null {
  const currentObjectiveId = resolveTaskObjectiveId(tree, task);
  if (nextObjectiveId === currentObjectiveId) {
    if (nextObjectiveId === null && (task.solution_id || task.objective_id)) {
      return { objective_id: null, solution_id: null, assumption_id: null };
    }
    return null;
  }
  return {
    objective_id: nextObjectiveId,
    solution_id: null,
    assumption_id: null,
  };
}

/**
 * Monta o patch para vincular/desvincular uma task a uma solução específica
 * dentro da árvore (garantindo que objective_id fique alinhado ao objetivo pai).
 */
export function buildSolutionAssignmentPatch(
  tree: TreeObjective[],
  task: Pick<RmTask, "objective_id" | "solution_id">,
  nextSolutionId: string | null
): TaskAssignmentPatch | null {
  if (nextSolutionId === (task.solution_id ?? null)) return null;

  if (nextSolutionId === null) {
    return {
      objective_id: resolveTaskObjectiveId(tree, task),
      solution_id: null,
      assumption_id: null,
    };
  }

  const ownerObjective = findObjectiveForSolution(tree, nextSolutionId);
  if (!ownerObjective) return null;

  return {
    objective_id: ownerObjective.id,
    solution_id: nextSolutionId,
    assumption_id: null,
  };
}

export type AssignableSolutionGroup = {
  opportunity: TreeOpportunity;
  solutions: TreeSolution[];
};

/**
 * Lista problemas e soluções selecionáveis para vincular uma task dentro de um objetivo.
 * Inclui soluções ativas (não arquivadas, não concluídas/descartadas) e mantém
 * a solução atual caso já esteja vinculada.
 */
export function listAssignableSolutionsForObjective(
  objective: TreeObjective,
  currentSolutionId: string | null
): AssignableSolutionGroup[] {
  const groups: AssignableSolutionGroup[] = [];

  for (const opp of objective.opportunities) {
    const oppHasCurrent =
      Boolean(currentSolutionId) &&
      opp.solutions.some((s) => s.id === currentSolutionId);
    if (isArchived(opp) && !oppHasCurrent) continue;

    const solutions = opp.solutions.filter(
      (s) => isSolutionActiveForFocus(s) || s.id === currentSolutionId
    );
    if (solutions.length > 0) {
      groups.push({ opportunity: opp, solutions });
    }
  }

  return groups;
}

/**
 * Sincroniza uma task atualizada na árvore em memória, inclusive quando
 * solution_id muda (entra na nova solução, sai da antiga ou apenas atualiza campos).
 */
export function syncTaskInTree(
  tree: TreeObjective[],
  updatedTask: RmTask
): TreeObjective[] {
  return tree.map((ob) => ({
    ...ob,
    opportunities: ob.opportunities.map((opp) => ({
      ...opp,
      solutions: opp.solutions.map((sol) => {
        const had = sol.tasks.some((t) => t.id === updatedTask.id);
        const shouldHave = updatedTask.solution_id === sol.id;

        if (!had && !shouldHave) return sol;

        if (had && !shouldHave) {
          return {
            ...sol,
            tasks: sol.tasks.filter((t) => t.id !== updatedTask.id),
          };
        }

        if (had && shouldHave) {
          return {
            ...sol,
            tasks: sol.tasks
              .map((t) => (t.id === updatedTask.id ? updatedTask : t))
              .sort((a, b) => a.pos - b.pos),
          };
        }

        return {
          ...sol,
          tasks: [...sol.tasks, updatedTask].sort((a, b) => a.pos - b.pos),
        };
      }),
    })),
  }));
}
