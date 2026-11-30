import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildObjectiveAssignmentPatch,
  buildSolutionAssignmentPatch,
  listAssignableSolutionsForObjective,
  resolveTaskObjectiveId,
  syncTaskInTree,
} from "./taskAssignment.ts";
import type { RmTask, TreeObjective } from "./types.ts";

function makeTask(overrides: Partial<RmTask> = {}): RmTask {
  return {
    id: "t-1",
    user_id: "u-1",
    objective_id: null,
    solution_id: null,
    assumption_id: null,
    title: "Task teste",
    notes: null,
    kind: "entrega",
    status: "agora",
    hypothesis: null,
    test_result: null,
    wait_reason: null,
    recurrence: null,
    due_date: null,
    completed: false,
    completed_at: null,
    pos: 1000,
    created_at: "2026-11-01T10:00:00Z",
    updated_at: "2026-11-01T10:00:00Z",
    archived_at: null,
    ...overrides,
  };
}

function makeTree(): TreeObjective[] {
  return [
    {
      id: "ob-kmn",
      user_id: "u-1",
      company_id: "c-kmn",
      tag: "KMN",
      title: "Ganhar market share",
      description: null,
      metric: null,
      color: "#d97706",
      soft_color: "#fef3c7",
      pos: 1000,
      created_at: "2026-11-01T10:00:00Z",
      updated_at: "2026-11-01T10:00:00Z",
      opportunities: [
        {
          id: "opp-1",
          user_id: "u-1",
          objective_id: "ob-kmn",
          title: "Problema 1",
          description: null,
          status: "agora",
          is_focus: true,
          success_signal: null,
          pos: 1000,
          created_at: "2026-11-01T10:00:00Z",
          updated_at: "2026-11-01T10:00:00Z",
          archived_at: null,
          solutions: [
            {
              id: "sol-1",
              user_id: "u-1",
              opportunity_id: "opp-1",
              title: "Solução ativa",
              description: null,
              status: "agora",
              is_focus: true,
              focused_at: "2026-11-01T10:00:00Z",
              validated_at: null,
              pos: 1000,
              created_at: "2026-11-01T10:00:00Z",
              updated_at: "2026-11-01T10:00:00Z",
              archived_at: null,
              assumptions: [],
              tasks: [],
            },
            {
              id: "sol-done",
              user_id: "u-1",
              opportunity_id: "opp-1",
              title: "Solução concluída",
              description: null,
              status: "validada",
              is_focus: false,
              focused_at: null,
              validated_at: "2026-11-02T10:00:00Z",
              pos: 2000,
              created_at: "2026-11-01T10:00:00Z",
              updated_at: "2026-11-01T10:00:00Z",
              archived_at: null,
              assumptions: [],
              tasks: [],
            },
          ],
        },
      ],
    },
    {
      id: "ob-ext",
      user_id: "u-1",
      company_id: "c-ext",
      tag: "EXT",
      title: "Reduzir suporte",
      description: null,
      metric: null,
      color: "#6d28d9",
      soft_color: "#ede9fe",
      pos: 2000,
      created_at: "2026-11-01T10:00:00Z",
      updated_at: "2026-11-01T10:00:00Z",
      opportunities: [
        {
          id: "opp-2",
          user_id: "u-1",
          objective_id: "ob-ext",
          title: "Problema EXT",
          description: null,
          status: "agora",
          is_focus: true,
          success_signal: null,
          pos: 1000,
          created_at: "2026-11-01T10:00:00Z",
          updated_at: "2026-11-01T10:00:00Z",
          archived_at: null,
          solutions: [
            {
              id: "sol-2",
              user_id: "u-1",
              opportunity_id: "opp-2",
              title: "Playbook CS",
              description: null,
              status: "agora",
              is_focus: true,
              focused_at: "2026-11-01T10:00:00Z",
              validated_at: null,
              pos: 1000,
              created_at: "2026-11-01T10:00:00Z",
              updated_at: "2026-11-01T10:00:00Z",
              archived_at: null,
              assumptions: [],
              tasks: [],
            },
          ],
        },
      ],
    },
  ];
}

