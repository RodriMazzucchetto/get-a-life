"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRootmapTree } from "@/contexts/RootmapTreeContext";
import type { RmCompany } from "@/lib/rootmap/types";
import {
  archiveScorecardMetric,
  createScorecardMetric,
  deleteScorecardMetric,
  fetchScorecardEntries,
  fetchScorecardMetrics,
  setScorecardEntry,
  updateScorecardMetric,
  type RmScorecardMetric,
  type ScorecardMetricInput,
} from "@/lib/rootmap/scorecard";
import {
  formatNumber,
  modeHasTarget,
  parseNumber,
  recentWeeks,
  targetLabel,
  targetState,
  toDateKey,
  weekLabel,
  type ScorecardDirection,
  type ScorecardTargetMode,
} from "@/lib/rootmap/scorecardHelpers";
import s from "./scorecard.module.css";

const INK = "#1d1a16";
const WEEK_COUNT = 8;
const NO_COMPANY: Chip = { id: "none", tag: "SEM PROJETO", color: "#8a8173" };
/** Opção do seletor de projeto: a métrica vai para a tabela do topo. */
const NORTH: Chip = { id: "north", tag: "★ NORTH STAR", color: INK };

type Chip = { id: string; tag: string; color: string };
type DialogState =
  | { kind: "edit"; metric: RmScorecardMetric }
  | { kind: "delete"; metric: RmScorecardMetric }
  | null;

const cellKey = (metricId: string, week: string) => `${metricId}|${week}`;

function chipOf(c: RmCompany): Chip {
  return { id: c.id, tag: c.tag, color: c.color || INK };
}

/** Projeto escolhido no seletor → campos da métrica. */
function placement(id: string | null) {
  return id === NORTH.id
    ? { company_id: null, is_north_star: true }
    : { company_id: id, is_north_star: false };
}

function errorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return "Erro inesperado.";
}

function withoutKey<T>(obj: Record<string, T>, key: string) {
  const next = { ...obj };
  delete next[key];
  return next;
}

