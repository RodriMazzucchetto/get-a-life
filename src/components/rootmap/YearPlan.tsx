"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { InlineEditable } from "./InlineEditable";
import styles from "./yearPlan.module.css";
import type { RmScorecardMetric } from "@/lib/rootmap/scorecard";
import { formatValue, parseNumber, type ScorecardUnit } from "@/lib/rootmap/scorecardHelpers";
import type { TreeObjective } from "@/lib/rootmap/types";
import {
  closeQuarterReview,
  createMilestone,
  fetchQuarterActuals,
  loadYearPlan,
  setPlanMetric,
  updateMilestone,
  updateQuarter,
  type RmMilestone,
  type YearPlan as Plan,
} from "@/lib/rootmap/yearPlan";
import {
  QUARTER_PERIOD,
  liveMilestones,
  nextMilestoneStatus,
  nextQuarterLabel,
  type MilestoneStatus,
  type QuarterStatus,
  type ReviewDecision,
} from "@/lib/rootmap/yearPlanHelpers";

type Quarter = Plan["quarters"][number];
type QuarterPatch = Partial<Pick<Quarter, "target" | "theme" | "done_when">>;

const STATUS: Record<MilestoneStatus, { glyph: string; label: string }> = {
  aberto: { glyph: "", label: "Em aberto" },
  ok: { glyph: "✓", label: "Atingido" },
  parcial: { glyph: "◐", label: "Parcial" },
  nao: { glyph: "✕", label: "Não atingido" },
};
const QUARTER_STATUS: Record<QuarterStatus, string> = {
  planejado: "Planejado",
  agora: "Agora",
  revisado: "Revisado",
};

const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** Linha do ano: meta, marcos e review de cada quarter de um objetivo. */
export function YearPlan({
  objective,
  metrics,
  metricsLoading,
}: {
  objective: TreeObjective;
  /** Métricas ativas do Scorecard da empresa do objetivo. */
  metrics: RmScorecardMetric[];
  metricsLoading: boolean;
}) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [actuals, setActuals] = useState<number[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const objectiveId = objective.id;

  const load = useCallback(async () => {
    try {
      setPlan(await loadYearPlan(objectiveId));
    } catch (e) {
      setError(message(e, "Erro ao carregar a linha do ano"));
    }
  }, [objectiveId]);

  useEffect(() => {
    void load();
  }, [load]);

  const metricId = plan?.metricId ?? null;
  const year = plan?.quarters[0]?.year;
  useEffect(() => {
    if (!metricId || !year) return;
    let stale = false;
    fetchQuarterActuals(metricId, year)
      .then((v) => !stale && setActuals(v))
      .catch((e) => !stale && setError(message(e, "Erro ao ler o Scorecard")));
    return () => {
      stale = true;
    };
  }, [metricId, year]);

  // Uma gravação de cada vez: cliques rápidos chegam ao banco na ordem certa.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const persist = useCallback(
    (run: () => Promise<unknown>) => {
      setError(null);
      queue.current = queue.current.then(async () => {
        try {
          await run();
        } catch (e) {
          await load();
          setError(message(e, "Erro ao salvar"));
        }
      });
      return queue.current;
    },
    [load]
  );

  function patchQuarter(id: string, fn: (q: Quarter) => Quarter) {
    setPlan((p) => p && { ...p, quarters: p.quarters.map((q) => (q.id === id ? fn(q) : q)) });
  }

  function patchMilestone(
    m: RmMilestone,
    patch: Partial<Pick<RmMilestone, "title" | "status" | "solution_id">>
  ) {
    patchQuarter(m.quarter_id, (q) => ({
      ...q,
      milestones: q.milestones.map((x) => (x.id === m.id ? { ...x, ...patch } : x)),
    }));
    void persist(() => updateMilestone(m.id, patch));
  }

  function addMilestone(q: Quarter, title: string) {
    void persist(async () => {
      const last = q.milestones[q.milestones.length - 1];
      const created = await createMilestone({
        quarter_id: q.id,
        title,
        pos: Math.max(last?.pos ?? 0, 0) + 1000,
      });
      patchQuarter(q.id, (cur) => ({ ...cur, milestones: [...cur.milestones, created] }));
    });
  }

  function changeQuarter(q: Quarter, patch: QuarterPatch) {
    patchQuarter(q.id, (cur) => ({ ...cur, ...patch }));
    void persist(() => updateQuarter(q.id, patch));
  }

  function changeMetric(id: string | null) {
    setActuals(null);
    setPlan((p) => p && { ...p, metricId: id });
    void persist(() => setPlanMetric(objectiveId, id));
  }

  if (!plan) {
    return (
      <p className={error ? "text-[14px] text-red-700" : "text-[14px] text-[var(--rm-muted)]"}>
        {error ?? "Carregando a linha do ano…"}
      </p>
    );
  }

  const current = plan.quarters.find((q) => q.status === "agora");
  const targets = plan.quarters.flatMap((q) => (q.target === null ? [] : [q.target]));
  const unit = metrics.find((m) => m.id === metricId)?.unit ?? "number";
  const knownMetric = metrics.some((m) => m.id === metricId);

  return (
    <section
      className={styles.root}
      style={{ "--acc": objective.color } as React.CSSProperties}
      aria-label="Linha do ano"
    >
      <div className={styles.head}>
        <h2>Linha do ano · {year}</h2>
        <p>
          O que precisa ser verdade no fim de cada quarter. Clique no círculo do marco: ✓ atingido
          · ◐ parcial · ✕ não atingido.
        </p>
      </div>

      <div className={styles.metric}>
        <label htmlFor="plan-metric" className={styles.eyebrow}>
          Métrica principal
        </label>
        <select
          id="plan-metric"
          value={metricId ?? ""}
          onChange={(e) => changeMetric(e.target.value || null)}
        >
          <option value="">Escolher do Scorecard…</option>
          {metricId && !knownMetric && (
            <option value={metricId}>
              {metricsLoading ? "Carregando…" : "Métrica arquivada ou de outra empresa"}
            </option>
          )}
          {metrics.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <span className={styles.reviewText}>
          {metricId
            ? "O real de cada quarter é a soma das semanas no Scorecard."
            : "Escolha para o real de cada quarter vir do Scorecard."}
          {targets.length > 0 && ` Meta do ano: ${formatValue(unit, targets.reduce((a, b) => a + b, 0))}.`}
        </span>
      </div>

      <div className={styles.grid}>
        <div className={styles.half} style={{ gridColumn: "1 / 3" }}>
          1º semestre · plantar e descobrir
        </div>
        <div className={styles.half} style={{ gridColumn: "4 / 6" }}>
          2º semestre · escalar o que funcionou
        </div>
        {plan.quarters.map((q) => (
          <Fragment key={q.id}>
            {q.n === 3 && (
              <div className={styles.divider}>
                <i />
                <span>Julho · ponto de decisão</span>
                <i />
              </div>
            )}
            <QuarterColumn
              quarter={q}
              quarters={plan.quarters}
              actual={metricId ? (actuals?.[q.n - 1] ?? null) : null}
              unit={unit}
              objective={objective}
              reviewing={reviewing}
              onChange={(patch) => changeQuarter(q, patch)}
              onPatch={patchMilestone}
              onAdd={(t) => addMilestone(q, t)}
              onReview={() => setReviewing(true)}
            />
          </Fragment>
        ))}
      </div>

      {error && (
        <p role="alert" className="text-[14px] text-red-700">
          {error}
        </p>
      )}

      {reviewing && current && (
        <ReviewPanel
          key={current.id}
          quarter={current}
          onCancel={() => setReviewing(false)}
          onClose={async (input) => {
            // Espera gravações pendentes: o review decide pelo que está no banco.
            await queue.current;
            await closeQuarterReview({ quarterId: current.id, ...input });
            setReviewing(false);
            await load();
          }}
        />
      )}
    </section>
  );
}

