import { HealthMetric } from '@/types'
import { HealthGoal, dayValueForCategory } from '@/services/goals'
import { todayStr } from '@/lib/localDate'

/** Estado de um dia na trilha semanal de uma meta. */
export type GoalDayStatus = 'hit' | 'partial' | 'empty'

export interface GoalDayPoint {
  date: string
  /** 0 = domingo … 6 = sábado (Date.getDay()). */
  weekday: number
  current: number
  target: number
  /** 0–100, limitado; 0 quando target <= 0. */
  percent: number
  status: GoalDayStatus
  isToday: boolean
  /** true quando o dia é posterior a hoje (futuro dentro da semana corrente). */
  isFuture: boolean
}

export interface GoalWeekStats {
  days: GoalDayPoint[]
  /** Dias da semana JÁ decorridos (incluindo hoje) com meta definida. */
  elapsedDays: number
  /** Quantos dos dias decorridos bateram a meta. */
  hitDays: number
  /** 0–100 — dias cumpridos / dias decorridos. */
  percent: number
}

/** Estado de um dia no resumo geral (todas as metas ativas). */
export interface OverallDayPoint {
  date: string
  weekday: number
  /** 0–100 — média do percentual das metas com registro no dia. */
  percent: number
  /** Metas com algum registro no dia. */
  logged: number
  total: number
  hitCount: number
  isToday: boolean
  isFuture: boolean
}

export interface OverallWeekStats {
  days: OverallDayPoint[]
  elapsedDays: number
  /** 0–100 — média do percentual diário dos dias decorridos. */
  percent: number
  bestDay: OverallDayPoint | null
  worstDay: OverallDayPoint | null
  /** Metas com ao menos um registro na semana (para a mensagem do resumo). */
  goalsLogged: number
}

const today = () => todayStr()

function pct(current: number, target: number): number {
  if (target <= 0) return 0
  return Math.min(100, Math.round((current / target) * 100))
}

/** Trilha semanal (seg→dom) de UMA meta. Reusa dayValueForCategory/goals.ts. */
export function buildGoalWeek(
  goal: Pick<HealthGoal, 'category' | 'target_value'>,
  metrics: HealthMetric[],
  refDate = today(),
): GoalWeekStats {
  const target = Number(goal.target_value || 0)
  const ref = new Date(`${refDate}T12:00:00`)
  const dow = ref.getDay() // 0=dom
  // Segunda-feira da semana corrente
  const monday = new Date(ref)
  monday.setDate(ref.getDate() - ((dow + 6) % 7))

  const days: GoalDayPoint[] = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    const date = localDateOf(d)
    const future = date > refDate
    const current = future ? 0 : dayValueForCategory(metrics, goal.category, date)
    const percent = pct(current, target)
    days.push({
      date,
      weekday: d.getDay(),
      current,
      target,
      percent,
      status:
        percent >= 100
          ? 'hit'
          : current > 0
            ? 'partial'
            : future || current === 0
              ? 'empty'
              : 'empty',
      isToday: date === refDate,
      isFuture: future,
    })
  }
  const elapsed = days.filter((d) => !d.isFuture)
  const hitDays = elapsed.filter((d) => d.status === 'hit').length
  return {
    days,
    elapsedDays: elapsed.length,
    hitDays,
    percent: elapsed.length > 0 ? Math.round((hitDays / elapsed.length) * 100) : 0,
  }
}

function localDateOf(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * Resumo semanal geral (todas as metas ativas).
 * Percentual do dia = média do percentual das metas COM registro naquele dia
 * (dias sem nenhum registro não puxam a média para baixo).
 */
export function buildOverallWeek(
  goals: HealthGoal[],
  metrics: HealthMetric[],
  refDate = today(),
): OverallWeekStats {
  const ref = new Date(`${refDate}T12:00:00`)
  const dow = ref.getDay()
  const monday = new Date(ref)
  monday.setDate(ref.getDate() - ((dow + 6) % 7))

  const days: OverallDayPoint[] = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    const date = localDateOf(d)
    const future = date > refDate
    let logged = 0
    let hitCount = 0
    let percentSum = 0
    for (const goal of goals) {
      if (future) break
      const current = dayValueForCategory(metrics, goal.category, date)
      if (current > 0) {
        logged++
        percentSum += pct(current, Number(goal.target_value || 0))
        if (current >= Number(goal.target_value || 0)) hitCount++
      }
    }
    days.push({
      date,
      weekday: d.getDay(),
      percent: logged > 0 ? Math.round(percentSum / logged) : 0,
      logged,
      total: goals.length,
      hitCount,
      isToday: date === refDate,
      isFuture: future,
    })
  }

  const elapsed = days.filter((d) => !d.isFuture)
  const scored = elapsed.filter((d) => d.logged > 0)
  const percent =
    scored.length > 0 ? Math.round(scored.reduce((s, d) => s + d.percent, 0) / scored.length) : 0
  const bestDay =
    scored.length > 0 ? scored.reduce((b, d) => (d.percent > b.percent ? d : b)) : null
  const worstDay =
    scored.length > 0 ? scored.reduce((w, d) => (d.percent < w.percent ? d : w)) : null
  const goalsLogged = new Set(
    goals.filter((g) =>
      metrics.some(
        (m) =>
          (m.category || '') === g.category &&
          (m.date_time || '').slice(0, 10) >= localDateOf(monday) &&
          (m.date_time || '').slice(0, 10) <= refDate,
      ),
    ),
  ).size

  return { days, elapsedDays: elapsed.length, percent, bestDay, worstDay, goalsLogged }
}

/** Metas cumpridas na semana inteira (para o resumo geral). */
export function goalsHitDaysTotal(week: GoalWeekStats[]): { hit: number; of: number } {
  const hit = week.reduce((s, w) => s + w.hitDays, 0)
  const of = week.reduce((s, w) => s + w.elapsedDays, 0)
  return { hit, of }
}
