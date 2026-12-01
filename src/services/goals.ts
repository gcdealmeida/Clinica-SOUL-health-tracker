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
  /** Recorrência do lembrete: "diario" (padrão) ou "semanal" (dias específicos). */
  reminder_recurrence: 'diario' | 'semanal'
  /** Dias da semana programados (["1","3","5"], domingo=0 até sábado=6) quando semanal. */
  reminder_days: string[]
  created: string
  updated: string
  expand?: { created_by?: Pick<User, 'id' | 'name'> }
}

/** Recorrência do lembrete — null/undefined legado = "diario" (todos os dias). */
export type GoalReminderRecurrence = 'diario' | 'semanal'

/** Rótulos abreviados por dia da semana (getDay(): domingo=0 até sábado=6). */
export const WEEKDAY_LABELS: readonly string[] = [
  'Dom',
  'Seg',
  'Ter',
  'Qua',
  'Qui',
  'Sex',
  'Sáb',
] as const

/** Converte o texto JSON do banco em lista de dias válidos (0–6, únicos, ordenados). */
export function parseReminderDays(raw: unknown): string[] {
  let arr: unknown = raw
  if (typeof raw === 'string') {
    const s = raw.trim()
    if (!s) return []
    try {
      arr = JSON.parse(s)
    } catch {
      return []
    }
  }
  if (!Array.isArray(arr)) return []
  const days = arr.map((d) => String(d).trim()).filter((d) => /^[0-6]$/.test(d))
  return Array.from(new Set(days)).sort()
}

/** Normaliza a recorrência vinda do banco (legado sem campo = "diario"). */
export function normalizeRecurrence(raw: unknown): GoalReminderRecurrence {
  return raw === 'semanal' ? 'semanal' : 'diario'
}

/** Rótulo amigável da recorrência do lembrete para exibir no painel. */
export function reminderRecurrenceLabel(goal: {
  reminder_recurrence?: GoalReminderRecurrence
  reminder_days?: string[] | string
}): string {
  if (normalizeRecurrence(goal.reminder_recurrence) === 'semanal') {
    const days = parseReminderDays(goal.reminder_days)
    if (days.length > 0) {
      return days.map((d) => WEEKDAY_LABELS[Number(d)]).join(', ')
    }
    // Semanal sem dias gravados: cai para "Todos os dias" (não some do painel).
  }
  return 'Todos os dias'
}

/** O lembrete da meta está programado para o dia da semana informado (hoje, por padrão)? */
export function reminderRunsOn(
  goal: {
    reminder_recurrence?: GoalReminderRecurrence
    reminder_days?: string[] | string
  },
  weekday = new Date().getDay(),
): boolean {
  if (normalizeRecurrence(goal.reminder_recurrence) !== 'semanal') return true
  const days = parseReminderDays(goal.reminder_days)
  // Semanal sem nenhum dia salvo (dado antigo/parcial): exibe todos os dias.
  if (days.length === 0) return true
  return days.includes(String(weekday))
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
    reminder_recurrence: normalizeRecurrence(rec.reminder_recurrence),
    reminder_days: parseReminderDays(rec.reminder_days),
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
  reminderRecurrence?: GoalReminderRecurrence
  reminderDays?: string[]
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
    reminder_recurrence: input.reminderRecurrence || 'diario',
    reminder_days: JSON.stringify(input.reminderDays ?? []),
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
      | 'reminder_recurrence'
    > & {
      /** Dias programados — JSON.stringify([...]) como no create (campo text). */
      reminder_days: string
    }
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
