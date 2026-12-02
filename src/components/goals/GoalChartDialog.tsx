import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { HealthGoal, buildGoalSeries, formatGoalValue } from '@/services/goals'
import { HealthMetric } from '@/types'
import { categoryMetaOf } from '@/components/goals/categoryMeta'
import { WEEKDAY_LABELS } from '@/services/goals'
import { cn } from '@/lib/utils'
import { Check } from 'lucide-react'

const BAR_STATUS = {
  hit: { label: 'Meta batida', color: 'text-emerald-600' },
  partial: { label: 'Parcial', color: 'text-soul-copper' },
  empty: { label: 'Sem registro', color: 'text-muted-foreground' },
}

/**
 * Gráfico didático dos últimos 7 dias: barras com gradiente da marca,
 * linha da meta rotulada ("Meta: 2L") e valor de cada dia ao tocar/hover.
 */
export function GoalChartDialog({
  goal,
  metrics,
  onClose,
}: {
  goal: HealthGoal | null
  metrics: HealthMetric[]
  onClose: () => void
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null)

  // Reinicia o dia destacado ao abrir para outra meta
  useEffect(() => {
    setActiveIdx(null)
  }, [goal?.id])

  if (!goal) return null
  const series = buildGoalSeries(goal, metrics, 7)
  const target = Number(goal.target_value || 0)
  const maxVal = Math.max(target, ...series.map((p) => p.current), 1)
  const meta = categoryMetaOf(goal.category)
  const active = activeIdx !== null ? series[activeIdx] : null

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-lg">
            {meta.emoji} {meta.label} · últimos 7 dias
          </DialogTitle>
          <DialogDescription>
            Barras = realizado no dia · linha tracejada = meta ({formatGoalValue(target, goal.unit)}
            )
          </DialogDescription>
        </DialogHeader>
        <div className="pt-2">
          {/* Resumo textual (também para leitores de tela) */}
          <p className="text-xs text-muted-foreground mb-2">
            {series.filter((p) => target > 0 && p.current >= target).length} de 7 dias dentro da
            meta.
            {active
              ? ` Dia selecionado: ${formatGoalValue(active.current, goal.unit)} (${BAR_STATUS[
                  active.current >= target && target > 0
                    ? 'hit'
                    : active.current > 0
                      ? 'partial'
                      : 'empty'
                ].label.toLowerCase()}).`
              : ' Toque numa barra para ver o valor.'}
          </p>
          <div
            className="relative h-44"
            role="img"
            aria-label={`Gráfico de barras dos últimos 7 dias da meta ${meta.label}`}
          >
            {/* Linha da meta */}
            <div
              className="absolute left-0 right-0 border-t-2 border-dashed border-soul-gold-deep/70 z-10"
              style={{ bottom: `${(target / maxVal) * 100}%` }}
            >
              <span className="absolute -top-4 right-0 text-[10px] font-semibold text-soul-gold-deep dark:text-soul-gold-light whitespace-nowrap">
                Meta: {formatGoalValue(target, goal.unit)}
              </span>
            </div>
            {/* Barras */}
            <div className="absolute inset-0 flex items-end justify-between gap-1.5 sm:gap-2">
              {series.map((p, i) => {
                const reached = target > 0 && p.current >= target
                const isActive = activeIdx === i
                const isPast = p.current > 0
                return (
                  <button
                    key={p.date}
                    type="button"
                    onClick={() => setActiveIdx(isActive ? null : i)}
                    onMouseEnter={() => setActiveIdx(i)}
                    onMouseLeave={() => setActiveIdx(null)}
                    aria-label={`${WEEKDAY_LABELS[new Date(`${p.date}T12:00:00`).getDay()]}: ${formatGoalValue(p.current, goal.unit)}${reached ? ', meta batida' : ''}`}
                    aria-pressed={isActive}
                    className="flex-1 h-full flex flex-col justify-end min-w-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="w-full flex justify-center items-end h-full">
                      <div
                        className={cn(
                          'w-full max-w-[36px] rounded-t-md transition-all relative',
                          reached
                            ? 'bg-gradient-to-t from-emerald-500 to-emerald-400'
                            : isPast
                              ? 'bg-gradient-to-t from-soul-copper to-soul-gold'
                              : 'bg-muted',
                          isActive && 'ring-2 ring-soul-gold-deep dark:ring-soul-gold-light',
                        )}
                        style={{
                          height: `${Math.max((p.current / maxVal) * 100, p.current > 0 ? 3 : 1)}%`,
                        }}
                      />
                    </div>
                  </button>
                )
              })}
            </div>
            {/* Balão do valor do dia ativo */}
            {active && (
              <div className="absolute top-0 left-1/2 -translate-x-1/2 bg-soul-brown text-soul-gold-light text-xs font-semibold px-2 py-1 rounded-md shadow pointer-events-none">
                {formatGoalValue(active.current, goal.unit)}
              </div>
            )}
          </div>
          {/* Eixo dos dias */}
          <div className="flex justify-between gap-1.5 sm:gap-2 mt-1">
            {series.map((p) => {
              const d = new Date(`${p.date}T12:00:00`)
              const reached = target > 0 && p.current >= target
              return (
                <span
                  key={p.date}
                  className="flex-1 text-center text-[10px] text-muted-foreground min-w-0"
                >
                  {WEEKDAY_SHORT_LABELS[d.getDay()]}
                  <br />
                  <span
                    className={cn(
                      'font-medium inline-flex items-center gap-0.5',
                      reached && 'text-emerald-600',
                    )}
                  >
                    {p.current > 0
                      ? Number.isInteger(p.current)
                        ? p.current
                        : p.current.toFixed(1).replace('.', ',')
                      : '—'}
                    {reached && <Check className="h-2.5 w-2.5 inline" aria-hidden="true" />}
                  </span>
                </span>
              )
            })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

const WEEKDAY_SHORT_LABELS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
