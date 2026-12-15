"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRootmapTree } from "@/contexts/RootmapTreeContext";
import { useRootmapModal } from "@/hooks/useRootmapModal";
import { ObjectiveEditorModal } from "@/components/rootmap/ObjectiveEditorModal";
import {
  archiveOpportunity,
  archiveSolution,
  archiveTask,
  createOpportunity,
  createSolution,
  createTask,
  deleteOpportunity,
  deleteTask,
  toggleTaskDone,
  updateOpportunityStatus,
  updateSolutionStatus,
} from "@/lib/rootmap/queries";
import {
  collectArchivedItems,
  countDoneSolutions,
  countResolvedOpportunities,
  filterTreeForArvores,
  isOpportunityResolved,
  isSolutionDone,
  type ArchivedTreeItem,
  type VisibleOpportunity,
} from "@/lib/rootmap/treeVisibility";
import type {
  RmTask,
  TreeObjective,
  TreeSolution,
} from "@/lib/rootmap/types";

const INK = "var(--rm-ink)";

function statusPill(st: string) {
  if (st === "agora") {
    return {
      label: "Agora",
      bg: INK,
      fg: "var(--rm-paper)",
      bd: INK,
    };
  }
  if (st === "proximo") {
    return {
      label: "Próximo",
      bg: "transparent",
      fg: INK,
      bd: INK,
    };
  }
  if (st === "validada") {
    return {
      label: "Concluída",
      bg: "oklch(0.5 0.13 150)",
      fg: "#fff",
      bd: "oklch(0.5 0.13 150)",
    };
  }
  if (st === "resolvido") {
    return {
      label: "Resolvido",
      bg: "oklch(0.5 0.13 150)",
      fg: "#fff",
      bd: "oklch(0.5 0.13 150)",
    };
  }
  if (st === "descartada") {
    return {
      label: "Descartada",
      bg: "transparent",
      fg: "var(--rm-muted)",
      bd: "var(--rm-line)",
    };
  }
  return {
    label: "Depois",
    bg: "transparent",
    fg: "var(--rm-muted)",
    bd: "#b9b0a2",
  };
}

function isFaded(st: string) {
  return st === "depois" || st === "descartada" || st === "resolvido";
}

function lineEnds(i: number, n: number) {
  return {
    top: i === 0 ? "32px" : "0",
    bottom: i === n - 1 ? "calc(100% - 34px)" : "0",
  };
}

