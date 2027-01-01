import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatNumber,
  hitsTarget,
  isoWeek,
  latestByMetric,
  mondayOf,
  parseNumber,
  recentWeeks,
  targetLabel,
  targetState,
  toDateKey,
  weekLabel,
} from './scorecardHelpers.ts'

describe('scorecard — semanas', () => {
  it('mondayOf devolve a segunda da semana (domingo pertence à semana anterior)', () => {
    assert.equal(toDateKey(mondayOf(new Date(2026, 11, 16))), '2026-12-14')
    assert.equal(toDateKey(mondayOf(new Date(2026, 11, 14))), '2026-12-14')
    assert.equal(toDateKey(mondayOf(new Date(2026, 11, 20))), '2026-12-14')
  })

  it('recentWeeks lista a semana atual primeiro', () => {
    const ws = recentWeeks(new Date(2026, 11, 16), 3).map(toDateKey)
    assert.deepEqual(ws, ['2026-12-14', '2026-12-07', '2026-11-30'])
  })

  it('isoWeek e rótulo batem com o design', () => {
    assert.equal(isoWeek(new Date(2026, 11, 14)), 51)
    assert.deepEqual(weekLabel(new Date(2026, 10, 9)), { code: 'S46', date: '9 nov' })
    assert.equal(isoWeek(new Date(2027, 0, 1)), 53)
  })
})

describe('scorecard — números e meta', () => {
  it('parseNumber aceita vírgula e rejeita lixo', () => {
    assert.equal(parseNumber('6,5'), 6.5)
    assert.equal(parseNumber(' 12 '), 12)
    assert.equal(parseNumber(''), null)
    assert.equal(parseNumber('abc'), null)
    assert.equal(parseNumber(0), 0)
  })

  it('formatNumber usa vírgula', () => {
    assert.equal(formatNumber(6.5), '6,5')
    assert.equal(formatNumber(null), '')
  })

  it('hitsTarget respeita a direção', () => {
    assert.equal(hitsTarget('up', 15, 15), true)
    assert.equal(hitsTarget('up', 15, 14), false)
    assert.equal(hitsTarget('down', 70, 70), true)
    assert.equal(hitsTarget('down', 70, 81), false)
  })
})

describe('scorecard — tipos de meta', () => {
  const m = { direction: 'up' as const, target: 100 }
  it('rumo a fica neutra até chegar; meta semanal marca erro', () => {
    assert.equal(targetState({ ...m, target_mode: 'rumo' }, 40), 'neutral')
    assert.equal(targetState({ ...m, target_mode: 'rumo' }, 100), 'hit')
    assert.equal(targetState({ ...m, target_mode: 'meta' }, 40), 'miss')
  })
  it('sem número é sempre neutra', () => {
    assert.equal(targetState({ direction: 'up', target: null, target_mode: 'definir' }, 0), 'neutral')
    assert.equal(targetState({ direction: 'down', target: null, target_mode: 'acompanhar' }, 9), 'neutral')
  })
  it('texto da meta', () => {
    assert.equal(targetLabel({ direction: 'up', target: 9600, target_mode: 'meta' }), '≥ 9.600')
    assert.equal(targetLabel({ ...m, target_mode: 'rumo' }), 'rumo a 100')
    assert.equal(targetLabel({ direction: 'up', target: null, target_mode: 'definir' }), 'a definir')
    assert.equal(targetLabel({ direction: 'up', target: null, target_mode: 'acompanhar' }), 'só acompanhar')
  })
})

describe('scorecard — último valor por métrica', () => {
  it('pega a semana mais recente de cada métrica', () => {
    const m = latestByMetric([
      { metric_id: 'a', week_start: '2026-11-30', value: 3 },
      { metric_id: 'a', week_start: '2026-12-07', value: 5 },
      { metric_id: 'b', week_start: '2026-11-23', value: 9 },
      { metric_id: 'a', week_start: '2026-11-23', value: 1 },
    ])
    assert.deepEqual(m.get('a'), { week_start: '2026-12-07', value: 5 })
    assert.deepEqual(m.get('b'), { week_start: '2026-11-23', value: 9 })
    assert.equal(m.get('c'), undefined)
  })
})
