/** Funções puras do Scorecard (sem Supabase), testáveis com node:test. */

/** up: maior ou igual · down: menor ou igual · eq: igual. */
export type ScorecardDirection = 'up' | 'down' | 'eq'

export const DIRECTION_SIGN: Record<ScorecardDirection, string> = { up: '≥', down: '≤', eq: '=' }

export type ScorecardUnit = 'number' | 'percent' | 'money'

export const UNITS: { k: ScorecardUnit; sign: string; label: string }[] = [
  { k: 'number', sign: '123', label: 'Número' },
  { k: 'percent', sign: '%', label: 'Porcentagem' },
  { k: 'money', sign: '$', label: 'Dinheiro' },
]

type TargetSpec = { direction: ScorecardDirection; target: number | null }

/** Valor para leitura, com o tipo: 1.200 · 82,5% · $ 9.600. */
export function formatValue(unit: ScorecardUnit, n: number | null | undefined): string {
  if (n === null || n === undefined) return ''
  const text = Math.abs(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 })
  const minus = n < 0 ? '-' : ''
  if (unit === 'percent') return `${minus}${text}%`
  return unit === 'money' ? `${minus}$ ${text}` : `${minus}${text}`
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

/** Interpreta texto digitado ('6,5', '82%', '$ 9.600') como número; vazio/inválido → null. */
export function parseNumber(v: unknown): number | null {
  if (v === undefined || v === null) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  let s = String(v).replace(/\s/g, '').replace(/^(-?)(?:R|US)?\$/i, '$1').replace(/%$/, '')
  if (s === '') return null
  // pt-BR: em 9.600 o ponto separa milhar.
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '')
  const n = Number(s.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

/** Número → texto em pt-BR com vírgula decimal. */
export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined) return ''
  return String(n).replace('.', ',')
}

export function hitsTarget(direction: ScorecardDirection, target: number, value: number): boolean {
  if (direction === 'eq') return value === target
  return direction === 'up' ? value >= target : value <= target
}

/** Fora da meta é o único caso que ganha cor; métrica sem número nunca está fora. */
export function missesTarget(m: TargetSpec, value: number): boolean {
  return m.target !== null && !hitsTarget(m.direction, m.target, value)
}

export function targetLabel(m: TargetSpec & { unit: ScorecardUnit }): string {
  if (m.target === null) return '—'
  return `${DIRECTION_SIGN[m.direction]} ${formatValue(m.unit, m.target)}`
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
