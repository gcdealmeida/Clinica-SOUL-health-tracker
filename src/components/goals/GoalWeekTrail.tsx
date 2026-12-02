import { WEEKDAY_LABELS, formatGoalValue } from '@/services/goals'
import { GoalDayPoint, GoalWeekStats } from '@/lib/goalWeekStats'
import { cn } from '@/lib/utils'
import { Check, Minus } from 'lucide-react'

const statusLabel: Record<GoalDayPoint['status'], string> = {
  hit: 'Meta batida',
  partial: 'Parcial',
  empty: 'Sem registro',
}

/**
 * Trilha dos 7 dias (seg→dom) de uma meta: círculo ✓ verde quando bateu,
 * cobre com % quando parcial, vazio/cinza quando sem registro. Hoje marcado.
 */
export function GoalWeekTrail({ stats, unit }: { stats: GoalWeekStats; unit: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">Esta semana</span>
        <span className="font-semibold text-soul-gold-deep dark:text-soul-gold-light">
          {stats.hitDays}/{stats.elapsedDays} dias
        </span>
      </div>
      <div
        className="flex items-start justify-between gap-0.5 pt-1"
        role="list"
        aria-label="Trilha semanal da meta"
      >
        {stats.days.map((day) => (
          <div key={day.date} className="relative flex min-w-0 flex-1 flex-col items-center gap-1">
            {day.weekday !== 1 && <TrailConnector status={day.status} />}
            <div className="relative">
              <DayDot day={day} unit={unit} />
              {day.isToday && (
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-soul-copper ring-2 ring-background"
                />
              )}
            </div>
            <span
              className={cn(
                'text-[10px] leading-none',
                day.isToday
                  ? 'font-bold text-soul-copper'
                  : day.isFuture
                    ? 'text-muted-foreground/50'
                    : 'text-muted-foreground',
              )}
            >
              {WEEKDAY_LABELS[day.weekday]}
            </span>
          </div>
        ))}
      </div>
      <p className="sr-only">
        Semana: {stats.hitDays} de {stats.elapsedDays} dias dentro da meta.
        {stats.days
          .filter((d) => !d.isFuture)
          .map(
            (d) =>
              `, ${WEEKDAY_LABELS[d.weekday]}: ${
                d.status === 'hit'
                  ? 'meta batida'
                  : d.status === 'partial'
                    ? `parcial, ${d.percent}%`
                    : 'sem registro'
              }`,
          )
          .join('')}
      </p>
    </div>
  )
}

/** Linha conectora entre o dia anterior e este: verde quando este dia bateu a meta. */
function TrailConnector({ status }: { status: GoalDayPoint['status'] }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'absolute right-1/2 top-[15px] h-0.5 w-full',
        status === 'hit' ? 'bg-emerald-400' : 'bg-border',
      )}
    />
  )
}

function DayDot({ day, unit }: { day: GoalDayPoint; unit: string }) {
  const value = formatGoalValue(day.current, unit)
  const target = formatGoalValue(day.target, unit)
  const when = day.isToday ? 'hoje' : day.date
  if (day.status === 'hit') {
    return (
      <span
        role="img"
        aria-label={`${statusLabel.hit} (${when})`}
        title={`${statusLabel.hit} — ${value}`}
        className="relative z-10 flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm"
      >
        <Check className="h-4 w-4" aria-hidden="true" />
      </span>
    )
  }
  if (day.status === 'partial') {
    return (
      <span
        role="img"
        aria-label={`Parcial: ${value} de ${target} (${when})`}
        title={`Parcial — ${value} de ${target}`}
        className="relative z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 border-soul-copper bg-soul-cream text-[8px] font-bold text-soul-brown dark:bg-soul-brown dark:text-soul-gold-light"
      >
        {day.percent}%
      </span>
    )
  }
  return (
    <span
      role="img"
      aria-label={`${statusLabel.empty} (${when})`}
      title={statusLabel.empty}
      className="relative z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 border-dashed border-muted-foreground/30 text-muted-foreground/40"
    >
      <Minus className="h-3 w-3" aria-hidden="true" />
    </span>
  )
}
