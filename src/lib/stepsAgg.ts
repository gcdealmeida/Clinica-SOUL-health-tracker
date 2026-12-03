import { HealthMetric } from '@/types'
import { todayStr } from '@/lib/localDate'

/**
 * Agregação da categoria 'passos' (health_metrics) para a área de Atividade.
 * Cada registro traz o valor acumulado do dia informado pelo relógio/app
 * (ex.: 7500 passos às 22:00), então a soma diária usa o ÚLTIMO valor
 * conhecido de cada dia — somar tudo duplicaria o mesmo contador.
 */

const dayOf = (m: HealthMetric): string => (m.date_time || '').slice(0, 10)

/** Último valor numérico informado em cada dia (mapa data → passos). */
export function dailyLastValues(steps: HealthMetric[]): Map<string, number> {
  const byDay = new Map<string, number>()
  // registros vêm ordenados por -date_time; sobrescrever mantém o primeiro = mais recente
  for (const m of steps) {
    const day = dayOf(m)
    if (!day) continue
    if (!byDay.has(day)) byDay.set(day, Number(m.numeric_value || 0))
  }
  return byDay
}

/** Total de passos de um dia específico (AAAA-MM-DD), 0 quando sem registro. */
export function stepsOfDate(steps: HealthMetric[], date: string): number {
  const rel = steps.filter((m) => dayOf(m) === date)
  if (rel.length === 0) return 0
  // último registro do dia (maior date_time) = acumulado mais fiel
  const last = [...rel].sort((a, b) => b.date_time.localeCompare(a.date_time))[0]
  return Number(last?.numeric_value || 0)
}

/** Total do dia corrente. */
export function stepsToday(steps: HealthMetric[]): number {
  return stepsOfDate(steps, todayStr())
}

/** Soma de uma janela de N dias fechando em hoje (1 = só hoje). */
export function stepsSumWindow(steps: HealthMetric[], days: number): number {
  const perDay = dailyLastValues(steps)
  let total = 0
  for (let i = 0; i < days; i++) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    total += perDay.get(key) || 0
  }
  return total
}

/** Total da semana: últimos 7 dias fechando em hoje. */
export const stepsWeek = (steps: HealthMetric[]): number => stepsSumWindow(steps, 7)

/** Total do mês corrente (do dia 1 até hoje). */
export function stepsCurrentMonth(steps: HealthMetric[]): number {
  const perDay = dailyLastValues(steps)
  const n = new Date()
  const y = n.getFullYear()
  const m = n.getMonth()
  let total = 0
  const daysInMonth = new Date(y, m + 1, 0).getDate()
  for (let day = 1; day <= n.getDate(); day++) {
    const key = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    total += perDay.get(key) || 0
  }
  void daysInMonth
  return total
}

export interface StepsSeriesPoint {
  date: string // AAAA-MM-DD
  label: string // "Seg 02/12"
  value: number
}

const WD = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

const labelOf = (dateKey: string): string => {
  const d = new Date(`${dateKey}T12:00:00`)
  if (isNaN(d.getTime())) return dateKey
  return `${WD[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Série diária dos últimos N dias (hoje incluso) — para os gráficos. */
export function stepsSeries(steps: HealthMetric[], days: number): StepsSeriesPoint[] {
  const perDay = dailyLastValues(steps)
  const out: StepsSeriesPoint[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    out.push({ date: key, label: labelOf(key), value: perDay.get(key) || 0 })
  }
  return out
}

/** Série de totais por dia para os últimos M meses (1 ponto por dia). */
export function stepsMonthSeries(steps: HealthMetric[], months = 2): StepsSeriesPoint[] {
  const perDay = dailyLastValues(steps)
  const out: StepsSeriesPoint[] = []
  const now = new Date()
  for (let i = 30 - 1; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    out.push({ date: key, label: labelOf(key), value: perDay.get(key) || 0 })
  }
  void months
  return out
}

export const fmtSteps = (n: number): string =>
  n.toLocaleString('pt-BR', { maximumFractionDigits: 0 })
