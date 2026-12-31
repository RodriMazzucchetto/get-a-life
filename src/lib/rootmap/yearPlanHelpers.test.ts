import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  initialPlan,
  liveMilestones,
  nextMilestoneStatus,
  nextQuarterLabel,
  quarterOfWeek,
  sumByQuarter,
} from './yearPlanHelpers.ts'

describe('linha do ano', () => {
  it('o clique percorre aberto → ok → parcial → não → aberto', () => {
    assert.equal(nextMilestoneStatus('aberto'), 'ok')
    assert.equal(nextMilestoneStatus('ok'), 'parcial')
    assert.equal(nextMilestoneStatus('parcial'), 'nao')
    assert.equal(nextMilestoneStatus('nao'), 'aberto')
  })

  it('depois do Q4 vem o ano seguinte', () => {
    assert.equal(nextQuarterLabel({ year: 2027, n: 1 }), 'Q2')
    assert.equal(nextQuarterLabel({ year: 2027, n: 4 }), '2028')
  })

  it('plano criado em dezembro é do ano seguinte', () => {
    assert.deepEqual(initialPlan(new Date(2026, 11, 31)), { year: 2027, current: 1 })
    assert.deepEqual(initialPlan(new Date(2027, 0, 1)), { year: 2027, current: 1 })
    assert.deepEqual(initialPlan(new Date(2027, 7, 10)), { year: 2027, current: 3 })
  })

  it('semana que cruza a virada conta onde cai a quinta-feira', () => {
    assert.deepEqual(quarterOfWeek('2026-12-28'), { year: 2026, n: 4 })
    assert.deepEqual(quarterOfWeek('2027-01-04'), { year: 2027, n: 1 })
    assert.deepEqual(quarterOfWeek('2027-03-29'), { year: 2027, n: 2 })
  })

  it('soma por quarter ignora outros anos', () => {
    assert.deepEqual(
      sumByQuarter(
        [
          { week_start: '2026-12-28', value: 99 },
          { week_start: '2027-01-04', value: 0.1 },
          { week_start: '2027-03-22', value: 0.2 },
          { week_start: '2027-07-05', value: 7 },
        ],
        2027
      ),
      [0.3, 0, 7, 0]
    )
  })

  it('levados e descartados saem da contagem', () => {
    const base = { moved: false, dropped: false }
    assert.equal(liveMilestones([base, { ...base, moved: true }, { ...base, dropped: true }]).length, 1)
  })
})
