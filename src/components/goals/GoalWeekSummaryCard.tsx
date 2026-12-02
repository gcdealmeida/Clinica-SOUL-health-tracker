import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { WEEKDAY_LABELS } from '@/services/goals'
import { OverallWeekStats } from '@/lib/goalWeekStats'
import { cn } from '@/lib/utils'
import { CalendarCheck, TrendingUp, TrendingDown } from 'lucide-react'

/** Card de resumo da semana: % de metas cumpridas + barra + melhor/pior dia. */
export function GoalWeekSummaryCard({ stats }: { stats: OverallWeekStats }) {
  return (
    <Card className="border-soul-gold/40 bg-gradient-to-r from-soul-gold/10 via-soul-cream/60 to-soul-copper/10 dark:from-soul-gold/10 dark:via-transparent dark:to-soul-copper/10">
      <CardContent className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-foreground flex items-center gap-2">
            <CalendarCheck className="h-5 w-5 text-soul-gold-deep" aria-hidden="true" />
            Resumo da semana
          </h2>
          <span className="text-sm font-semibold text-soul-gold-deep dark:text-soul-gold-light">
            {stats.percent}% das metas cumpridas
          </span>
        </div>

        <div>
          <Progress
            value={stats.percent}
            aria-label={`Percentual de metas cumpridas na semana: ${stats.percent}%`}
            className="h-2.5 bg-soul-gold/20"
          />
          <div className="flex items-center justify-between mt-1 text-[11px] text-muted-foreground">
            <span>
              Média dos dias com registro
              {stats.goalsLogged > 0 &&
                ` · ${stats.goalsLogged} ${stats.goalsLogged === 1 ? 'meta registrada' : 'metas registradas'}`}
            </span>
            <span>seg → dom</span>
          </div>
        </div>

        {/* Tira de dias da semana com % de cumprimento */}
        <div
          className="flex items-end justify-between gap-1"
          role="list"
          aria-label="Cumprimento por dia da semana"
        >
          {stats.days.map((day) => (
            <div key={day.date} className="flex flex-col items-center gap-1 flex-1 min-w-0">
              <div
                className={cn(
                  'w-full max-w-10 rounded-t-sm transition-all',
                  day.isFuture
                    ? 'bg-muted'
                    : day.percent >= 100
                      ? 'bg-emerald-500'
                      : day.logged > 0
                        ? 'bg-gradient-to-t from-soul-copper to-soul-gold'
                        : 'bg-border',
                )}
                style={{
                  height: `${day.isFuture ? 4 : Math.max(day.percent * 0.4, day.logged > 0 ? 4 : 2)}px`,
                }}
                role="img"
                aria-label={
                  day.isFuture
                    ? `${WEEKDAY_LABELS[day.weekday]}: dia futuro`
                    : day.logged > 0
                      ? `${WEEKDAY_LABELS[day.weekday]}: ${day.percent}% cumprido`
                      : `${WEEKDAY_LABELS[day.weekday]}: sem registro`
                }
              />
              <span
                className={cn(
                  'text-[10px] leading-none',
                  day.isToday ? 'font-bold text-soul-copper' : 'text-muted-foreground',
                )}
              >
                {WEEKDAY_LABELS[day.weekday].slice(0, 3)}
              </span>
            </div>
          ))}
        </div>

        {/* Melhor e pior dia */}
        {(stats.bestDay || stats.worstDay) && (
          <div className="flex flex-wrap gap-2 pt-1 border-t border-soul-gold/20">
            {stats.bestDay && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900">
                <TrendingUp className="h-3 w-3" aria-hidden="true" />
                Melhor dia: {WEEKDAY_LABELS[stats.bestDay.weekday]} ({stats.bestDay.percent}%)
              </span>
            )}
            {stats.worstDay && stats.worstDay.percent < 100 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-soul-cream border border-soul-copper/40 px-2.5 py-0.5 text-[11px] font-medium text-soul-brown dark:bg-soul-brown/40 dark:text-soul-gold-light dark:border-soul-copper/40">
                <TrendingDown className="h-3 w-3" aria-hidden="true" />
                Pior dia: {WEEKDAY_LABELS[stats.worstDay.weekday]} ({stats.worstDay.percent}%)
              </span>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
