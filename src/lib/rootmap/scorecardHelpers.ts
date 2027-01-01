/** Funções puras do Scorecard (sem Supabase), testáveis com node:test. */

export type ScorecardDirection = 'up' | 'down'

/** meta: bate ou não na semana · rumo: acumula até chegar · definir/acompanhar: sem número. */
export type ScorecardTargetMode = 'meta' | 'rumo' | 'definir' | 'acompanhar'

type TargetSpec = {
  direction: ScorecardDirection
  target: number | null
  target_mode: ScorecardTargetMode
}

export function modeHasTarget(mode: ScorecardTargetMode): boolean {
  return mode === 'meta' || mode === 'rumo'
}

export const MONTHS_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Data local → 'YYYY-MM-DD'. */
export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 'YYYY-MM-DD' → Date local (meia-noite). */
export function fromDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Segunda-feira (local) da semana de `d`. */
export function mondayOf(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))
}

/** Número da semana ISO-8601. */
export function isoWeek(dt: Date): number {
  const d = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()))
  const wd = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - wd)
  const y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - y0.getTime()) / 86400000 + 1) / 7)
}

/** As `count` últimas segundas-feiras, da semana atual para trás. */
export function recentWeeks(now: Date, count = 8): Date[] {
  const monday = mondayOf(now)
  const out: Date[] = []
  for (let i = 0; i < count; i++) {
    out.push(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7 * i))
  }
  return out
}

/** Interpreta texto digitado ('6,5', ' 12 ') como número; vazio/inválido → null. */
export function parseNumber(v: unknown): number | null {
  if (v === undefined || v === null) return null
  const s = String(v).trim()
  if (s === '') return null
  const n = Number(s.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

/** Número → texto em pt-BR com vírgula decimal. */
export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined) return ''
  return String(n).replace('.', ',')
}

export function hitsTarget(direction: ScorecardDirection, target: number, value: number): boolean {
  return direction === 'up' ? value >= target : value <= target
}

/** Cor do valor: "rumo a" ainda em curso e métricas sem número ficam neutras. */
export function targetState(m: TargetSpec, value: number): 'hit' | 'miss' | 'neutral' {
  if (m.target === null || !modeHasTarget(m.target_mode)) return 'neutral'
  if (hitsTarget(m.direction, m.target, value)) return 'hit'
  return m.target_mode === 'rumo' ? 'neutral' : 'miss'
}

export function targetLabel(m: TargetSpec): string {
  if (m.target_mode === 'acompanhar') return 'só acompanhar'
  if (m.target_mode === 'definir' || m.target === null) return 'a definir'
  const n = m.target.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
  return m.target_mode === 'rumo' ? `rumo a ${n}` : `${m.direction === 'up' ? '≥' : '≤'} ${n}`
}

export function weekLabel(d: Date): { code: string; date: string } {
  return { code: `S${isoWeek(d)}`, date: `${d.getDate()} ${MONTHS_PT[d.getMonth()]}` }
}

/** Para cada métrica, o valor da semana mais recente preenchida. */
export function latestByMetric<T extends { metric_id: string; week_start: string; value: number }>(
  entries: T[]
): Map<string, { week_start: string; value: number }> {
  const out = new Map<string, { week_start: string; value: number }>()
  for (const e of entries) {
    const cur = out.get(e.metric_id)
    if (!cur || e.week_start > cur.week_start) {
      out.set(e.metric_id, { week_start: e.week_start, value: e.value })
    }
  }
  return out
}