function StatusDot({ milestone, onClick }: { milestone: RmMilestone; onClick?: () => void }) {
  const s = STATUS[milestone.status];
  if (!onClick) {
    return (
      <span className={styles.dot} data-status={milestone.status} role="img" aria-label={s.label}>
        {s.glyph}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={styles.dot}
      data-status={milestone.status}
      title={s.label}
      aria-label={`${milestone.title}: ${s.label}. Clique para mudar`}
      onClick={onClick}
    >
      {s.glyph}
    </button>
  );
}

function QuarterColumn({
  quarter: q,
  quarters,
  actual,
  unit,
  objective,
  reviewing,
  onChange,
  onPatch,
  onAdd,
  onReview,
}: {
  quarter: Quarter;
  quarters: Quarter[];
  actual: number | null;
  unit: ScorecardUnit;
  objective: TreeObjective;
  reviewing: boolean;
  onChange: (patch: QuarterPatch) => void;
  onPatch: (
    m: RmMilestone,
    patch: Partial<Pick<RmMilestone, "title" | "status" | "solution_id">>
  ) => void;
  onAdd: (title: string) => void;
  onReview: () => void;
}) {
  const [draft, setDraft] = useState("");
  const isCurrent = q.status === "agora";
  // Quarter revisado é histórico: não muda mais.
  const locked = q.status === "revisado";
  const live = liveMilestones(q.milestones);
  const ok = live.filter((m) => m.status === "ok").length;
  const pct =
    actual !== null && q.target ? Math.max(0, Math.min(100, (actual / q.target) * 100)) : 0;

  return (
    <div className={`${styles.q} ${isCurrent ? styles.current : ""}`}>
      <div className={styles.qh}>
        <b>Q{q.n}</b>
        <span className={styles.period}>{QUARTER_PERIOD[q.n - 1]}</span>
        <span className={styles.status} data-status={q.status}>
          {QUARTER_STATUS[q.status]}
        </span>
      </div>
      {locked ? (
        q.theme && <div className={styles.theme}>{q.theme}</div>
      ) : (
        <InlineEditable
          className={styles.theme}
          value={q.theme ?? ""}
          placeholder="Tema do quarter"
          onCommit={(t) => onChange({ theme: t || null })}
        />
      )}

      <div className={styles.pace}>
        <div className={styles.paceLabel}>
          <span>Meta do quarter</span>
          <span className={styles.paceValue}>
            {actual === null ? "—" : formatValue(unit, actual)} de{" "}
            {locked ? (
              q.target === null ? "—" : formatValue(unit, q.target)
            ) : (
              <TargetInput key={q.target} n={q.n} value={q.target} onCommit={(target) => onChange({ target })} />
            )}
          </span>
        </div>
        <div
          className={styles.bar}
          role="progressbar"
          aria-label={`Progresso do Q${q.n}`}
          aria-valuenow={Math.round(pct)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className={styles.marcosHead}>
        Marcos · {ok} de {live.length} atingidos
      </div>
      {q.milestones.map((m) => {
        const gone = m.moved || m.dropped;
        const readOnly = locked || gone;
        const from = quarters.find((x) => x.id === m.from_quarter_id);
        const note = m.moved
          ? `levado para ${q.n < 4 ? "o " : ""}${nextQuarterLabel(q)}`
          : m.dropped
            ? "descartado no review"
            : from
              ? `veio do Q${from.n}`
              : null;
        return (
          <div key={m.id} className={`${styles.marco} ${gone ? styles.gone : ""}`}>
            <StatusDot
              milestone={m}
              onClick={
                readOnly
                  ? undefined
                  : () => onPatch(m, { status: nextMilestoneStatus(m.status) })
              }
            />
            <div className={styles.body}>
              {readOnly ? (
                <span className={styles.title}>{m.title}</span>
              ) : (
                <MilestoneTitle title={m.title} onCommit={(title) => onPatch(m, { title })} />
              )}
              <SolutionLink
                objective={objective}
                milestone={m}
                readOnly={readOnly}
                onChange={(solution_id) => onPatch(m, { solution_id })}
              />
              {note && <span className={styles.note}>{note}</span>}
            </div>
          </div>
        );
      })}

      {!locked && (
        <input
          className={styles.add}
          value={draft}
          placeholder="+ marco"
          aria-label={`Novo marco no Q${q.n}`}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            const title = draft.trim();
            if (!title) return;
            setDraft("");
            onAdd(title);
          }}
        />
      )}

      {(!locked || q.done_when) && (
        <div className={styles.doneWhen}>
          <div className={styles.eyebrow}>Fecha quando</div>
          {locked ? (
            <div>{q.done_when}</div>
          ) : (
            <InlineEditable
              value={q.done_when ?? ""}
              placeholder="O que fecha este quarter"
              onCommit={(t) => onChange({ done_when: t || null })}
            />
          )}
        </div>
      )}

      {locked && (
        <div className={styles.reviewNote}>
          <div className={styles.eyebrow}>Review</div>
          <div>
            <strong>Aprendemos:</strong> {q.review_learned ?? "sem nota"}
          </div>
          <div>
            <strong>Muda na rota:</strong> {q.review_changed ?? "sem nota"}
          </div>
        </div>
      )}
      {isCurrent && !reviewing && (
        <button type="button" className={styles.reviewBtn} onClick={onReview}>
          Fazer review do quarter
        </button>
      )}
    </div>
  );
}

