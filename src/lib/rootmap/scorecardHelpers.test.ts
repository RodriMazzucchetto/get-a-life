import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatNumber,
  formatValue,
  hitsTarget,
  isoWeek,
  latestByMetric,
  missesTarget,
  mondayOf,
  parseNumber,
  recentWeeks,
  targetLabel,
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
    assert.equal(parseNumber('82,5%'), 82.5)
    assert.equal(parseNumber('$ 9.600'), 9600)
    assert.equal(parseNumber('R$ 1.250.000,50'), 1250000.5)
    assert.equal(parseNumber('-$ 300'), -300)
    assert.equal(parseNumber('6.5'), 6.5)
    assert.equal(parseNumber(1.234), 1.234)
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

describe('scorecard — meta', () => {
  it('só fica fora da meta quando há número e o valor não chega', () => {
    assert.equal(missesTarget({ direction: 'up', target: 100 }, 40), true)
    assert.equal(missesTarget({ direction: 'up', target: 100 }, 100), false)
    assert.equal(missesTarget({ direction: 'down', target: 5 }, 6), true)
    assert.equal(missesTarget({ direction: 'eq', target: 3 }, 3), false)
    assert.equal(missesTarget({ direction: 'eq', target: 3 }, 4), true)
    assert.equal(missesTarget({ direction: 'up', target: null }, 0), false)
  })
  it('valor mostra o tipo', () => {
    assert.equal(formatValue('number', 1200), '1.200')
    assert.equal(formatValue('percent', 82.5), '82,5%')
    assert.equal(formatValue('money', 9600), '$ 9.600')
    assert.equal(formatValue('money', -300), '-$ 300')
    assert.equal(formatValue('money', null), '')
  })
  it('texto: sinal e número com o tipo', () => {
    assert.equal(targetLabel({ direction: 'up', target: 9600, unit: 'money' }), '≥ $ 9.600')
    assert.equal(targetLabel({ direction: 'down', target: 2.5, unit: 'percent' }), '≤ 2,5%')
    assert.equal(targetLabel({ direction: 'eq', target: 7, unit: 'number' }), '= 7')
    assert.equal(targetLabel({ direction: 'up', target: null, unit: 'money' }), '—')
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
