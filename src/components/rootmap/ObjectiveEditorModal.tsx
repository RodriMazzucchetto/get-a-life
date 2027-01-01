"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  type DragEndEvent,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { RootmapOverlay } from "./RootmapOverlay";
import { ScorecardMetricList } from "./ScorecardMetricList";
import { YearPlan } from "./YearPlan";
import { useScorecardMetrics } from "@/hooks/useScorecardMetrics";
import {
  UNITS,
  parseNumber,
  type ScorecardDirection,
  type ScorecardUnit,
} from "@/lib/rootmap/scorecardHelpers";
import {
  createObjective,
  createOpportunity,
  deleteObjective,
  deleteOpportunity,
  reorderOpportunities,
  setOpportunityFocus,
  updateObjective,
} from "@/lib/rootmap/queries";
import { isArchived, isOpportunityResolved } from "@/lib/rootmap/treeVisibility";
import type { RmCompany, TreeObjective } from "@/lib/rootmap/types";

type DraftOpp = {
  key: string;
  id?: string;
  title: string;
  existing?: boolean;
  resolved?: boolean;
};

export function ObjectiveEditorModal({
  mode,
  objective,
  companies,
  takenCompanyIds = [],
  nextPos,
  onClose,
  onSaved,
  onScorecardChange,
}: {
  mode: "create" | "edit";
  objective?: TreeObjective | null;
  companies: RmCompany[];
  /** Empresas que já têm objetivo (excluídas no create; no edit mantém a atual). */
  takenCompanyIds?: string[];
  nextPos: number;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  /** Avisa quem abriu o modal que uma métrica nova entrou no Scorecard. */
  onScorecardChange?: () => void;
}) {
  const [companyId, setCompanyId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [metric, setMetric] = useState("");
  const [opps, setOpps] = useState<DraftOpp[]>([]);
  const [newOpp, setNewOpp] = useState("");
  /** O usuário mudou a ordem: ao salvar, grava pos e põe ★ no primeiro. */
  const [orderDirty, setOrderDirty] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scorecard = useScorecardMetrics();
  const [newMetricName, setNewMetricName] = useState("");
  const [newMetricTarget, setNewMetricTarget] = useState("");
  const [newMetricDir, setNewMetricDir] = useState<ScorecardDirection>("up");
  const [newMetricUnit, setNewMetricUnit] = useState<ScorecardUnit>("number");
  const [metricBusy, setMetricBusy] = useState(false);

  const selectable = useMemo(() => {
    const taken = new Set(takenCompanyIds);
    return companies.filter((c) => {
      if (mode === "edit" && objective?.company_id === c.id) return true;
      return !taken.has(c.id);
    });
  }, [companies, takenCompanyIds, mode, objective?.company_id]);

  // Sync lista de problemas com o objetivo atual (após reload soft).
  // Campos editáveis só reiniciam quando muda o id do objetivo / modo.
  const objectiveId = objective?.id ?? null;
  const opportunitySig = objective
    ? objective.opportunities
        .filter((o) => !isArchived(o))
        .map((o) => o.id)
        .join(",")
    : "";

  useEffect(() => {
    if (mode === "edit" && objective) {
      setCompanyId(objective.company_id ?? "");
      setTitle(objective.title);
      setDescription(objective.description ?? "");
      setMetric(objective.metric ?? "");
      setNewOpp("");
      setError(null);
    } else if (mode === "create") {
      setCompanyId("");
      setTitle("");
      setDescription("");
      setMetric("");
      setOpps([]);
      setNewOpp("");
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao trocar de objetivo
  }, [mode, objectiveId]);

  // Ao trocar de objetivo, recomeça da ordem do banco.
  useEffect(() => {
    setOpps([]);
    setOrderDirty(false);
  }, [objectiveId]);

  useEffect(() => {
    if (mode !== "edit" || !objective) return;
    const fromDb: DraftOpp[] = objective.opportunities
      .filter((o) => !isArchived(o))
      .map((o) => ({
        key: o.id,
        id: o.id,
        title: o.title,
        existing: true,
        resolved: isOpportunityResolved(o),
      }));
    // Mantém a ordem local (reordenação ainda não salva) e os rascunhos novos;
    // problemas que sumiram do banco saem, os que chegaram vão para o fim.
    setOpps((prev) => {
      const byId = new Map(fromDb.map((o) => [o.key, o]));
      const kept = prev.flatMap((o) =>
        !o.existing ? [o] : byId.has(o.key) ? [byId.get(o.key)!] : []
      );
      const keptKeys = new Set(kept.map((o) => o.key));
      return [...kept, ...fromDb.filter((o) => !keptKeys.has(o.key))];
    });
  }, [mode, objectiveId, opportunitySig, objective]);


  const selected = companies.find((c) => c.id === companyId) ?? null;

  const canSave = useMemo(
    () => Boolean(companyId) && title.trim().length > 0,
    [companyId, title]
  );

  const newMetricTargetNum = parseNumber(newMetricTarget);
  const canAddMetric =
    Boolean(companyId) &&
    newMetricName.trim().length > 0 &&
    newMetricTargetNum !== null &&
    !metricBusy;

  /** Cria a métrica direto no Scorecard, ligada à empresa do objetivo. */
  async function addMetric() {
    if (!canAddMetric || newMetricTargetNum === null) return;
    setMetricBusy(true);
    setError(null);
    try {
      await scorecard.createMetric({
        name: newMetricName.trim(),
        target: newMetricTargetNum,
        direction: newMetricDir,
        unit: newMetricUnit,
        company_id: companyId,
      });
      setNewMetricName("");
      setNewMetricTarget("");
      onScorecardChange?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao criar métrica");
    } finally {
      setMetricBusy(false);
    }
  }

  function moveOpp(from: number, to: number) {
    if (to < 0 || to >= opps.length || from === to) return;
    setOpps((list) => arrayMove(list, from, to));
    setOrderDirty(true);
  }

  function onOppDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = opps.findIndex((o) => o.key === active.id);
    const to = opps.findIndex((o) => o.key === over.id);
    if (from >= 0 && to >= 0) moveOpp(from, to);
  }

  function addOppDraft() {
    const t = newOpp.trim();
    if (!t) return;
    setOpps((list) => [
      ...list,
      { key: `new-${Date.now()}-${list.length}`, title: t },
    ]);
    setNewOpp("");
  }

  async function save() {
    if (!canSave || busy || !companyId) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === "create") {
        const created = await createObjective({
          company_id: companyId,
          title: title.trim(),
          description: description.trim() || null,
          metric: metric.trim() || undefined,
          pos: nextPos,
        });
        for (let i = 0; i < opps.length; i++) {
          await createOpportunity({
            objective_id: created.id,
            title: opps[i].title,
            is_focus: i === 0,
            pos: (i + 1) * 1000,
          });
        }
      } else if (objective) {
        await updateObjective(objective.id, {
          company_id: companyId,
          title: title.trim(),
          description: description.trim() || null,
          metric: metric.trim() || null,
        });
        // Cria os novos já na posição em que estão na lista.
        const ids: string[] = [];
        for (let i = 0; i < opps.length; i++) {
          const o = opps[i];
          if (o.existing && o.id) {
            ids.push(o.id);
          } else {
            const created = await createOpportunity({
              objective_id: objective.id,
              title: o.title,
              pos: orderDirty
                ? (i + 1) * 1000
                : (objective.opportunities.length + i + 1) * 1000,
            });
            ids.push(created.id);
          }
        }
        if (orderDirty) {
          await reorderOpportunities(ids);
          // O primeiro problema ativo da lista vira o ★ (é o que o card mostra).
          const topIdx = opps.findIndex((o) => !o.resolved);
          const topId = topIdx >= 0 ? ids[topIdx] : undefined;
          const current = objective.opportunities.find((o) => o.id === topId);
          if (topId && !current?.is_focus) {
            await setOpportunityFocus(topId, objective.id, true);
          }
        }
      }
      await onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!objective) return;
    if (
      !window.confirm(
        `Remover o objetivo “${objective.title}” e toda a árvore (problemas, soluções e tasks)?`
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteObjective(objective.id);
      await onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao remover");
    } finally {
      setBusy(false);
    }
  }

  async function removeOpp(draft: DraftOpp) {
    if (draft.existing && draft.id) {
      if (
        !window.confirm(
          `Remover o problema “${draft.title}” e suas soluções/tasks?`
        )
      ) {
        return;
      }
      setBusy(true);
      setError(null);
      // Optimistic: some da lista já; se falhar, o sync do objective restaura
      setOpps((list) => list.filter((o) => o.key !== draft.key));
      try {
        await deleteOpportunity(draft.id);
        await onSaved();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Erro ao remover problema");
        await onSaved();
      } finally {
        setBusy(false);
      }
      return;
    }
    setOpps((list) => list.filter((o) => o.key !== draft.key));
  }

  return (
    <RootmapOverlay
      backLabel="Voltar"
      onClose={onClose}
      width={mode === "edit" ? 1360 : 560}
    >
      {mode === "edit" && objective && (
        <div className="mb-7 flex flex-col gap-6">
          <ObjectiveHeader objective={objective} onNavigate={onClose} />
          <div className="border-t-[1.5px] border-dashed border-[var(--rm-line)] pt-5">
            <YearPlan
              key={objective.id}
              objective={objective}
              metrics={scorecard.forCompany(objective.company_id)}
              metricsLoading={scorecard.loading}
            />
          </div>
        </div>
      )}
      <div
        className={
          mode === "edit"
            ? "flex max-w-[720px] flex-col gap-5 border-t-[1.5px] border-dashed border-[var(--rm-line)] pt-5"
            : "flex flex-col gap-5"
        }
      >
        <div>
          {mode === "create" ? (
            <h1 className="rm-display text-[32px] font-extrabold leading-tight">
              Nova árvore
            </h1>
          ) : (
            <h2 className="rm-display text-[24px] font-bold leading-tight">
              Editar objetivo
            </h2>
          )}
          <p className="mt-1 text-[14px] text-[var(--rm-muted)]">
            {mode === "create"
              ? "Escolha a empresa e defina o outcome. Empresas se gerem em Configurações."
              : "A linha do ano salva sozinha; o que mudar daqui para baixo só vale ao clicar em Salvar."}
          </p>
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--rm-muted)]">
            Empresa
          </span>
          {selectable.length === 0 ? (
            <p className="rounded-[10px] border-2 border-dashed border-[var(--rm-line)] px-3 py-3 text-[14px] text-[var(--rm-muted)]">
              {companies.length === 0
                ? "Nenhuma empresa cadastrada. Vá em Configurações e adicione uma."
                : "Todas as empresas já têm objetivo. Adicione outra em Configurações."}
            </p>
          ) : (
            <div className="relative">
              <select
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
                className="w-full appearance-none rounded-[10px] border-2 border-[var(--rm-ink)] bg-[var(--rm-card)] px-3 py-2.5 pr-10 text-[15px] font-bold outline-none"
              >
                <option value="">Selecionar empresa…</option>
                {selectable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.tag}
                    {c.name ? ` — ${c.name}` : ""}
                  </option>
                ))}
              </select>
              {selected && (
                <span
                  className="pointer-events-none absolute right-10 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full"
                  style={{ background: selected.color }}
                />
              )}
            </div>
          )}
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--rm-muted)]">
            Nome do objetivo
          </span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="O outcome que importa"
            className="rounded-[10px] border-2 border-[var(--rm-ink)] bg-[var(--rm-card)] px-3 py-2.5 text-[15px] font-semibold outline-none"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--rm-muted)]">
            Descrição
          </span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Contexto do objetivo (opcional)"
            className="resize-y rounded-[10px] border-2 border-[var(--rm-ink)] bg-[var(--rm-card)] px-3 py-2.5 text-[14px] outline-none"
          />
        </label>

        <div className="flex flex-col gap-2">
          <div className="flex items-baseline gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--rm-muted)]">
              Scorecard
            </span>
            {selected && (
              <span className="text-[12px] text-[var(--rm-muted)]">
                métricas semanais de {selected.tag}
              </span>
            )}
          </div>
          {companyId ? (
            <ScorecardMetricList
              metrics={scorecard.forCompany(companyId)}
              latest={scorecard.latest}
              emptyText={
                scorecard.loading
                  ? "Carregando…"
                  : "Ainda sem métricas desta empresa no Scorecard."
              }
            />
          ) : (
            <p className="text-[13px] text-[var(--rm-muted)]">
              Escolha a empresa para ver e criar métricas.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={newMetricName}
              onChange={(e) => setNewMetricName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void addMetric();
                }
              }}
              disabled={!companyId}
              placeholder="Nova métrica (ex.: pedidos fechados)"
              className="min-w-[180px] flex-1 rounded-[10px] border-2 border-[var(--rm-ink)] bg-[var(--rm-card)] px-3 py-2 text-[14px] outline-none disabled:opacity-50"
            />
            <span className="inline-flex overflow-hidden rounded-[9px] border-2 border-[var(--rm-ink)]">
              {(
                [
                  { k: "up", l: "↑ maior", t: "Maior é melhor" },
                  { k: "down", l: "↓ menor", t: "Menor é melhor" },
                ] as const
              ).map((x) => (
                <button
                  key={x.k}
                  type="button"
                  title={x.t}
                  onClick={() => setNewMetricDir(x.k)}
                  className="px-2.5 py-1.5 text-[12px] font-bold"
                  style={
                    newMetricDir === x.k
                      ? { background: "var(--rm-ink)", color: "var(--rm-paper)" }
                      : undefined
                  }
                >
                  {x.l}
                </button>
              ))}
            </span>
            <select
              value={newMetricUnit}
              onChange={(e) => setNewMetricUnit(e.target.value as ScorecardUnit)}
              disabled={!companyId}
              aria-label="Tipo da métrica"
              className="rounded-[9px] border-2 border-[var(--rm-ink)] bg-[var(--rm-card)] px-2 py-2 text-[12px] font-bold disabled:opacity-50"
            >
              {UNITS.map((x) => (
                <option key={x.k} value={x.k}>
                  {x.k === "number" ? x.label : `${x.sign} ${x.label}`}
                </option>
              ))}
            </select>
            <input
              value={newMetricTarget}
              onChange={(e) => setNewMetricTarget(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void addMetric();
                }
              }}
              disabled={!companyId}
              inputMode="decimal"
              placeholder="Meta"
              aria-label="Meta semanal"
              className="w-[72px] rounded-[9px] border-2 border-[var(--rm-ink)] bg-[var(--rm-card)] px-2 py-2 text-right text-[14px] font-bold outline-none disabled:opacity-50"
            />
            <button
              type="button"
              className="rm-btn rm-btn-ghost rounded-[10px]"
              disabled={!canAddMetric}
              onClick={() => void addMetric()}
            >
              {metricBusy ? "…" : "+ Add"}
            </button>
          </div>
          {metric && (
            <p className="text-[12px] text-[var(--rm-muted)]">
              Métrica antiga (texto): <span className="font-semibold">{metric}</span>{" "}
              <button
                type="button"
                className="font-bold underline underline-offset-2"
                onClick={() => setMetric("")}
              >
                apagar ao salvar
              </button>
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--rm-muted)]">
            Problemas / oportunidades
          </span>
          {opps.length > 1 && (
            <p className="-mt-1 text-[12px] text-[var(--rm-muted)]">
              Ordem = prioridade. Arraste ou use ↑ ↓; o primeiro vira o ★ em foco ao salvar.
            </p>
          )}
          <div className="space-y-2">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={onOppDragEnd}
            >
              <SortableContext
                items={opps.map((o) => o.key)}
                strategy={verticalListSortingStrategy}
              >
                {opps.map((o, i) => (
                  <SortableOppRow
                    key={o.key}
                    opp={o}
                    index={i}
                    isTop={i === opps.findIndex((x) => !x.resolved)}
                    isLast={i === opps.length - 1}
                    busy={busy}
                    color={selected?.color}
                    onUp={() => moveOpp(i, i - 1)}
                    onDown={() => moveOpp(i, i + 1)}
                    onRemove={() => void removeOpp(o)}
                  />
                ))}
              </SortableContext>
            </DndContext>
            {opps.length === 0 && (
              <p className="text-[13px] text-[var(--rm-muted)]">
                Ainda sem problemas nesta árvore.
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <input
              value={newOpp}
              onChange={(e) => setNewOpp(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addOppDraft();
                }
              }}
              placeholder="Novo problema / oportunidade"
              className="min-w-0 flex-1 rounded-[10px] border-2 border-[var(--rm-ink)] bg-[var(--rm-card)] px-3 py-2 text-[14px] outline-none"
            />
            <button
              type="button"
              className="rm-btn rm-btn-ghost rounded-[10px]"
              onClick={addOppDraft}
            >
              + Add
            </button>
          </div>
        </div>

        {error && <p className="text-[14px] text-red-700">{error}</p>}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            className="rm-btn"
            style={{ background: selected?.color ?? "var(--rm-ink)" }}
            disabled={!canSave || busy || selectable.length === 0}
            onClick={() => void save()}
          >
            {busy ? "Salvando…" : mode === "create" ? "Criar árvore" : "Salvar"}
          </button>
          <button
            type="button"
            className="rm-btn rm-btn-ghost"
            disabled={busy}
            onClick={onClose}
          >
            Cancelar
          </button>
          {mode === "edit" && (
            <button
              type="button"
              className="rm-btn rm-btn-ghost ml-auto"
              disabled={busy}
              onClick={() => void remove()}
            >
              Remover objetivo
            </button>
          )}
        </div>
      </div>
    </RootmapOverlay>
  );
}