function TargetInput({
  n,
  value,
  onCommit,
}: {
  n: number;
  value: number | null;
  onCommit: (v: number | null) => void;
}) {
  const initial = value === null ? "" : fmt(value);
  const [text, setText] = useState(initial);
  return (
    <input
      className={styles.target}
      value={text}
      inputMode="decimal"
      placeholder="meta"
      aria-label={`Meta do Q${n}`}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={() => {
        if (text.trim() === initial) return;
        // pt-BR: ponto separa milhar, vírgula separa decimal.
        const next = parseNumber(text.replace(/\.(?=\d{3}(\D|$))/g, ""));
        if ((next === null && text.trim()) || (next !== null && next < 0)) {
          setText(initial);
          return;
        }
        setText(next === null ? "" : fmt(next));
        if (next !== value) onCommit(next);
      }}
    />
  );
}

/** Editável no lugar; apagar o texto todo volta ao anterior (marco não se apaga). */
function MilestoneTitle({
  title,
  onCommit,
}: {
  title: string;
  onCommit: (title: string) => void;
}) {
  const [resets, setResets] = useState(0);
  return (
    <InlineEditable
      key={resets}
      as="span"
      className={styles.title}
      value={title}
      onCommit={(next) => (next ? onCommit(next) : setResets((r) => r + 1))}
    />
  );
}

