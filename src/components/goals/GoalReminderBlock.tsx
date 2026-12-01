import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { Bell } from 'lucide-react'
import { WEEKDAY_LABELS, GoalReminderRecurrence } from '@/services/goals'

export interface ReminderRecurrenceValue {
  reminderEnabled: boolean
  reminderTime: string
  reminderRecurrence: GoalReminderRecurrence
  reminderDays: string[]
}

interface GoalReminderBlockProps {
  idPrefix: string
  value: ReminderRecurrenceValue
  onChange: (value: ReminderRecurrenceValue) => void
  /** Texto de apoio do interruptor (diferente no painel do profissional). */
  helpText?: string
  /** Erro de validação dos dias (nenhum dia selecionado ao salvar). */
  daysError?: string
}

const RECURRENCE_OPTIONS: { value: GoalReminderRecurrence; label: string }[] = [
  { value: 'diario', label: 'Todos os dias' },
  { value: 'semanal', label: 'Dias específicos' },
]

/** Toggle de dias da semana (Dom–Sáb), múltiplo, ao menos um ao salvar. */
export function WeekdayPicker({
  idPrefix,
  selected,
  onToggle,
}: {
  idPrefix: string
  selected: string[]
  onToggle: (day: string) => void
}) {
  return (
    <div role="group" aria-label="Dias da semana do lembrete" className="flex flex-wrap gap-1.5">
      {WEEKDAY_LABELS.map((label, day) => {
        const value = String(day)
        const active = selected.includes(value)
        return (
          <button
            key={value}
            type="button"
            id={`${idPrefix}-day-${value}`}
            aria-pressed={active}
            onClick={() => onToggle(value)}
            className={cn(
              'h-8 min-w-[2.6rem] rounded-full border text-xs font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? 'bg-soul-gold-deep border-soul-gold-deep text-white hover:bg-soul-gold-deep/90'
                : 'bg-background border-border text-muted-foreground hover:border-soul-gold/60 hover:text-foreground',
            )}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Bloco "Lembrete no Painel" dos formulários de meta (cliente /metas e aba
 * profissional): interruptor, horário e recorrência (todos os dias x dias
 * específicos da semana, com chips de seleção múltipla).
 */
export function GoalReminderBlock({
  idPrefix,
  value,
  onChange,
  helpText = 'Mostra um aviso no seu Painel Hoje com o horário e o que é para ser feito.',
  daysError,
}: GoalReminderBlockProps) {
  const toggleDay = (day: string) => {
    const next = value.reminderDays.includes(day)
      ? value.reminderDays.filter((d) => d !== day)
      : [...value.reminderDays, day]
    onChange({ ...value, reminderDays: next })
  }

  return (
    <div className="rounded-lg border border-soul-gold/30 bg-soul-gold/5 p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <Label
          htmlFor={`${idPrefix}-reminder`}
          className="text-sm font-medium flex items-center gap-1.5"
        >
          <Bell className="h-4 w-4 text-soul-gold-deep" />
          Lembrete no Painel
        </Label>
        <Switch
          id={`${idPrefix}-reminder`}
          checked={value.reminderEnabled}
          onCheckedChange={(v) => onChange({ ...value, reminderEnabled: v })}
        />
      </div>
      <p className="text-[11px] text-muted-foreground">{helpText}</p>

      {value.reminderEnabled && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-reminder-time`}>Horário do lembrete</Label>
            <input
              id={`${idPrefix}-reminder-time`}
              type="time"
              value={value.reminderTime}
              onChange={(e) => onChange({ ...value, reminderTime: e.target.value })}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label>Repetir</Label>
            <div
              role="radiogroup"
              aria-label="Repetição do lembrete"
              className="flex gap-1.5 flex-wrap"
            >
              {RECURRENCE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={value.reminderRecurrence === opt.value}
                  onClick={() => onChange({ ...value, reminderRecurrence: opt.value })}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    value.reminderRecurrence === opt.value
                      ? 'bg-soul-gold-deep border-soul-gold-deep text-white hover:bg-soul-gold-deep/90'
                      : 'bg-background border-border text-muted-foreground hover:border-soul-gold/60 hover:text-foreground',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {value.reminderRecurrence === 'semanal' && (
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-day-0`}>Dias da semana</Label>
              <WeekdayPicker
                idPrefix={idPrefix}
                selected={value.reminderDays}
                onToggle={toggleDay}
              />
              {daysError && <p className="text-[11px] text-destructive">{daysError}</p>}
            </div>
          )}
        </>
      )}
    </div>
  )
}
