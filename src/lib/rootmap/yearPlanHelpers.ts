/** Funções puras da Linha do ano (sem Supabase), testáveis com node:test. */
import { fromDateKey } from './scorecardHelpers.ts'

export type QuarterStatus = 'planejado' | 'agora' | 'revisado'
export type MilestoneStatus = 'aberto' | 'ok' | 'parcial' | 'nao'
export type ReviewDecision = 'levar' | 'descartar'

export const QUARTER_PERIOD = ['jan a mar', 'abr a jun', 'jul a set', 'out a dez']

const NEXT_STATUS: Record<MilestoneStatus, MilestoneStatus> = {
  aberto: 'ok',
  ok: 'parcial',
  parcial: 'nao',
  nao: 'aberto',
}

export function nextMilestoneStatus(s: MilestoneStatus): MilestoneStatus {
  return NEXT_STATUS[s]
}

/** Rótulo do quarter seguinte; depois do Q4 vem o próximo ano. */
export function nextQuarterLabel(q: { year: number; n: number }): string {
  return q.n < 4 ? `Q${q.n + 1}` : String(q.year + 1)
}

/** Ano de um plano novo e o quarter que começa como "Agora". Em dezembro já se planeja o ano seguinte. */
export function initialPlan(now: Date): { year: number; current: number } {
  if (now.getMonth() === 11) return { year: now.getFullYear() + 1, current: 1 }
  return { year: now.getFullYear(), current: Math.floor(now.getMonth() / 3) + 1 }
}

/** Quarter de uma semana: conta onde cai a quinta-feira (mesma regra da semana ISO). */
export function quarterOfWeek(weekStart: string): { year: number; n: number } {
  const d = fromDateKey(weekStart)
  d.setDate(d.getDate() + 3)
  return { year: d.getFullYear(), n: Math.floor(d.getMonth() / 3) + 1 }
}

/** Soma das semanas de cada quarter do ano: [Q1, Q2, Q3, Q4]. */
export function sumByQuarter(
  entries: { week_start: string; value: number }[],
  year: number
): number[] {
  const out = [0, 0, 0, 0]
  for (const e of entries) {
    const q = quarterOfWeek(e.week_start)
    if (q.year === year) out[q.n - 1] += e.value
  }
  return out.map((v) => Math.round(v * 100) / 100)
}

/** Marcos que ainda valem no quarter (nem levados nem descartados). */
export function liveMilestones<T extends { moved: boolean; dropped: boolean }>(ms: T[]): T[] {
  return ms.filter((m) => !m.moved && !m.dropped)
}