function SolutionLink({
  objective,
  milestone: m,
  readOnly,
  onChange,
}: {
  objective: TreeObjective;
  milestone: RmMilestone;
  readOnly: boolean;
  onChange: (solutionId: string | null) => void;
}) {
  const all = objective.opportunities.flatMap((o) => o.solutions);
  const linked = all.find((s) => s.id === m.solution_id);
  if (readOnly) return linked ? <span className={styles.link}>↳ {linked.title}</span> : null;

  const options = all.filter((s) => s.id === m.solution_id || !s.archived_at);
  if (!options.length) return null;
  return (
    <select
      className={styles.link}
      data-empty={!linked}
      value={linked?.id ?? ""}
      aria-label={`Solução ligada ao marco ${m.title}`}
      onChange={(e) => onChange(e.target.value || null)}
    >
      <option value="">{linked ? "Sem solução" : "↳ ligar a uma solução"}</option>
      {options.map((s) => (
        <option key={s.id} value={s.id}>
          ↳ {s.title}
        </option>
      ))}
    </select>
  );
}

function ReviewPanel({
  quarter: q,
  onCancel,
  onClose,
}: {
  quarter: Quarter;
  onCancel: () => void;
  onClose: (input: {
    decisions: Record<string, ReviewDecision>;
    learned: string;
    changed: string;
  }) => Promise<void>;
}) {
  const [choices, setChoices] = useState<Record<string, ReviewDecision>>({});
  const [learned, setLearned] = useState("");
  const [changed, setChanged] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const live = liveMilestones(q.milestones);
  const count = (s: MilestoneStatus) => live.filter((m) => m.status === s).length;
  const pending = live.filter((m) => m.status !== "ok");
  const undecided = pending.filter((m) => !choices[m.id]).length;
  const next = nextQuarterLabel(q);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onClose({
        decisions: Object.fromEntries(
          pending.map((m) => [m.id, choices[m.id]])
        ) as Record<string, ReviewDecision>,
        learned,
        changed,
      });
    } catch (e) {
      setError(message(e, "Erro ao fechar o review"));
      setBusy(false);
    }
  }

  return (
    <div className={styles.review} ref={ref}>
      <div className={styles.head}>
        <h3>Review do Q{q.n}</h3>
        <span className={styles.reviewText}>
          {count("ok")} atingidos · {count("parcial")} parciais · {count("nao")} não atingidos ·{" "}
          {count("aberto")} em aberto
        </span>
      </div>
      <p className={styles.reviewText}>
        Para cada marco que não foi atingido, decida: levar para {q.n < 4 ? "o próximo quarter" : next}{" "}
        ou descartar. O plano original fica riscado, para você ver em dezembro quanto a rota mudou.
      </p>
      {q.done_when && (
        <p className={styles.reviewText}>
          <strong>Fecha quando:</strong> {q.done_when}
        </p>
      )}
      <div>
        {live.map((m) => (
          <div key={m.id} className={styles.row}>
            <StatusDot milestone={m} />
            <span className={styles.title}>{m.title}</span>
            <span className={styles.rowStatus}>{STATUS[m.status].label}</span>
            {m.status !== "ok" &&
              (
                [
                  ["levar", `Levar para ${q.n < 4 ? "o " : ""}${next}`],
                  ["descartar", "Descartar"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  className={styles.opt}
                  aria-pressed={choices[m.id] === k}
                  onClick={() => setChoices((c) => ({ ...c, [m.id]: k }))}
                >
                  {label}
                </button>
              ))}
          </div>
        ))}
      </div>
      <div className={styles.two}>
        <label>
          <span className={styles.eyebrow}>O que aprendemos</span>
          <textarea rows={3} value={learned} onChange={(e) => setLearned(e.target.value)} />
        </label>
        <label>
          <span className={styles.eyebrow}>O que muda na rota</span>
          <textarea rows={3} value={changed} onChange={(e) => setChanged(e.target.value)} />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-[14px] text-red-700">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button
          type="button"
          className="rm-btn disabled:opacity-40"
          disabled={busy || undecided > 0}
          onClick={() => void submit()}
        >
          {busy
            ? "Fechando…"
            : q.n < 4
              ? "Fechar review e abrir o próximo quarter"
              : "Fechar review do ano"}
        </button>
        <button type="button" className="rm-btn rm-btn-ghost" disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
        {undecided > 0 && (
          <span className={styles.reviewText}>
            Falta decidir {undecided} {undecided === 1 ? "marco" : "marcos"}.
          </span>
        )}
      </div>
    </div>
  );
}
