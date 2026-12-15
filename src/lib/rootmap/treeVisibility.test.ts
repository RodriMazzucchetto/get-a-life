import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  collectArchivedItems,
  countDoneSolutions,
  countResolvedOpportunities,
  filterActiveTasksForFoco,
  filterTreeForArvores,
  pickFocusForObjective,
  splitOpportunitySolutions,
} from "./treeVisibility.ts";
import type {
  RmSolution,
  RmTask,
  TreeObjective,
  TreeOpportunity,
  TreeSolution,
} from "./types.ts";

const NOW = "2026-11-30T12:00:00.000Z";

function makeTask(overrides: Partial<RmTask> = {}): RmTask {
  return {
    id: "t-1",
    user_id: "u-1",
    objective_id: "ob-1",
    solution_id: "s-1",
    assumption_id: null,
    title: "Task ativa",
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
    archived_at: null,
    pos: 1000,
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  };
}

function makeSol(overrides: Partial<TreeSolution> = {}): TreeSolution {
  return {
    id: "s-1",
    user_id: "u-1",
    opportunity_id: "op-1",
    title: "Solução ativa",
    description: null,
    status: "agora",
    is_focus: false,
    focused_at: null,
    validated_at: null,
    archived_at: null,
    pos: 1000,
    created_at: NOW,
    updated_at: NOW,
    assumptions: [],
    tasks: [],
    ...overrides,
  };
}

function makeOpp(overrides: Partial<TreeOpportunity> = {}): TreeOpportunity {
  return {
    id: "op-1",
    user_id: "u-1",
    objective_id: "ob-1",
    title: "Problema ativo",
    description: null,
    success_signal: null,
    status: "agora",
    is_focus: false,
    archived_at: null,
    pos: 1000,
    created_at: NOW,
    updated_at: NOW,
    solutions: [],
    ...overrides,
  };
}

function makeObj(overrides: Partial<TreeObjective> = {}): TreeObjective {
  return {
    id: "ob-1",
    user_id: "u-1",
    company_id: "c-1",
    tag: "KMN",
    title: "Crescer pedidos",
    description: null,
    metric: null,
    color: "#000",
    soft_color: "#eee",
    pos: 1000,
    created_at: NOW,
    updated_at: NOW,
    opportunities: [],
    ...overrides,
  };
}

describe("filterTreeForArvores — concluídas, resolvidos e arquivados", () => {
  it("oculta soluções validada na visualização padrão e contabiliza ocultas", () => {
    const tree = [
      makeObj({
        opportunities: [
          makeOpp({
            solutions: [
              makeSol({ id: "s-active", status: "agora" }),
              makeSol({ id: "s-done", status: "validada", validated_at: NOW }),
            ],
          }),
        ],
      }),
    ];

    const defaultView = filterTreeForArvores(tree, {
      showDoneSolutions: false,
    });
    assert.deepEqual(
      defaultView[0].opportunities[0].solutions.map((s) => s.id),
      ["s-active"]
    );
    assert.equal(defaultView[0].opportunities[0].hiddenDoneSolutionsCount, 1);
    assert.equal(countDoneSolutions(tree), 1);

    const withDone = filterTreeForArvores(tree, { showDoneSolutions: true });
    assert.deepEqual(
      withDone[0].opportunities[0].solutions.map((s) => s.id),
      ["s-active", "s-done"]
    );
    assert.equal(withDone[0].opportunities[0].hiddenDoneSolutionsCount, 0);
  });

  it("oculta problemas resolvidos na visualização padrão e recupera com o toggle", () => {
    const tree = [
      makeObj({
        opportunities: [
          makeOpp({ id: "op-active", status: "agora" }),
          makeOpp({ id: "op-resolved", status: "resolvido" }),
        ],
      }),
    ];

    const defaultView = filterTreeForArvores(tree, {
      showDoneSolutions: false,
      showResolvedOpportunities: false,
    });
    assert.deepEqual(
      defaultView[0].opportunities.map((o) => o.id),
      ["op-active"]
    );
    assert.equal(countResolvedOpportunities(tree), 1);

    const withResolved = filterTreeForArvores(tree, {
      showDoneSolutions: false,
      showResolvedOpportunities: true,
    });
    assert.deepEqual(
      withResolved[0].opportunities.map((o) => o.id),
      ["op-active", "op-resolved"]
    );
  });

  it("oculta problemas, soluções e tasks arquivados da árvore padrão", () => {
    const tree = [
      makeObj({
        opportunities: [
          makeOpp({
            id: "op-active",
            solutions: [
              makeSol({
                id: "s-active",
                tasks: [
                  makeTask({ id: "t-active" }),
                  makeTask({ id: "t-arch", archived_at: NOW }),
                ],
              }),
              makeSol({ id: "s-arch", archived_at: NOW }),
            ],
          }),
          makeOpp({
            id: "op-arch",
            archived_at: NOW,
            solutions: [makeSol({ id: "s-done-in-arch-opp", status: "validada" })],
          }),
        ],
      }),
    ];

    const view = filterTreeForArvores(tree, { showDoneSolutions: false });
    assert.deepEqual(
      view[0].opportunities.map((o) => o.id),
      ["op-active"]
    );
    assert.deepEqual(
      view[0].opportunities[0].solutions.map((s) => s.id),
      ["s-active"]
    );
    assert.deepEqual(
      view[0].opportunities[0].solutions[0].tasks.map((t) => t.id),
      ["t-active"]
    );
    // Solução concluída dentro de problema arquivado não entra na contagem ativa de concluídas
    assert.equal(countDoneSolutions(tree), 0);
  });
});