function ObjectiveHeader({
  objective,
  onNavigate,
}: {
  objective: TreeObjective;
  onNavigate: () => void;
}) {
  const problems = objective.opportunities.filter((o) => !isArchived(o));
  const solutions = problems.flatMap((o) => o.solutions).filter((s) => !isArchived(s));
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return (
    <header className="flex flex-wrap items-start gap-6">
      <div className="min-w-[260px] flex-1">
        <span
          className="rounded-md px-2 py-1 text-[11px] font-extrabold tracking-wide text-white"
          style={{ background: objective.color }}
        >
          OBJETIVO · {objective.tag}
        </span>
        <h1 className="rm-display mt-3 text-[34px] font-extrabold leading-[1.08]">
          {objective.title}
        </h1>
        {objective.description && (
          <p className="mt-2 max-w-[80ch] text-[15px] text-[#4a443b]">
            {objective.description}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1 rounded-xl border-2 border-[var(--rm-ink)] px-3.5 py-3 text-[13px] font-semibold">
        <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--rm-muted)]">
          Na árvore
        </span>
        <span>
          {plural(problems.length, "problema", "problemas")} ·{" "}
          {plural(solutions.length, "solução", "soluções")}
        </span>
        <Link
          href={`/arvores?obj=${objective.id}`}
          onClick={onNavigate}
          className="font-bold hover:underline"
        >
          Abrir a árvore →
        </Link>
      </div>
    </header>
  );
}

