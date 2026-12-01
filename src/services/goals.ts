import pb from '@/lib/pocketbase/client'
import { HealthMetric, HealthCategory, User } from '@/types'
import { todayStr, daysAgoStr } from '@/lib/localDate'

export interface GoalOption {
  category: HealthCategory
  label: string
  unit: string
  suggested: number
}

export interface GoalGroup {
  id: string
  label: string
  options: GoalOption[]
}

/** Categoria de meta → grupo didático exibido no formulário e nos cards. */
export const GOAL_GROUPS: readonly GoalGroup[] = [
  {
    id: 'bebidas',
    label: 'Bebidas',
    options: [
      { category: 'agua' as HealthCategory, label: 'Água', unit: 'ml', suggested: 2000 },
      { category: 'cafe' as HealthCategory, label: 'Café', unit: 'xíc', suggested: 2 },
      { category: 'alcool' as HealthCategory, label: 'Álcool', unit: 'doses', suggested: 0 },
    ],
  },
  {
    id: 'atividades',
    label: 'Atividades',
    options: [
      {
        category: 'atividade' as HealthCategory,
        label: 'Atividade Física',
        unit: 'min',
        suggested: 30,
      },
      { category: 'meditacao' as HealthCategory, label: 'Meditação', unit: 'min', suggested: 10 },
      { category: 'passos' as HealthCategory, label: 'Passos', unit: 'passos', suggested: 8000 },
    ],
  },
  {
    id: 'sono',
    label: 'Rotina de Sono',
    options: [
      { category: 'sono' as HealthCategory, label: 'Horas de Sono', unit: 'h', suggested: 8 },
      { category: 'sauna' as HealthCategory, label: 'Sauna', unit: 'min', suggested: 15 },
    ],
  },
] as const

export interface HealthGoal {
  id: string
  user: string
  created_by: string
  category: HealthCategory
  title: string
  target_value: number
  unit: string
  period: string
  active: boolean
  /** Lembrete no Painel Hoje do cliente (horário + o que fazer). */
  reminder_enabled: boolean
  reminder_time: string
  created: string
  updated: string
  expand?: { created_by?: Pick<User, 'id' | 'name'> }
}

/** Compara dois horários "HH:mm" (mantém os sem horário por último). */
export function compareReminderTime(a: string, b: string): number {
  if (!a) return 1
  if (!b) return -1
  return a.localeCompare(b)
}

export interface GoalProgress {
  goal: HealthGoal
  current: number
  target: number
  percent: number
  achieved: boolean
}

export interface GoalSeriesPoint {
  date: string
  current: number
}

const goalsCollection = () => pb.collection('health_goals')

function fromRecord(rec: any): HealthGoal {
  return {
    id: rec.id,
    user: rec.user,
    created_by: rec.created_by || '',
    category: rec.category,
    title: rec.title || '',
    target_value: Number(rec.target_value ?? 0),
    unit: rec.unit || '',
    period: rec.period || 'daily',
    active: rec.active !== false,
    reminder_enabled: rec.reminder_enabled === true,
    reminder_time: (rec.reminder_time || '').slice(0, 5),
    created: rec.created || '',
    updated: rec.updated || '',
    expand: rec.expand,
  }
}

/** Lista metas de um usuário (ativas por padrão). */
export async function listGoals(userId: string, onlyActive = true): Promise<HealthGoal[]> {
  const filter = [`user = "${userId}"`]
  if (onlyActive) filter.push('active = true')
  const recs = await goalsCollection().getFullList({
    filter: filter.join(' && '),
    sort: 'created',
    expand: 'created_by',
  })
  return recs.map(fromRecord)
}

export interface GoalInput {
  userId: string
  category: HealthCategory
  title: string
  targetValue: number
  unit: string
  period?: string
  active?: boolean
  reminderEnabled?: boolean
  reminderTime?: string
}

export async function createGoal(input: GoalInput): Promise<HealthGoal> {
  const rec = await goalsCollection().create({
    user: input.userId,
    created_by: pb.authStore.record?.id || input.userId,
    category: input.category,
    title: input.title,
    target_value: input.targetValue,
    unit: input.unit,
    period: input.period || 'daily',
    active: input.active ?? true,
    reminder_enabled: input.reminderEnabled ?? false,
    reminder_time: input.reminderTime || '',
  })
  return fromRecord(rec)
}

export async function updateGoal(
  goalId: string,
  data: Partial<
    Pick<
      HealthGoal,
      | 'category'
      | 'title'
      | 'target_value'
      | 'unit'
      | 'active'
      | 'reminder_enabled'
      | 'reminder_time'
    >
  >,
): Promise<HealthGoal> {
  const rec = await goalsCollection().update(goalId, data)
  return fromRecord(rec)
}

export async function deleteGoal(goalId: string): Promise<void> {
  await goalsCollection().delete(goalId)
}

/** Metas que a clínica criou (created_by ≠ dono) — usado para o selo na página do cliente. */
export function isClinicGoal(goal: HealthGoal): boolean {
  return Boolean(goal.created_by) && goal.created_by !== goal.user
}

/* ============================== AGREGAÇÃO ============================== */

/**
 * Soma "realizada" dos registros de UMA categoria em um dia local.
 *  - sono: usa o ÚLTIMO registro do dia (horas dormidas da noite);
 *  - demais: soma dos lançamentos do dia (ml de água, min de atividade...).
 */
export function dayValueForCategory(metrics: HealthMetric[], category: string, date: string) {
  const ofDay = metrics.filter((m) => (m.date_time || '').slice(0, 10) === date)
  const rel = ofDay.filter((m) => (m.category || '') === category)
  if (category === 'sono') {
    const last = rel[rel.length - 1]
    return last ? Number(last.numeric_value || 0) : 0
  }
  return rel.reduce((s, m) => s + Number(m.numeric_value || 0), 0)
}

/** Progresso de hoje (ou do dia informado) para cada meta ativa. */
export function buildGoalProgress(
  goals: HealthGoal[],
  metrics: HealthMetric[],
  date = todayStr(),
): GoalProgress[] {
  return goals.map((goal) => {
    const current = dayValueForCategory(metrics, goal.category, date)
    const target = Number(goal.target_value || 0)
    const percent = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0
    return { goal, current, target, percent, achieved: current >= target }
  })
}

/** Série dos últimos N dias (incluindo hoje) por meta — para o gráfico de barras. */
export function buildGoalSeries(
  goal: HealthGoal,
  metrics: HealthMetric[],
  days = 7,
): GoalSeriesPoint[] {
  const out: GoalSeriesPoint[] = []
  for (let i = days - 1; i >= 0; i--) {
    const date = daysAgoStr(i)
    out.push({ date, current: dayValueForCategory(metrics, goal.category, date) })
  }
  return out
}

/** Busca todos os registros de um usuário num intervalo [from..hoje] (paginação). */
export async function listMetricsSince(userId: string, from: string): Promise<HealthMetric[]> {
  const out: HealthMetric[] = []
  let page = 1
  for (;;) {
    const res = await pb.collection('health_metrics').getList(page, 200, {
      filter: `user = "${userId}" && date_time >= "${from}"`,
      sort: 'date_time',
    })
    out.push(...(res.items as unknown as HealthMetric[]))
    if (page >= res.totalPages) break
    page++
  }
  return out
}

/** Formata o valor com a unidade da meta (ex.: 2000 ml, 30 min, 8 h). */
export function formatGoalValue(value: number, unit: string): string {
  const rounded = Number.isInteger(value) ? String(value) : value.toFixed(1).replace('.', ',')
  return unit ? `${rounded} ${unit}` : rounded
}
