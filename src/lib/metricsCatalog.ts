import { HealthMetric } from '@/types'
import { MetricVisualConfig } from '@/pages/RegisterMetric'

/**
 * Helpers da navegação de métricas (lista "Todas" e página por métrica):
 * formatação de valor e de data relativa, no mesmo padrão do painel Hoje.
 */

const pad = (n: number) => String(n).padStart(2, '0')

/** Data local no formato AAAA-MM-DD para um Date qualquer. */
export const localDayOf = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

const fmtNum = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 1 : 0 })

/**
 * Data relativa do registro: "hoje 08:30", "ontem 21:10" ou "12/05 08:30".
 * date_time vem como "AAAA-MM-DD HH:MM" (horário local do dispositivo).
 */
export function formatRecordWhen(dateTime?: string): string {
  if (!dateTime) return ''
  const normalized = dateTime.replace('T', ' ')
  const day = normalized.slice(0, 10)
  const time = normalized.slice(11, 16)

  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)

  if (day === localDayOf(today)) return `hoje ${time}`
  if (day === localDayOf(yesterday)) return `ontem ${time}`
  const [, month, dd] = day.split('-')
  return dd && month ? `${dd}/${month} ${time}`.trim() : normalized
}

/** Valor numérico do registro (número único); null para pressão/texto/sem valor. */
export function numericValueOf(m: HealthMetric | undefined): number | null {
  if (!m) return null
  if (m.text_value) return null
  return m.numeric_value ?? null
}

/** Unidade efetiva do registro (o que foi salvo, ou o padrão da métrica). */
export function metricUnitOf(m: HealthMetric | undefined, def: MetricVisualConfig): string {
  return m?.unit || def.defaultUnit
}

/** Valor do registro com unidade; "—" quando a métrica não tem registro. */
export function formatMetricValue(m: HealthMetric | undefined, def: MetricVisualConfig): string {
  if (!m) return '—'
  if (m.text_value) return m.text_value
  if (m.numeric_value !== undefined && m.numeric_value !== null) {
    const unit = m.unit || def.defaultUnit
    return `${fmtNum(m.numeric_value)}${unit ? ` ${unit}` : ''}`
  }
  return '—'
}