function ArvoresInner() {
  const {
    tree,
    companies,
    loading,
    error,
    reload,
    patchOpportunity,
    patchSolution,
    patchTask,
    removeOpportunityLocal,
    removeTaskLocal,
  } = useRootmapTree();
  const { open } = useRootmapModal();
  const params = useSearchParams();
  const filterParam = params.get("obj");
  const [filter, setFilter] = useState<string>(filterParam ?? "all");
  const [showDoneSolutions, setShowDoneSolutions] = useState(false);
  const [showResolvedOpportunities, setShowResolvedOpportunities] =
    useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [editor, setEditor] = useState<
    null | { mode: "create" } | { mode: "edit"; objectiveId: string }
  >(null);
  const takenCompanyIds = tree
    .map((o) => o.company_id)
    .filter((id): id is string => Boolean(id));
  const editingObjective: TreeObjective | null =
    editor?.mode === "edit"
      ? (tree.find((o) => o.id === editor.objectiveId) ?? null)
      : null;

  const scopedObjectives = useMemo(
    () => (filter === "all" ? tree : tree.filter((o) => o.id === filter)),
    [tree, filter]
  );

  const visible = useMemo(
    () =>
      filterTreeForArvores(scopedObjectives, {
        showDoneSolutions,
        showResolvedOpportunities,
      }),
    [scopedObjectives, showDoneSolutions, showResolvedOpportunities]
  );

  const doneSolutionsCount = useMemo(
    () => countDoneSolutions(scopedObjectives),
    [scopedObjectives]
  );

  const resolvedOpportunitiesCount = useMemo(
    () => countResolvedOpportunities(scopedObjectives),
    [scopedObjectives]
  );

  const archivedItems = useMemo(
    () => collectArchivedItems(scopedObjectives),
    [scopedObjectives]
  );

  function isCollapsed(key: string, fallback = false) {
    return collapsed[key] ?? fallback;
  }
  function flip(key: string, cur: boolean) {
    setCollapsed((s) => ({ ...s, [key]: !cur }));
  }

  async function handleToggleOpportunityResolved(opp: VisibleOpportunity) {
    setActionError(null);
    const nextStatus = isOpportunityResolved(opp) ? "agora" : "resolvido";
    try {
      const patch = await updateOpportunityStatus(opp.id, nextStatus);
      patchOpportunity(opp.id, patch);
    } catch (e) {
      setActionError(
        e instanceof Error ? e.message : "Erro ao atualizar problema"
      );
    }
  }

  async function handleArchiveOpportunity(opp: VisibleOpportunity) {
    setActionError(null);
    try {
      const patch = await archiveOpportunity(opp.id, true);
      patchOpportunity(opp.id, patch);
    } catch (e) {
      setActionError(
        e instanceof Error ? e.message : "Erro ao arquivar problema"
      );
    }
  }

  async function handleDeleteOpportunity(opp: VisibleOpportunity) {
    if (
      !window.confirm(
        `Excluir o problema “${opp.title}” permanentemente? Suas soluções também serão removidas.`
      )
    ) {
      return;
    }
    setActionError(null);
    try {
      await deleteOpportunity(opp.id);
      removeOpportunityLocal(opp.id);
      await reload();
    } catch (e) {
      setActionError(
        e instanceof Error ? e.message : "Erro ao excluir problema"
      );
    }
  }

  async function handleToggleSolutionDone(sol: TreeSolution) {
    setActionError(null);
    const nextStatus = isSolutionDone(sol) ? "agora" : "validada";
    try {
      const patch = await updateSolutionStatus(sol.id, nextStatus);
      patchSolution(sol.id, patch);
    } catch (e) {
      setActionError(
        e instanceof Error ? e.message : "Erro ao atualizar solução"
      );
    }
  }

  async function handleArchiveSolution(sol: TreeSolution) {
    setActionError(null);
    try {
      const patch = await archiveSolution(sol.id, true);
      patchSolution(sol.id, patch);
    } catch (e) {
      setActionError(
        e instanceof Error ? e.message : "Erro ao arquivar solução"
      );
    }
  }

  async function handleArchiveTask(task: RmTask) {
    setActionError(null);
    try {
      const patch = await archiveTask(task.id, true);
      patchTask(task.id, patch);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Erro ao arquivar task");
    }
  }

  async function handleDeleteTask(task: RmTask) {
    if (!window.confirm(`Excluir “${task.title}” permanentemente?`)) return;
    setActionError(null);
    try {
      await deleteTask(task.id);
      removeTaskLocal(task.id);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Erro ao excluir task");
    }
  }

  async function handleRestoreArchived(item: ArchivedTreeItem) {
    setActionError(null);
    try {
      if (item.kind === "opp") {
        const patch = await archiveOpportunity(item.id, false);
        patchOpportunity(item.id, patch);
      } else if (item.kind === "sol") {
        const patch = await archiveSolution(item.id, false);
        patchSolution(item.id, patch);
      } else {
        const patch = await archiveTask(item.id, false);
        patchTask(item.id, patch);
      }
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Erro ao restaurar");
    }
  }

  async function handleDeleteArchived(item: ArchivedTreeItem) {
    if (item.kind === "sol") return;
    const label = item.kind === "opp" ? "o problema" : "a task";
    if (!window.confirm(`Excluir ${label} “${item.title}” permanentemente?`)) {
      return;
    }
    setActionError(null);
    try {
      if (item.kind === "opp") {
        await deleteOpportunity(item.id);
        removeOpportunityLocal(item.id);
        await reload();
      } else {
        await deleteTask(item.id);
        removeTaskLocal(item.id);
      }
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Erro ao excluir");
    }
  }

  if (loading) return <p className="rm-muted">A carregar Árvores…</p>;
  if (error) return <p className="text-red-700">{error}</p>;

  return (
    <div className="flex flex-col gap-[22px]">
      <header className="flex flex-wrap items-center gap-4">
        <h1 className="rm-display text-[42px] font-extrabold tracking-tight leading-none">
          Árvores
        </h1>
        <div className="ml-2.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            className="rm-pill"
            data-active={filter === "all"}
            onClick={() => setFilter("all")}
          >
            Todas
          </button>
          {tree.map((ob) => (
            <button
              key={ob.id}
              type="button"
              className="rm-pill"
              data-active={filter === ob.id}
              onClick={() => setFilter(ob.id)}
            >
              {ob.tag}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button
            type="button"
            className="rm-pill"
            data-active={showDoneSolutions}
            onClick={() => setShowDoneSolutions((v) => !v)}
          >
            Mostrar concluídas
            {doneSolutionsCount > 0 ? ` · ${doneSolutionsCount}` : ""}
          </button>
          <button
            type="button"
            className="rm-pill"
            data-active={showResolvedOpportunities}
            onClick={() => setShowResolvedOpportunities((v) => !v)}
          >
            Mostrar resolvidos
            {resolvedOpportunitiesCount > 0
              ? ` · ${resolvedOpportunitiesCount}`
              : ""}
          </button>
          <button
            type="button"
            className="rm-pill"
            data-active={showArchived}
            onClick={() => setShowArchived((v) => !v)}
          >
            Arquivados
            {archivedItems.length > 0 ? ` · ${archivedItems.length}` : ""}
          </button>
          <button
            type="button"
            className="rm-pill"
            onClick={() => setCollapsed({})}
          >
            Expandir tudo
          </button>
          <button
            type="button"
            className="rm-pill"
            onClick={() => {
              const keys: string[] = [];
              for (const ob of visible) {
                keys.push(`o:${ob.id}`);
                for (const opp of ob.opportunities) {
                  keys.push(`p:${opp.id}`);
                  for (const sol of opp.solutions) {
                    keys.push(`s:${sol.id}`);
                  }
                }
              }
              setCollapsed(Object.fromEntries(keys.map((k) => [k, true])));
            }}
          >
            Recolher tudo
          </button>
          <button
            type="button"
            className="rm-btn"
            onClick={() => setEditor({ mode: "create" })}
          >
            + Nova árvore
          </button>
        </div>
      </header>

      <p className="flex flex-wrap items-center gap-x-[18px] gap-y-1 text-[13px] text-[var(--rm-muted)]">
        <span className="font-bold text-[var(--rm-ink)]">Legenda</span>
        <span>▾ ▸ expandir/recolher</span>
        <span>#n = ordem</span>
        <span>★ = foco do nível</span>
        <span>esmaecido = depois</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="rm-test-badge">TESTE</span>
          task que valida uma premissa
        </span>
      </p>

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-[12px] border-2 border-[oklch(0.5_0.18_25)] bg-[var(--rm-card)] px-4 py-2.5 text-[14px] text-[oklch(0.45_0.18_25)]"
        >
          <span>{actionError}</span>
          <button
            type="button"
            className="text-[12px] font-bold uppercase"
            onClick={() => setActionError(null)}
          >
            Fechar
          </button>
        </div>
      )}

      {showArchived && (
        <section
          aria-label="Itens arquivados"
          className="rm-card flex flex-col gap-3 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="rm-display text-[20px] font-bold">Arquivados</h2>
              <span className="text-[13px] font-semibold text-[var(--rm-muted)]">
                {archivedItems.length} ite{archivedItems.length === 1 ? "m" : "ns"}
              </span>
            </div>
            <button
              type="button"
              className="text-[13px] font-bold text-[var(--rm-muted)] hover:underline"
              onClick={() => setShowArchived(false)}
            >
              Ocultar
            </button>
          </div>
          {archivedItems.length === 0 ? (
            <p className="text-[14px] text-[var(--rm-muted)]">
              Nenhum problema, solução ou task arquivado neste filtro.
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-[var(--rm-line-soft)]">
              {archivedItems.map((item) => (
                <div
                  key={`${item.kind}:${item.id}`}
                  className="flex flex-wrap items-center gap-3 py-2.5"
                >
                  <span className="rounded-md bg-[var(--rm-ink)] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--rm-paper)]">
                    {item.kind === "opp"
                      ? "Problema"
                      : item.kind === "sol"
                        ? "Solução"
                        : "Task"}
                  </span>
                  <span
                    className="rounded-md px-2 py-0.5 text-[10px] font-extrabold text-white"
                    style={{ background: item.objectiveColor }}
                  >
                    {item.objectiveTag}
                  </span>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => open(item.kind, item.id)}
                      className="text-left text-[14px] font-semibold hover:underline"
                    >
                      {item.title}
                    </button>
                    <div className="text-[12px] text-[var(--rm-muted)]">
                      {item.breadcrumb}
                      {item.meta ? ` · ${item.meta}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="rm-pill text-[12px]"
                      onClick={() => void handleRestoreArchived(item)}
                    >
                      Restaurar
                    </button>
                    {item.kind !== "sol" && (
                      <button
                        type="button"
                        className="text-[12px] font-bold text-[var(--rm-muted)] hover:text-[oklch(0.5_0.18_25)]"
                        onClick={() => void handleDeleteArchived(item)}
                      >
                        Excluir
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="flex flex-col gap-[30px] overflow-x-auto pb-4">
        {visible.map((ob, oi) => {
          const ok = `o:${ob.id}`;
          const oc = isCollapsed(ok, false);
          const nSol = ob.opportunities.reduce(
            (a, o) => a + o.solutions.length,
            0
          );
          const nHiddenDone = ob.opportunities.reduce(
            (a, o) => a + o.hiddenDoneSolutionsCount,
            0
          );
          const nTask = ob.opportunities.reduce(
            (a, o) =>
              a + o.solutions.reduce((b, s) => b + s.tasks.length, 0),
            0
          );
          return (
            <div key={ob.id} className="flex min-w-min items-start">
              {/* Objective */}
              <button
                type="button"
                onClick={() =>
                  setEditor({ mode: "edit", objectiveId: ob.id })
                }
                className="flex w-[220px] shrink-0 cursor-pointer flex-col gap-2 rounded-[14px] border-2 border-[var(--rm-ink)] p-3.5 text-left text-white shadow-[4px_4px_0_var(--rm-ink)] transition hover:brightness-110"
                style={{ background: ob.color }}
              >
                <div className="flex items-center gap-2 text-[12px] font-bold">
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      flip(ok, oc);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.stopPropagation();
                        flip(ok, oc);
                      }
                    }}
                    className="flex h-6 w-6 items-center justify-center rounded-md bg-white/20 text-[13px] text-white"
                    aria-label={oc ? "Expandir" : "Recolher"}
                  >
                    {oc ? "▸" : "▾"}
                  </span>
                  <span className="rounded-full bg-white/20 px-2 py-0.5">
                    #{oi + 1}
                  </span>
                  <span className="tracking-wider">OBJETIVO · {ob.tag}</span>
                </div>
                <div className="rm-display text-[20px] font-bold leading-tight">
                  {ob.title}
                </div>
                {ob.metric && (
                  <div className="text-[13px] font-semibold">{ob.metric}</div>
                )}
                {oc && (
                  <div className="border-t border-white/35 pt-2 text-[12px] font-semibold">
                    {ob.opportunities.length} problema
                    {ob.opportunities.length === 1 ? "" : "s"} · {nSol} solução
                    {nSol === 1 ? "" : "ões"} · {nTask} tasks
                    {nHiddenDone > 0
                      ? ` · ${nHiddenDone} concluída${nHiddenDone === 1 ? "" : "s"}`
                      : ""}
                  </div>
                )}
              </button>

              {!oc && (
                <>
                  <div className="mt-8 h-0.5 w-[26px] shrink-0 bg-[var(--rm-ink)]" />
                  <div className="flex flex-col">
                    {ob.opportunities.map((opp, i) => (
                      <OpportunityBranch
                        key={opp.id}
                        obColor={ob.color}
                        obSoft={ob.soft_color}
                        objectiveId={ob.id}
                        opp={opp}
                        index={i}
                        total={ob.opportunities.length}
                        flip={flip}
                        isCollapsed={isCollapsed}
                        open={open}
                        reload={reload}
                        onShowDoneSolutions={() => setShowDoneSolutions(true)}
                        onToggleOpportunityResolved={
                          handleToggleOpportunityResolved
                        }
                        onArchiveOpportunity={handleArchiveOpportunity}
                        onDeleteOpportunity={handleDeleteOpportunity}
                        onToggleSolutionDone={handleToggleSolutionDone}
                        onArchiveSolution={handleArchiveSolution}
                        onArchiveTask={handleArchiveTask}
                        onDeleteTask={handleDeleteTask}
                      />
                    ))}
                    <button
                      type="button"
                      className="pl-[26px] text-left text-[13px] font-bold text-[var(--rm-muted-2)]"
                      onClick={async () => {
                        const title = window.prompt(
                          "Novo problema / oportunidade"
                        );
                        if (!title) return;
                        await createOpportunity({
                          objective_id: ob.id,
                          title,
                        });
                        await reload();
                      }}
                    >
                      + Problema / Oportunidade
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {editor && (editor.mode === "create" || editingObjective) && (
        <ObjectiveEditorModal
          mode={editor.mode}
          objective={editingObjective}
          companies={companies}
          takenCompanyIds={takenCompanyIds}
          nextPos={(tree.length + 1) * 1000}
          onClose={() => setEditor(null)}
          onSaved={reload}
        />
      )}
    </div>
  );
}

function OpportunityBranch({
  obColor,
  obSoft,
  objectiveId,
  opp,
  index,
  total,
  flip,
  isCollapsed,
  open,
  reload,
  onShowDoneSolutions,
  onToggleOpportunityResolved,
  onArchiveOpportunity,
  onDeleteOpportunity,
  onToggleSolutionDone,
  onArchiveSolution,
  onArchiveTask,
  onDeleteTask,
}: {
  obColor: string;
  obSoft: string;
  objectiveId: string;
  opp: VisibleOpportunity;
  index: number;
  total: number;
  flip: (key: string, cur: boolean) => void;
  isCollapsed: (key: string, fallback?: boolean) => boolean;
  open: (kind: "opp" | "sol" | "task", id: string) => void;
  reload: () => Promise<void>;
  onShowDoneSolutions: () => void;
  onToggleOpportunityResolved: (opp: VisibleOpportunity) => Promise<void>;
  onArchiveOpportunity: (opp: VisibleOpportunity) => Promise<void>;
  onDeleteOpportunity: (opp: VisibleOpportunity) => Promise<void>;
  onToggleSolutionDone: (sol: TreeSolution) => Promise<void>;
  onArchiveSolution: (sol: TreeSolution) => Promise<void>;
  onArchiveTask: (task: RmTask) => Promise<void>;
  onDeleteTask: (task: RmTask) => Promise<void>;
}) {
  const pk = `p:${opp.id}`;
  const pc = isCollapsed(pk, opp.status === "depois");
  const ends = lineEnds(index, total);
  const pill = statusPill(opp.status);
  const faded = isFaded(opp.status);
  const oppResolved = isOpportunityResolved(opp);

  return (
    <div
      className="relative flex items-start pb-4 pl-[26px]"
      style={{ opacity: faded ? 0.55 : 1 }}
    >
      <div
        className="absolute left-0 w-0.5 bg-[var(--rm-ink)]"
        style={{ top: ends.top, bottom: ends.bottom }}
      />
      <div className="absolute left-0 top-8 h-0.5 w-[26px] bg-[var(--rm-ink)]" />

      <div
        role="button"
        tabIndex={0}
        onClick={() => open("opp", opp.id)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            open("opp", opp.id);
          }
        }}
        className="rm-node-card flex w-[270px] shrink-0 cursor-pointer flex-col gap-1.5 rounded-[12px] border-2 border-[var(--rm-ink)] bg-[var(--rm-card)] px-3.5 py-2.5 text-left"
        style={{
          boxShadow: opp.is_focus ? `4px 4px 0 ${obColor}` : undefined,
        }}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              flip(pk, pc);
            }}
            aria-label={pc ? "Expandir problema" : "Recolher problema"}
            className="flex h-[22px] w-[22px] items-center justify-center rounded-md border-[1.5px] border-[var(--rm-ink)] text-[11px]"
          >
            {pc ? "▸" : "▾"}
          </button>
          <span
            className="text-[12px] font-extrabold"
            style={{ color: obColor }}
          >
            #{index + 1}
          </span>
          <span className="text-[10px] font-bold tracking-wide text-[var(--rm-muted)]">
            PROBLEMA / OPORT.
          </span>
          {opp.is_focus && (
            <span className="ml-auto text-[15px]" style={{ color: obColor }}>
              ★
            </span>
          )}
          <span
            className={`rounded-full border-[1.5px] px-2 py-0.5 text-[11px] font-bold ${opp.is_focus ? "" : "ml-auto"}`}
            style={{
              background: pill.bg,
              color: pill.fg,
              borderColor: pill.bd,
            }}
          >
            {pill.label}
          </span>
        </div>
        <div className="text-[14px] font-semibold leading-snug text-pretty">
          {opp.title}
        </div>
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="text-[12px] font-semibold text-[var(--rm-muted)]">
            {pc
              ? opp.solutions.length
                ? `${opp.solutions.length} solução${opp.solutions.length === 1 ? "" : "ões"} oculta${opp.solutions.length === 1 ? "" : "s"}`
                : opp.hiddenDoneSolutionsCount > 0
                  ? `${opp.hiddenDoneSolutionsCount} concluída${opp.hiddenDoneSolutionsCount === 1 ? "" : "s"}`
                  : "nenhuma solução ainda"
              : opp.hiddenDoneSolutionsCount > 0
                ? `${opp.hiddenDoneSolutionsCount} concluída${opp.hiddenDoneSolutionsCount === 1 ? "" : "s"} oculta${opp.hiddenDoneSolutionsCount === 1 ? "" : "s"}`
                : ""}
          </div>
          <div
            className="rm-node-actions ml-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="ok"
              title={
                oppResolved
                  ? "Reabrir problema"
                  : "Marcar problema como resolvido"
              }
              aria-label={
                oppResolved
                  ? `Reabrir problema ${opp.title}`
                  : `Resolver problema ${opp.title}`
              }
              onClick={() => void onToggleOpportunityResolved(opp)}
            >
              {oppResolved ? <ReopenIcon /> : <CheckIcon />}
            </button>
            <button
              type="button"
              title="Arquivar problema"
              aria-label={`Arquivar problema ${opp.title}`}
              onClick={() => void onArchiveOpportunity(opp)}
            >
              <ArchiveIcon />
            </button>
            <button
              type="button"
              className="danger"
              title="Excluir problema"
              aria-label={`Excluir problema ${opp.title}`}
              onClick={() => void onDeleteOpportunity(opp)}
            >
              <CloseIcon />
            </button>
          </div>
        </div>
      </div>

      {!pc && (
        <>
          <div className="mt-8 h-0.5 w-[26px] shrink-0 bg-[var(--rm-ink)]" />
          <div className="flex flex-col">
            {opp.solutions.map((sol, j) => (
              <SolutionBranch
                key={sol.id}
                obColor={obColor}
                obSoft={obSoft}
                objectiveId={objectiveId}
                sol={sol}
                index={j}
                total={opp.solutions.length}
                isCollapsed={isCollapsed}
                flip={flip}
                open={open}
                reload={reload}
                onToggleSolutionDone={onToggleSolutionDone}
                onArchiveSolution={onArchiveSolution}
                onArchiveTask={onArchiveTask}
                onDeleteTask={onDeleteTask}
              />
            ))}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pb-1.5 pl-[26px]">
              <button
                type="button"
                className="text-left text-[13px] font-bold text-[var(--rm-muted-2)] hover:text-[var(--rm-ink)]"
                onClick={async () => {
                  const title = window.prompt("Nova solução");
                  if (!title) return;
                  await createSolution({
                    opportunity_id: opp.id,
                    title,
                  });
                  await reload();
                }}
              >
                + Solução
              </button>
              {opp.hiddenDoneSolutionsCount > 0 && (
                <button
                  type="button"
                  className="text-left text-[12px] font-bold text-[var(--rm-ok)] hover:underline"
                  onClick={onShowDoneSolutions}
                >
                  Ver {opp.hiddenDoneSolutionsCount} concluída
                  {opp.hiddenDoneSolutionsCount === 1 ? "" : "s"}
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function SolutionBranch({
  obColor,
  obSoft,
  objectiveId,
  sol,
  index,
  total,
  isCollapsed,
  flip,
  open,
  reload,
  onToggleSolutionDone,
  onArchiveSolution,
  onArchiveTask,
  onDeleteTask,
}: {
  obColor: string;
  obSoft: string;
  objectiveId: string;
  sol: TreeSolution;
  index: number;
  total: number;
  isCollapsed: (key: string, fallback?: boolean) => boolean;
  flip: (key: string, cur: boolean) => void;
  open: (kind: "opp" | "sol" | "task", id: string) => void;
  reload: () => Promise<void>;
  onToggleSolutionDone: (sol: TreeSolution) => Promise<void>;
  onArchiveSolution: (sol: TreeSolution) => Promise<void>;
  onArchiveTask: (task: RmTask) => Promise<void>;
  onDeleteTask: (task: RmTask) => Promise<void>;
}) {
  const sk = `s:${sol.id}`;
  const sc = isCollapsed(sk, sol.status === "depois");
  const ends = lineEnds(index, total);
  const pill = statusPill(sol.status);
  const faded = isFaded(sol.status);
  const solDone = isSolutionDone(sol);
  const done = sol.tasks.filter((t) => t.completed).length;
  const hasTasks = sol.tasks.length > 0;

  return (
    <div
      className="relative flex items-start pb-2.5 pl-[26px]"
      style={{ opacity: faded ? 0.55 : 1 }}
    >
      <div
        className="absolute left-0 w-0.5 bg-[var(--rm-ink)]"
        style={{ top: ends.top, bottom: ends.bottom }}
      />
      <div className="absolute left-0 top-8 h-0.5 w-[26px] bg-[var(--rm-ink)]" />

      <div
        role="button"
        tabIndex={0}
        onClick={() => open("sol", sol.id)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            open("sol", sol.id);
          }
        }}
        className="rm-node-card flex w-[250px] shrink-0 cursor-pointer flex-col gap-1.5 rounded-[12px] border-2 border-[var(--rm-ink)] px-3.5 py-2.5 text-left"
        style={{
          background: obSoft,
          boxShadow: sol.is_focus ? `4px 4px 0 ${INK}` : undefined,
        }}
      >
        <div className="flex items-center gap-1.5">
          {hasTasks && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                flip(sk, sc);
              }}
              aria-label={sc ? "Expandir solução" : "Recolher solução"}
              className="flex h-[22px] w-[22px] items-center justify-center rounded-md border-[1.5px] border-[var(--rm-ink)] text-[11px]"
            >
              {sc ? "▸" : "▾"}
            </button>
          )}
          <span
            className="text-[12px] font-extrabold"
            style={{ color: obColor }}
          >
            #{index + 1}
          </span>
          <span className="text-[11px] font-bold tracking-wider text-[var(--rm-muted)]">
            SOLUÇÃO
          </span>
          {sol.is_focus && (
            <span className="ml-auto text-[15px]" style={{ color: obColor }}>
              ★
            </span>
          )}
          <span
            className={`rounded-full border-[1.5px] px-2 py-0.5 text-[11px] font-bold ${sol.is_focus ? "" : "ml-auto"}`}
            style={{
              background: pill.bg,
              color: pill.fg,
              borderColor: pill.bd,
            }}
          >
            {pill.label}
          </span>
        </div>
        <div className="text-[14px] font-semibold leading-snug">{sol.title}</div>
        <div className="flex items-center justify-between gap-2">
          <div className="text-[12px] text-[var(--rm-muted)]">
            {hasTasks
              ? `${done}/${sol.tasks.length} tasks feitas`
              : "sem tasks ainda"}
          </div>
          <div
            className="rm-node-actions"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="ok"
              title={
                solDone
                  ? "Reabrir solução"
                  : "Marcar solução como concluída"
              }
              aria-label={
                solDone
                  ? `Reabrir solução ${sol.title}`
                  : `Concluir solução ${sol.title}`
              }
              onClick={() => void onToggleSolutionDone(sol)}
            >
              {solDone ? <ReopenIcon /> : <CheckIcon />}
            </button>
            <button
              type="button"
              title="Arquivar solução"
              aria-label={`Arquivar solução ${sol.title}`}
              onClick={() => void onArchiveSolution(sol)}
            >
              <ArchiveIcon />
            </button>
          </div>
        </div>
      </div>

      {hasTasks && !sc && (
        <>
          <div className="mt-8 h-0.5 w-5 shrink-0 bg-[var(--rm-ink)]" />
          <div className="w-[288px] shrink-0 rounded-[12px] border-2 border-[var(--rm-ink)] bg-[var(--rm-card)] px-3 py-1.5">
            {sol.tasks.map((t) => (
              <div
                key={t.id}
                className="rm-tree-task-row flex items-start gap-2 py-1.5"
              >
                <button
                  type="button"
                  aria-label="Concluir"
                  className="mt-0.5 h-4 w-4 shrink-0 rounded-[4px] border-2 border-[var(--rm-ink)] text-[10px] leading-none text-[var(--rm-paper)]"
                  style={{
                    background: t.completed ? INK : "transparent",
                  }}
                  onClick={async () => {
                    await toggleTaskDone(t, !t.completed);
                    await reload();
                  }}
                >
                  {t.completed ? "✓" : ""}
                </button>
                {t.kind === "teste" && (
                  <span className="rm-test-badge mt-0.5">TESTE</span>
                )}
                <button
                  type="button"
                  onClick={() => open("task", t.id)}
                  className="min-w-0 flex-1 text-left text-[13px] leading-snug hover:underline"
                  style={{
                    textDecoration: t.completed ? "line-through" : undefined,
                    color: t.completed ? "var(--rm-muted-2)" : undefined,
                  }}
                >
                  {t.title}
                </button>
                <span
                  className="pt-0.5 text-[10px] font-bold uppercase tracking-wide"
                  style={{
                    color:
                      t.status === "agora"
                        ? INK
                        : t.status === "proximo"
                          ? "var(--rm-muted)"
                          : "var(--rm-muted-2)",
                  }}
                >
                  {t.status === "agora"
                    ? "Agora"
                    : t.status === "proximo"
                      ? "próximo"
                      : "depois"}
                </span>
                <div className="rm-tree-task-actions">
                  <button
                    type="button"
                    title="Arquivar task"
                    aria-label={`Arquivar task ${t.title}`}
                    onClick={() => void onArchiveTask(t)}
                  >
                    <ArchiveIcon />
                  </button>
                  <button
                    type="button"
                    className="danger"
                    title="Excluir task"
                    aria-label={`Excluir task ${t.title}`}
                    onClick={() => void onDeleteTask(t)}
                  >
                    <CloseIcon />
                  </button>
                </div>
              </div>
            ))}
            <button
              type="button"
              className="py-1 text-[12px] font-bold text-[var(--rm-muted-2)]"
              onClick={async () => {
                const title = window.prompt("Nova task");
                if (!title) return;
                await createTask({
                  title,
                  solution_id: sol.id,
                  objective_id: objectiveId,
                });
                await reload();
              }}
            >
              + Task
            </button>
          </div>
        </>
      )}

      {!hasTasks && (
        <div className="mt-8 ml-5">
          <button
            type="button"
            className="text-[12px] font-bold text-[var(--rm-muted-2)]"
            onClick={async () => {
              const title = window.prompt("Nova task");
              if (!title) return;
              await createTask({
                title,
                solution_id: sol.id,
                objective_id: objectiveId,
              });
              await reload();
            }}
          >
            + Task
          </button>
        </div>
      )}
    </div>
  );
}

function ArchiveIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect
        x="2"
        y="2.5"
        width="12"
        height="3"
        rx="0.8"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M3.2 5.5v7.2a1 1 0 0 0 1 1h7.6a1 1 0 0 0 1-1V5.5"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M6.2 8.8h3.6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M3.2 8.4l3.1 3.2L12.8 4.8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ReopenIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M5 6.5H2.8V4.3"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3.2 6.5a5 5 0 1 1 .8 4.6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M4 4l8 8M12 4l-8 8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function ArvoresPage() {
  return (
    <Suspense fallback={<p className="rm-muted">A carregar Árvores…</p>}>
      <ArvoresInner />
    </Suspense>
  );
}