export default function ScorecardPage() {
  const { companies } = useRootmapTree();

  const weeks = useMemo(() => recentWeeks(new Date(), WEEK_COUNT), []);
  const weekKeys = useMemo(() => weeks.map(toDateKey), [weeks]);
  const curKey = weekKeys[0];

  const [metrics, setMetrics] = useState<RmScorecardMetric[]>([]);
  const [values, setValues] = useState<Record<string, number>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<string>("all");
  const [showArchived, setShowArchived] = useState(false);
  const [newName, setNewName] = useState("");
  const [newTarget, setNewTarget] = useState("");
  const [newCompany, setNewCompany] = useState<string | null>(null);
  const [newMode, setNewMode] = useState<ScorecardTargetMode>("meta");
  const [newDir, setNewDir] = useState<ScorecardDirection>("up");
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState<DialogState>(null);

  const chips = useMemo(() => companies.map(chipOf), [companies]);
  const chipById = useMemo(() => new Map(chips.map((c) => [c.id, c])), [chips]);
  const chipFor = useCallback(
    (m: RmScorecardMetric) => (m.company_id && chipById.get(m.company_id)) || NO_COMPANY,
    [chipById]
  );

  // Projeto padrão do formulário: o filtrado, senão o primeiro.
  useEffect(() => {
    if (newCompany && (newCompany === NORTH.id || chipById.has(newCompany))) return;
    if (filter !== "all" && chipById.has(filter)) setNewCompany(filter);
    else setNewCompany(chips[0]?.id ?? null);
  }, [chips, chipById, filter, newCompany]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [ms, es] = await Promise.all([
          fetchScorecardMetrics(),
          fetchScorecardEntries(weekKeys[weekKeys.length - 1]),
        ]);
        if (!alive) return;
        setMetrics(ms);
        const next: Record<string, number> = {};
        es.forEach((e) => {
          next[cellKey(e.metric_id, e.week_start)] = e.value;
        });
        setValues(next);
        setError(null);
      } catch (err) {
        if (alive) setError(`Não foi possível carregar o scorecard: ${errorMessage(err)}`);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [weekKeys]);

  const matches = useCallback(
    (m: RmScorecardMetric, id: string) =>
      id === "all" || (id === NO_COMPANY.id ? chipFor(m) === NO_COMPANY : m.company_id === id),
    [chipFor]
  );
  const active = useMemo(
    () => metrics.filter((m) => !m.archived_at && !m.is_north_star),
    [metrics]
  );
  // A North star vale para todos os projetos: o filtro não a esconde.
  const northList = useMemo(
    () => metrics.filter((m) => m.is_north_star && (showArchived || !m.archived_at)),
    [metrics, showArchived]
  );
  const activeList = useMemo(() => active.filter((m) => matches(m, filter)), [active, matches, filter]);
  const archivedList = useMemo(
    () => metrics.filter((m) => m.archived_at && !m.is_north_star && matches(m, filter)),
    [metrics, matches, filter]
  );
  const list = showArchived ? [...activeList, ...archivedList] : activeList;
  const archivedCount =
    archivedList.length + metrics.filter((m) => m.archived_at && m.is_north_star).length;
  const hasOrphans = active.some((m) => chipFor(m) === NO_COMPANY);

  const summary = useMemo(() => {
    let filled = 0;
    let hit = 0;
    const counted = [...northList.filter((m) => !m.archived_at), ...activeList];
    counted.forEach((m) => {
      const v = values[cellKey(m.id, curKey)];
      if (v === undefined) return;
      filled++;
      if (targetState(m, v) === "hit") hit++;
    });
    return `${filled} de ${counted.length} preenchidas · ${hit} na meta`;
  }, [activeList, northList, values, curKey]);

  const curLabel = weekLabel(weeks[0]);

  // ---- ações ----

  const canAdd =
    newName.trim() !== "" && (!modeHasTarget(newMode) || parseNumber(newTarget) !== null);

  async function addMetric() {
    const name = newName.trim();
    const target = modeHasTarget(newMode) ? parseNumber(newTarget) : null;
    if (!canAdd || saving) return;
    setSaving(true);
    try {
      const created = await createScorecardMetric({
        name,
        target,
        direction: newDir,
        target_mode: newMode,
        ...placement(newCompany),
      });
      setMetrics((prev) => [...prev, created]);
      setNewName("");
      setNewTarget("");
      if (!created.is_north_star && !matches(created, filter)) setFilter("all");
      setError(null);
    } catch (err) {
      setError(`Não foi possível criar a métrica: ${errorMessage(err)}`);
    } finally {
      setSaving(false);
    }
  }

  function replaceMetric(updated: RmScorecardMetric) {
    setMetrics((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
  }

  async function saveMetric(id: string, patch: ScorecardMetricInput) {
    try {
      replaceMetric(await updateScorecardMetric(id, patch));
      setError(null);
      return true;
    } catch (err) {
      setError(`Não foi possível salvar a métrica: ${errorMessage(err)}`);
      return false;
    }
  }

  async function toggleArchive(m: RmScorecardMetric) {
    try {
      replaceMetric(await archiveScorecardMetric(m.id, !m.archived_at));
      setError(null);
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    }
  }

  async function removeMetric(id: string) {
    try {
      await deleteScorecardMetric(id);
      setMetrics((prev) => prev.filter((m) => m.id !== id));
      setValues((prev) =>
        Object.fromEntries(Object.entries(prev).filter(([k]) => !k.startsWith(`${id}|`)))
      );
      setError(null);
      return true;
    } catch (err) {
      setError(`Não foi possível excluir a métrica: ${errorMessage(err)}`);
      return false;
    }
  }

  async function commitCell(metricId: string, week: string) {
    const key = cellKey(metricId, week);
    const draft = drafts[key];
    if (draft === undefined) return;
    setDrafts((prev) => withoutKey(prev, key));

    const parsed = parseNumber(draft);
    const previous = values[key];
    if (draft.trim() !== "" && parsed === null) return; // texto inválido: volta ao salvo
    if ((parsed ?? undefined) === previous) return; // nada mudou

    setValues((prev) => (parsed === null ? withoutKey(prev, key) : { ...prev, [key]: parsed }));
    try {
      await setScorecardEntry(metricId, week, parsed);
      setError(null);
    } catch (err) {
      setValues((prev) =>
        previous === undefined ? withoutKey(prev, key) : { ...prev, [key]: previous }
      );
      setError(`Não foi possível salvar o valor: ${errorMessage(err)}`);
    }
  }

  // ---- render ----

  // Largura mínima fixa (não pelo conteúdo): nome comprido quebra linha e as semanas seguem alinhadas.
  const gridStyle: React.CSSProperties = {
    gridTemplateColumns: `minmax(260px, 1fr) 90px 130px repeat(${weeks.length}, 96px) 108px`,
    minWidth: 260 + 90 + 130 + weeks.length * 96 + 108,
  };
  const tabs: Chip[] = [
    { id: "all", tag: "Todos", color: INK },
    ...chips,
    ...(hasOrphans ? [NO_COMPANY] : []),
  ];

  function renderTable(rows: RmScorecardMetric[], north: boolean) {
    return (
      <div className={`${s.table} ${north ? s.north : ""}`}>
        <div className={`${s.grid} ${s.thead}`} style={gridStyle}>
          <div className={s.eyebrow}>{north ? "★ North star" : "Métrica"}</div>
          <div className={s.eyebrow}>{north ? "" : "Projeto"}</div>
          <div className={s.eyebrow} style={{ textAlign: "right" }}>
            Meta
          </div>
          {weeks.map((d, i) => {
            const l = weekLabel(d);
            return (
              <div key={weekKeys[i]} className={`${s.wk} ${i === 0 ? s.cur : ""}`}>
                <b>{l.code}</b>
                <span>{l.date}</span>
              </div>
            );
          })}
          <div />
        </div>

        {rows.map((m) => {
          const chip = chipFor(m);
          const archived = Boolean(m.archived_at);
          return (
            <div
              key={m.id}
              className={`${s.grid} ${s.tr} ${archived ? s.archived : ""}`}
              style={gridStyle}
            >
              <button
                type="button"
                className={s.n}
                onClick={() => setDialog({ kind: "edit", metric: m })}
                title="Editar métrica"
              >
                {m.name}
                {archived && <span className={s.archivedBadge}>arquivada</span>}
              </button>
              <div className={s.p}>
                {!north && <span style={{ background: chip.color }}>{chip.tag}</span>}
              </div>
              <div className={s.m}>
                {targetLabel(m)}
                {m.target_note && <small>{m.target_note}</small>}
              </div>
              {weekKeys.map((wk, i) => {
                const key = cellKey(m.id, wk);
                const draft = drafts[key];
                const saved = values[key];
                const n = draft !== undefined ? parseNumber(draft) : saved ?? null;
                return (
                  <div key={wk} className={s.cell}>
                    <input
                      value={draft ?? formatNumber(saved)}
                      inputMode="decimal"
                      placeholder="·"
                      disabled={archived}
                      aria-label={`${m.name}, semana ${weekLabel(weeks[i]).code}`}
                      style={cellStyle(m, n, i === 0)}
                      onChange={(e) => setDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
                      onBlur={() => commitCell(m.id, wk)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                        if (e.key === "Escape") setDrafts((prev) => withoutKey(prev, key));
                      }}
                    />
                  </div>
                );
              })}
              <div className={s.actions}>
                <IconButton label="Editar" onClick={() => setDialog({ kind: "edit", metric: m })}>
                  <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
                  <path d="m13.5 6.5 4 4" />
                </IconButton>
                <IconButton label={archived ? "Restaurar" : "Arquivar"} onClick={() => toggleArchive(m)}>
                  <rect x="3" y="4" width="18" height="5" rx="1" />
                  <path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9" />
                  {archived ? <path d="M12 17v-5m-2.5 2.5L12 12l2.5 2.5" /> : <path d="M10 13h4" />}
                </IconButton>
                <IconButton label="Excluir" onClick={() => setDialog({ kind: "delete", metric: m })}>
                  <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                </IconButton>
              </div>
            </div>
          );
        })}

        {!rows.length && (
          <div className={s.empty}>
            {loading
              ? "Carregando…"
              : filter === "all"
                ? "Nenhuma métrica ainda. Adicione a primeira acima."
                : "Nenhuma métrica neste projeto ainda. Adicione uma acima."}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={s.root}>
      <div className={s.head}>
        <div>
          <h1 className={s.title}>Scorecard</h1>
          <div className={s.sub}>
            Toda segunda-feira abre uma coluna nova. Digite o resultado da semana direto na célula.
          </div>
        </div>
        <div className={s.now}>
          <div className={s.eyebrow}>
            Semana atual · {curLabel.code} · {curLabel.date}
          </div>
          <b>{summary}</b>
        </div>
      </div>

      <div className={s.row}>
        <span className={s.eyebrow}>Projeto</span>
        <span className={s.row}>
          {tabs.map((p) => {
            const on = filter === p.id;
            const count = active.filter((m) => matches(m, p.id)).length;
            return (
              <button
                key={p.id}
                type="button"
                className={s.pill}
                style={{
                  borderColor: p.color,
                  background: on ? p.color : "transparent",
                  color: on ? "#fff" : p.color,
                }}
                onClick={() => setFilter(p.id)}
              >
                {p.tag} · {count}
              </button>
            );
          })}
        </span>
      </div>

      <div className={s.add}>
        <span className={s.plus}>+</span>
        <input
          className={s.name}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addMetric()}
          aria-label="Nome da nova métrica"
          placeholder="Nova métrica (ex.: pedidos fechados, tickets de suporte)"
        />
        <CompanyPicker chips={chips} value={newCompany} onChange={setNewCompany} />
        <DirectionPicker value={newDir} onChange={setNewDir} />
        <ModePicker value={newMode} onChange={setNewMode} />
        <input
          className={s.metaIn}
          value={newTarget}
          onChange={(e) => setNewTarget(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addMetric()}
          inputMode="decimal"
          disabled={!modeHasTarget(newMode)}
          aria-label="Valor da meta"
          placeholder="Meta"
        />
        <button
          type="button"
          className={s.btn}
          onClick={addMetric}
          disabled={saving || !canAdd}
        >
          Adicionar métrica
        </button>
      </div>

      {error && (
        <div className={s.error} role="alert">
          <span>{error}</span>
          <button type="button" className={s.linkBtn} onClick={() => setError(null)}>
            Fechar
          </button>
        </div>
      )}

      {northList.length > 0 && (
        <section aria-label="North star">{renderTable(northList, true)}</section>
      )}
      {renderTable(list, false)}

      <div className={s.footer}>
        <div className={s.legend}>
          <strong>Legenda</strong>
          <span>
            <span className={s.sw} style={{ background: "var(--hit-bg)" }} />
            bateu a meta
          </span>
          <span>
            <span className={s.sw} style={{ background: "var(--miss-bg)" }} />
            abaixo da meta
          </span>
          <span>
            <span className={s.sw} style={{ border: `2px solid ${INK}`, background: "#fff" }} />
            semana atual
          </span>
          <span>
            <span className={s.sw} style={{ border: "2px solid #d6cdbf", background: "#fff" }} />
            a caminho ou sem meta
          </span>
          <span>≥ maior é melhor · ≤ menor é melhor</span>
        </div>
        {archivedCount > 0 && (
          <button type="button" className={s.linkBtn} onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? "Ocultar arquivadas" : `Mostrar arquivadas (${archivedCount})`}
          </button>
        )}
      </div>

      {dialog?.kind === "edit" && (
        <EditDialog
          metric={dialog.metric}
          chips={chips}
          onClose={() => setDialog(null)}
          onSave={async (patch) => {
            if (await saveMetric(dialog.metric.id, patch)) setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "delete" && (
        <Dialog title="Excluir métrica?" onClose={() => setDialog(null)}>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.45 }}>
            <b>{dialog.metric.name}</b> e todos os valores semanais dela serão apagados de vez. Para só
            tirar da tela e manter o histórico, use <b>Arquivar</b>.
          </p>
          <div className={s.dialogActions}>
            <button type="button" className={s.btnGhost} onClick={() => setDialog(null)}>
              Cancelar
            </button>
            {!dialog.metric.archived_at && (
              <button
                type="button"
                className={s.btnGhost}
                onClick={async () => {
                  if (await toggleArchive(dialog.metric)) setDialog(null);
                }}
              >
                Arquivar
              </button>
            )}
            <button
              type="button"
              className={s.btnDanger}
              onClick={async () => {
                if (await removeMetric(dialog.metric.id)) setDialog(null);
              }}
            >
              Excluir
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function cellStyle(m: RmScorecardMetric, n: number | null, isCur: boolean): React.CSSProperties {
  const state = n === null ? null : targetState(m, n);
  const tone = state === "hit" ? "hit" : state === "miss" ? "miss" : null;
  return {
    background: tone ? `var(--${tone}-bg)` : isCur || state ? "#fff" : "transparent",
    color: tone ? `var(--${tone}-fg)` : INK,
    borderColor: isCur ? INK : tone ? "transparent" : "#d6cdbf",
    borderStyle: n === null && !isCur ? "dashed" : "solid",
  };
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" className={s.iconBtn} onClick={onClick} title={label} aria-label={label}>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {children}
      </svg>
    </button>
  );
}

function CompanyPicker({
  chips,
  value,
  onChange,
}: {
  chips: Chip[];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  return (
    <span className={s.row} style={{ gap: 5 }}>
      {[...chips, NORTH].map((p) => {
        const on = value === p.id;
        return (
          <button
            key={p.id}
            type="button"
            className={s.tag}
            style={{
              borderColor: p.color,
              background: on ? p.color : "transparent",
              color: on ? "#fff" : p.color,
            }}
            onClick={() => onChange(p.id)}
          >
            {p.tag}
          </button>
        );
      })}
    </span>
  );
}

const MODES: { k: ScorecardTargetMode; l: string }[] = [
  { k: "meta", l: "Meta da semana" },
  { k: "rumo", l: "Rumo a" },
  { k: "definir", l: "A definir" },
  { k: "acompanhar", l: "Só acompanhar" },
];

function ModePicker({
  value,
  onChange,
}: {
  value: ScorecardTargetMode;
  onChange: (m: ScorecardTargetMode) => void;
}) {
  return (
    <select
      className={s.mode}
      value={value}
      aria-label="Tipo de meta"
      onChange={(e) => onChange(e.target.value as ScorecardTargetMode)}
    >
      {MODES.map((x) => (
        <option key={x.k} value={x.k}>
          {x.l}
        </option>
      ))}
    </select>
  );
}

function DirectionPicker({
  value,
  onChange,
}: {
  value: ScorecardDirection;
  onChange: (d: ScorecardDirection) => void;
}) {
  const options: { k: ScorecardDirection; l: string }[] = [
    { k: "up", l: "↑ maior é melhor" },
    { k: "down", l: "↓ menor é melhor" },
  ];
  return (
    <span className={s.seg}>
      {options.map((x) => (
        <button
          key={x.k}
          type="button"
          className={value === x.k ? s.on : ""}
          onClick={() => onChange(x.k)}
        >
          {x.l}
        </button>
      ))}
    </span>
  );
}

function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className={s.overlay} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={s.dialog} role="dialog" aria-modal="true" aria-label={title}>
        <h2 className={s.dialogTitle}>{title}</h2>
        {children}
      </div>
    </div>
  );
}

function EditDialog({
  metric,
  chips,
  onClose,
  onSave,
}: {
  metric: RmScorecardMetric;
  chips: Chip[];
  onClose: () => void;
  onSave: (patch: ScorecardMetricInput) => Promise<void>;
}) {
  const [name, setName] = useState(metric.name);
  const [target, setTarget] = useState(formatNumber(metric.target));
  const [dir, setDir] = useState<ScorecardDirection>(metric.direction);
  const [mode, setMode] = useState<ScorecardTargetMode>(metric.target_mode);
  const [note, setNote] = useState(metric.target_note ?? "");
  const [company, setCompany] = useState<string | null>(
    metric.is_north_star ? NORTH.id : metric.company_id
  );
  const [busy, setBusy] = useState(false);
  const numeric = modeHasTarget(mode);
  const parsed = numeric ? parseNumber(target) : null;
  const valid = name.trim() !== "" && (!numeric || parsed !== null);

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    await onSave({
      name: name.trim(),
      target: parsed,
      target_mode: mode,
      target_note: note.trim() || null,
      direction: dir,
      ...placement(company),
    });
    setBusy(false);
  }

  return (
    <Dialog title="Editar métrica" onClose={onClose}>
      <label className={s.field}>
        <span className={s.eyebrow}>Nome</span>
        <input
          className={s.textIn}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          autoFocus
        />
      </label>
      <div className={s.field}>
        <span className={s.eyebrow}>Projeto</span>
        <CompanyPicker chips={chips} value={company} onChange={setCompany} />
      </div>
      <div className={s.field}>
        <span className={s.eyebrow}>Direção</span>
        <DirectionPicker value={dir} onChange={setDir} />
      </div>
      <div className={s.row} style={{ gap: 14, alignItems: "flex-end" }}>
        <div className={s.field}>
          <span className={s.eyebrow}>Tipo de meta</span>
          <ModePicker value={mode} onChange={setMode} />
        </div>
        <label className={s.field}>
          <span className={s.eyebrow}>Valor</span>
          <input
            className={s.metaIn}
            value={numeric ? target : ""}
            disabled={!numeric}
            inputMode="decimal"
            onChange={(e) => setTarget(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
        </label>
        <label className={s.field} style={{ flex: 1, minWidth: 140 }}>
          <span className={s.eyebrow}>Observação</span>
          <input
            className={s.textIn}
            style={{ width: "100%" }}
            value={note}
            placeholder="ex.: dólares"
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
        </label>
      </div>
      <div className={s.dialogActions}>
        <button type="button" className={s.btnGhost} onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className={s.btn} disabled={!valid || busy} onClick={submit}>
          Salvar
        </button>
      </div>
    </Dialog>
  );
}