describe("taskAssignment — atribuição de objetivo/tag e solução", () => {
  it("tira task de Geral atribuindo a um objetivo específico", () => {
    const tree = makeTree();
    const task = makeTask({ objective_id: null, solution_id: null });
    const patch = buildObjectiveAssignmentPatch(tree, task, "ob-kmn");
    assert.deepEqual(patch, {
      objective_id: "ob-kmn",
      solution_id: null,
      assumption_id: null,
    });
  });

  it("ao trocar de objetivo, limpa solution_id e assumption_id anteriores", () => {
    const tree = makeTree();
    const task = makeTask({
      objective_id: "ob-kmn",
      solution_id: "sol-1",
      assumption_id: "ass-1",
    });
    const patch = buildObjectiveAssignmentPatch(tree, task, "ob-ext");
    assert.deepEqual(patch, {
      objective_id: "ob-ext",
      solution_id: null,
      assumption_id: null,
    });
  });

  it("ao mover de volta para Geral (null), limpa objective_id, solution_id e assumption_id", () => {
    const tree = makeTree();
    const task = makeTask({
      objective_id: "ob-kmn",
      solution_id: "sol-1",
      assumption_id: "ass-1",
    });
    const patch = buildObjectiveAssignmentPatch(tree, task, null);
    assert.deepEqual(patch, {
      objective_id: null,
      solution_id: null,
      assumption_id: null,
    });
  });

  it("retorna null se o objetivo escolhido já é o atual", () => {
    const tree = makeTree();
    const task = makeTask({ objective_id: "ob-kmn", solution_id: "sol-1" });
    assert.equal(buildObjectiveAssignmentPatch(tree, task, "ob-kmn"), null);
    assert.equal(resolveTaskObjectiveId(tree, task), "ob-kmn");
  });

  it("vincula task a uma solução e alinha objective_id ao pai", () => {
    const tree = makeTree();
    const task = makeTask({ objective_id: null, solution_id: null });
    const patch = buildSolutionAssignmentPatch(tree, task, "sol-2");
    assert.deepEqual(patch, {
      objective_id: "ob-ext",
      solution_id: "sol-2",
      assumption_id: null,
    });
  });

  it("desvincula solução mantendo o objective_id atual", () => {
    const tree = makeTree();
    const task = makeTask({ objective_id: "ob-kmn", solution_id: "sol-1" });
    const patch = buildSolutionAssignmentPatch(tree, task, null);
    assert.deepEqual(patch, {
      objective_id: "ob-kmn",
      solution_id: null,
      assumption_id: null,
    });
  });

  it("listAssignableSolutionsForObjective oculta concluídas mas preserva a atual se vinculada", () => {
    const tree = makeTree();
    const kmn = tree[0];

    const withoutCurrent = listAssignableSolutionsForObjective(kmn, null);
    assert.deepEqual(
      withoutCurrent[0].solutions.map((s) => s.id),
      ["sol-1"]
    );

    const withDoneCurrent = listAssignableSolutionsForObjective(kmn, "sol-done");
    assert.deepEqual(
      withDoneCurrent[0].solutions.map((s) => s.id),
      ["sol-1", "sol-done"]
    );
  });

  it("syncTaskInTree adiciona, move e remove a task nos galhos de solução", () => {
    const tree = makeTree();
    const t = makeTask({ id: "t-move", objective_id: "ob-kmn", solution_id: "sol-1" });

    const added = syncTaskInTree(tree, t);
    assert.deepEqual(
      added[0].opportunities[0].solutions[0].tasks.map((x) => x.id),
      ["t-move"]
    );

    const moved = syncTaskInTree(added, {
      ...t,
      objective_id: "ob-ext",
      solution_id: "sol-2",
    });
    assert.equal(moved[0].opportunities[0].solutions[0].tasks.length, 0);
    assert.deepEqual(
      moved[1].opportunities[0].solutions[0].tasks.map((x) => x.id),
      ["t-move"]
    );

    const detached = syncTaskInTree(moved, {
      ...t,
      objective_id: null,
      solution_id: null,
    });
    assert.equal(detached[1].opportunities[0].solutions[0].tasks.length, 0);
  });
});