describe("collectArchivedItems — recuperação", () => {
  it("lista problema, solução e task arquivados em ordem reversa de arquivamento", () => {
    const tree = [
      makeObj({
        opportunities: [
          makeOpp({
            id: "op-1",
            title: "Problema 1",
            solutions: [
              makeSol({
                id: "s-1",
                title: "Solução 1",
                tasks: [
                  makeTask({
                    id: "t-arch",
                    title: "Task arquivada",
                    archived_at: "2026-11-30T10:00:00.000Z",
                  }),
                ],
              }),
              makeSol({
                id: "s-arch",
                title: "Solução arquivada",
                archived_at: "2026-11-30T11:00:00.000Z",
              }),
            ],
          }),
          makeOpp({
            id: "op-arch",
            title: "Problema arquivado",
            archived_at: "2026-11-30T12:00:00.000Z",
          }),
        ],
      }),
    ];

    const archived = collectArchivedItems(tree);
    assert.deepEqual(
      archived.map((x) => `${x.kind}:${x.id}`),
      ["opp:op-arch", "sol:s-arch", "task:t-arch"]
    );
    assert.equal(archived[2].breadcrumb, "Problema 1 › Solução 1");
  });
});

describe("Foco e painel do problema", () => {
  it("exclui tasks arquivadas e tasks de solução/problema arquivados da fila de Foco", () => {
    const tActive = makeTask({ id: "t-1", solution_id: "s-1" });
    const tArch = makeTask({ id: "t-2", solution_id: "s-1", archived_at: NOW });
    const tInArchSol = makeTask({ id: "t-3", solution_id: "s-arch" });
    const tInArchOpp = makeTask({ id: "t-4", solution_id: "s-in-arch-opp" });
    const tLoose = makeTask({ id: "t-5", solution_id: null });

    const tree = [
      makeObj({
        opportunities: [
          makeOpp({
            id: "op-1",
            solutions: [
              makeSol({ id: "s-1", tasks: [tActive, tArch] }),
              makeSol({ id: "s-arch", archived_at: NOW, tasks: [tInArchSol] }),
            ],
          }),
          makeOpp({
            id: "op-arch",
            archived_at: NOW,
            solutions: [
              makeSol({ id: "s-in-arch-opp", tasks: [tInArchOpp] }),
            ],
          }),
        ],
      }),
    ];

    const visible = filterActiveTasksForFoco(tree, [
      tActive,
      tArch,
      tInArchSol,
      tInArchOpp,
      tLoose,
    ]);
    assert.deepEqual(
      visible.map((t) => t.id),
      ["t-1", "t-5"]
    );
  });

  it("pickFocusForObjective ignora arquivados, resolvidos e soluções concluídas/descartadas", () => {
    const ob = makeObj({
      opportunities: [
        makeOpp({ id: "op-arch", is_focus: true, archived_at: NOW }),
        makeOpp({ id: "op-resolved", is_focus: true, status: "resolvido" }),
        makeOpp({
          id: "op-2",
          solutions: [
            makeSol({ id: "s-done", status: "validada", is_focus: true }),
            makeSol({ id: "s-arch", archived_at: NOW }),
            makeSol({
              id: "s-live",
              status: "agora",
              tasks: [
                makeTask({ id: "t-done", completed: true }),
                makeTask({ id: "t-open", completed: false }),
                makeTask({ id: "t-arch", archived_at: NOW }),
              ],
            }),
          ],
        }),
      ],
    });

    const picked = pickFocusForObjective(ob);
    assert.equal(picked.opportunity?.id, "op-2");
    assert.equal(picked.solution?.id, "s-live");
    assert.equal(picked.doneTasks, 1);
    assert.equal(picked.totalTasks, 2);
  });

  it("filterActiveTasksForFoco exclui tasks de problemas resolvidos", () => {
    const tActive = makeTask({ id: "t-1", solution_id: "s-1" });
    const tInResolved = makeTask({ id: "t-2", solution_id: "s-resolved" });
    const tree = [
      makeObj({
        opportunities: [
          makeOpp({
            id: "op-1",
            solutions: [makeSol({ id: "s-1", tasks: [tActive] })],
          }),
          makeOpp({
            id: "op-resolved",
            status: "resolvido",
            solutions: [
              makeSol({ id: "s-resolved", tasks: [tInResolved] }),
            ],
          }),
        ],
      }),
    ];
    const visible = filterActiveTasksForFoco(tree, [tActive, tInResolved]);
    assert.deepEqual(
      visible.map((t) => t.id),
      ["t-1"]
    );
  });

  it("splitOpportunitySolutions separa ativas, concluídas e conta arquivadas", () => {
    const list: RmSolution[] = [
      makeSol({ id: "a", status: "agora" }),
      makeSol({ id: "d", status: "validada" }),
      makeSol({ id: "x", archived_at: NOW }),
    ];
    const res = splitOpportunitySolutions(list);
    assert.deepEqual(
      res.active.map((s) => s.id),
      ["a"]
    );
    assert.deepEqual(
      res.done.map((s) => s.id),
      ["d"]
    );
    assert.equal(res.archivedCount, 1);
  });
});