function SortableOppRow({
  opp,
  index,
  isTop,
  isLast,
  busy,
  color,
  onUp,
  onDown,
  onRemove,
}: {
  opp: DraftOpp;
  index: number;
  isTop: boolean;
  isLast: boolean;
  busy: boolean;
  color?: string;
  onUp: () => void;
  onDown: () => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: opp.key });
  const arrow =
    "flex h-6 w-6 items-center justify-center rounded-md text-[13px] font-bold text-[var(--rm-muted)] hover:bg-[var(--rm-line-soft)] disabled:opacity-25";

  return (
    <div
      ref={setNodeRef}
      className="flex items-center gap-2 rounded-[10px] border bg-[var(--rm-card)] px-2 py-2"
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : opp.resolved ? 0.6 : 1,
        zIndex: isDragging ? 2 : undefined,
        position: "relative",
        borderColor: isTop ? (color ?? "var(--rm-ink)") : "var(--rm-line)",
        borderWidth: isTop ? 2 : 1,
      }}
    >
      <span
        className="flex w-7 shrink-0 cursor-grab touch-none flex-col items-center text-[var(--rm-muted)] active:cursor-grabbing"
        title="Arrastar para reordenar"
        {...attributes}
        {...listeners}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
          {[2, 6, 10].map((y) =>
            [3.5, 8.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.2" fill="currentColor" />)
          )}
        </svg>
        <span className="text-[11px] font-bold">#{index + 1}</span>
      </span>
      <span className="min-w-0 flex-1 text-[14px] font-semibold leading-snug">
        {isTop && (
          <span className="mr-1" style={{ color: color ?? "var(--rm-ink)" }} title="Em foco">
            ★
          </span>
        )}
        {opp.title}
        {opp.resolved && (
          <span className="ml-1.5 text-[11px] font-bold uppercase text-[var(--rm-muted)]">
            resolvido
          </span>
        )}
        {!opp.existing && (
          <span className="ml-1.5 text-[11px] font-bold uppercase text-[var(--rm-muted)]">
            novo
          </span>
        )}
      </span>
      <button type="button" className={arrow} disabled={index === 0} onClick={onUp} aria-label="Subir prioridade">
        ↑
      </button>
      <button type="button" className={arrow} disabled={isLast} onClick={onDown} aria-label="Descer prioridade">
        ↓
      </button>
      <button
        type="button"
        className="text-[12px] font-bold text-[var(--rm-muted)] hover:text-[oklch(0.5_0.18_25)]"
        disabled={busy}
        onClick={onRemove}
      >
        Remover
      </button>
    </div>
  );
}
