import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  ChevronRight,
  Footprints,
  Pencil,
  Plus,
  Smartphone,
  Target,
  Watch,
} from 'lucide-react'
import { useStepsData } from '@/hooks/useStepsData'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { GoalEditorDialog } from '@/components/home/StepsGoalEditor'
import { fmtSteps, stepsCurrentMonth, stepsToday, stepsWeek } from '@/lib/stepsAgg'
import { formatRecordWhen } from '@/lib/metricsCatalog'

/**
 * Área de Atividade do painel Hoje, em DUAS seções:
 *  (a) gravações de exercícios e dados imputados de outros aplicativos/relógios;
 *  (b) painel de passos com totais por dia, semana e mês + meta diária.
 */

const fmtDate = (dateKey: string): string => {
  const d = new Date(`${dateKey}T12:00:00`)
  if (isNaN(d.getTime())) return dateKey
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}

export function ActivitySection() {
  const navigate = useNavigate()
  const { steps, activity, goal, loading, saveGoal } = useStepsData()
  const [goalOpen, setGoalOpen] = useState(false)

  const today = stepsToday(steps)
  const week = stepsWeek(steps)
  const month = stepsCurrentMonth(steps)
  const target = goal?.target || 0
  const todayPct = target > 0 ? Math.min(100, Math.round((today / target) * 100)) : 0
  const lastSync = steps[0]?.date_time

  const exerciseRecords = useMemo(
    () =>
      activity.slice(0, 6).map((m) => ({
        id: m.id,
        title: m.text_value || m.notes || 'Exercício',
        when: formatRecordWhen(m.date_time),
        value: `${m.numeric_value ? `${m.numeric_value} min` : ''}`,
      })),
    [activity],
  )

  const cards = [
    { id: 'dia', label: 'Hoje', value: today },
    { id: 'semana', label: 'Últimos 7 dias', value: week },
    { id: 'mes', label: 'Mês corrente', value: month },
  ]

  return (
    <section aria-labelledby="atividade-title" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="atividade-title" className="font-display text-lg font-semibold text-foreground">
          Atividade
        </h2>
        <Button variant="outline" size="sm" onClick={() => navigate('/metricas/atividade')}>
          Ver tudo
          <ChevronRight className="h-3.5 w-3.5 ml-0.5" aria-hidden="true" />
        </Button>
      </div>

      {/* (a) Gravações de exercícios e dados imputados de apps/relógios */}
      <Card
        className="border-border/60 rounded-2xl overflow-hidden cursor-pointer hover:bg-muted/30 transition-colors motion-safe:transition-transform motion-safe:hover:scale-[1.005]"
        role="button"
        tabIndex={0}
        aria-label="Abrir painel de acompanhamento da atividade física"
        onClick={() => navigate('/metricas/atividade')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            navigate('/metricas/atividade')
          }
        }}
      >
        <CardHeader className="pb-1">
          <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Activity className="h-4 w-4 text-orange-600" aria-hidden="true" />
            Gravações de exercícios
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0 space-y-2">
          {loading ? (
            <Skeleton className="h-12 w-full rounded-xl" />
          ) : exerciseRecords.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum exercício gravado ainda. Registre um treino em{' '}
              <button
                type="button"
                className="underline underline-offset-2 hover:text-foreground"
                onClick={(e) => {
                  e.stopPropagation()
                  navigate('/registrar?category=atividade')
                }}
              >
                Registrar métrica
              </button>
              .
            </p>
          ) : (
            <ul className="divide-y divide-border/60">
              {exerciseRecords.map((rec) => (
                <li key={rec.id} className="flex items-center gap-2 py-1.5">
                  <span className="flex-1 min-w-0 text-sm font-medium text-foreground truncate">
                    {rec.title}
                  </span>
                  <span className="text-xs text-muted-foreground shrink-0">{rec.when}</span>
                  {rec.value && (
                    <span className="text-xs font-semibold text-orange-700 shrink-0">
                      {rec.value}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Watch className="h-3.5 w-3.5" aria-hidden="true" />
            Dados imputados de outros aplicativos e relógios
            {lastSync
              ? ` — última sincronização ${formatRecordWhen(lastSync)}`
              : ' — sem dados ainda'}
          </p>
        </CardContent>
      </Card>

      {/* (b) Painel de passos: dia / semana / mês */}
      <Card
        className="border-border/60 rounded-2xl overflow-hidden cursor-pointer hover:bg-muted/30 transition-colors motion-safe:transition-transform motion-safe:hover:scale-[1.005]"
        role="button"
        tabIndex={0}
        aria-label="Abrir painel de acompanhamento de passos com gráficos da semana e do mês"
        onClick={() => navigate('/metricas/passos')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            navigate('/metricas/passos')
          }
        }}
      >
        <CardHeader className="pb-1">
          <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Footprints className="h-4 w-4 text-orange-600" aria-hidden="true" />
            Passos
            <span className="ml-auto flex items-center gap-1 text-xs font-normal text-muted-foreground">
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              do relógio e do celular
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0 space-y-3">
          {loading ? (
            <Skeleton className="h-20 w-full rounded-xl" />
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2">
                {cards.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl bg-orange-50/60 dark:bg-orange-950/20 px-2 py-2.5 text-center"
                  >
                    <p className="text-[11px] text-muted-foreground">{c.label}</p>
                    <p className="font-display text-base sm:text-lg font-semibold text-foreground">
                      {fmtSteps(c.value)}
                    </p>
                    <p className="text-[10px] text-muted-foreground">passos</p>
                  </div>
                ))}
              </div>

              {target > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Target className="h-3.5 w-3.5" aria-hidden="true" />
                      Meta: {fmtSteps(target)} passos/dia
                    </span>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-orange-700 hover:underline"
                      onClick={(e) => {
                        e.stopPropagation()
                        setGoalOpen(true)
                      }}
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                      Editar
                    </button>
                  </div>
                  <div
                    className="h-2 rounded-full bg-muted overflow-hidden"
                    role="progressbar"
                    aria-valuenow={todayPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Progresso de passos de hoje: ${todayPct}% da meta`}
                  >
                    <div
                      className="h-full rounded-full bg-orange-500 transition-[width] duration-500"
                      style={{ width: `${todayPct}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {fmtSteps(today)} de {fmtSteps(target)} passos hoje ({todayPct}%)
                    {todayPct >= 100 ? ' — meta batida! 🎉' : ''}
                  </p>
                </div>
              )}
              {target === 0 && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-orange-300 dark:border-orange-800 px-3 py-2">
                  <p className="text-xs text-muted-foreground">
                    Defina uma meta de passos ao dia para acompanhar seu progresso.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0"
                    onClick={(e) => {
                      e.stopPropagation()
                      setGoalOpen(true)
                    }}
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                    Definir
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <GoalEditorDialog
        open={goalOpen}
        onOpenChange={setGoalOpen}
        current={target}
        onSave={saveGoal}
      />
    </section>
  )
}
