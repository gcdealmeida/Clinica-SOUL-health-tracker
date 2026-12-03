import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Pencil,
  Plus,
  Smartphone,
  Target,
  Watch,
  Activity as ActivityIcon,
  Footprints,
  CalendarDays,
} from 'lucide-react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as ReTooltip,
  ReferenceLine,
} from 'recharts'
import { useStepsData } from '@/hooks/useStepsData'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { GoalEditorDialog } from '@/components/home/StepsGoalEditor'
import {
  fmtSteps,
  stepsCurrentMonth,
  stepsMonthSeries,
  stepsSeries,
  stepsToday,
  stepsWeek,
  StepsSeriesPoint,
} from '@/lib/stepsAgg'
import { formatRecordWhen } from '@/lib/metricsCatalog'

/**
 * Painel de acompanhamento da Atividade/Passos (/metricas/passos):
 *  - gravações de exercícios e dados imputados de apps/relógios;
 *  - totais por dia, semana e mês;
 *  - gráficos de barras da SEMANA e do MÊS com a linha da meta diária.
 */

const STROKE = '#b07d3f'
const FILL = '#c99a5b'

function StepsChart({
  series,
  target,
  title,
  subtitle,
  gradientId,
}: {
  series: StepsSeriesPoint[]
  target: number
  title: string
  subtitle: string
  gradientId: string
}) {
  const maxVal = Math.max(target, ...series.map((p) => p.value), 1)

  return (
    <Card className="border-border/60 rounded-2xl">
      <CardHeader className="pb-1">
        <CardTitle className="text-sm font-semibold text-foreground">{title}</CardTitle>
        <p className="text-[11px] text-muted-foreground">{subtitle}</p>
      </CardHeader>
      <CardContent className="space-y-2">
        <div
          className="h-56 motion-reduce:hidden"
          role="img"
          aria-label={`${title}: passos por dia${target > 0 ? `, com linha da meta de ${fmtSteps(target)} passos` : ''}`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={series} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={FILL} stopOpacity={0.9} />
                  <stop offset="100%" stopColor={FILL} stopOpacity={0.35} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10 }}
                interval="preserveStartEnd"
                minTickGap={14}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tick={{ fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                width={44}
                tickFormatter={(v: number) => fmtSteps(v)}
              />
              <ReTooltip
                formatter={(v: any) => [`${fmtSteps(Number(v))} passos`, 'Total do dia']}
                labelFormatter={(l) => String(l)}
              />
              {target > 0 && (
                <ReferenceLine
                  y={target}
                  stroke={STROKE}
                  strokeDasharray="6 4"
                  label={{
                    value: `Meta: ${fmtSteps(target)}`,
                    position: 'insideTopRight',
                    fontSize: 10,
                    fill: STROKE,
                  }}
                />
              )}
              <Bar dataKey="value" fill={`url(#${gradientId})`} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {/* Fallback textual sem movimento (leitores de tela / motion-reduce) */}
        <div className="hidden motion-reduce:block text-xs text-muted-foreground space-y-1">
          {series
            .filter((p) => p.value > 0)
            .slice(-10)
            .reverse()
            .map((p) => (
              <p key={p.date}>
                {p.label}: {fmtSteps(p.value)} passos
              </p>
            ))}
          {series.every((p) => p.value === 0) && <p>Sem registros de passos no período.</p>}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Total do período:{' '}
          <b className="text-foreground">{fmtSteps(series.reduce((s, p) => s + p.value, 0))}</b>{' '}
          passos
        </p>
      </CardContent>
    </Card>
  )
}

function ExerciseList({
  items,
}: {
  items: { id: string; title: string; when: string; value: string }[]
}) {
  if (items.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nenhuma gravação de exercício ainda. Registre um treino no botão "Registrar atividade".
      </p>
    )
  }
  return (
    <ul className="divide-y divide-border/60">
      {items.map((rec) => (
        <li key={rec.id} className="flex items-center gap-2 py-2">
          <span className="flex-1 min-w-0 text-sm font-medium text-foreground truncate">
            {rec.title}
          </span>
          <span className="text-xs text-muted-foreground shrink-0">{rec.when}</span>
          {rec.value && (
            <span className="text-xs font-semibold text-orange-700 dark:text-orange-400 shrink-0">
              {rec.value}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

export default function StepsPanelPage() {
  const navigate = useNavigate()
  const { steps, activity, goal, loading, saveGoal } = useStepsData()
  const [goalOpen, setGoalOpen] = useState(false)
  const [maxDays, setMaxDays] = useState(30)

  const target = goal?.target || 0
  const today = stepsToday(steps)
  const week = stepsWeek(steps)
  const month = stepsCurrentMonth(steps)
  const todayPct = target > 0 ? Math.min(100, Math.round((today / target) * 100)) : 0
  const weekSeries = stepsSeries(steps, 7)
  const monthSeries = stepsMonthSeries(steps, maxDays)
  const lastSync = steps[0]?.date_time

  const exerciseItems = activity.slice(0, 12).map((m) => ({
    id: m.id,
    title: m.text_value || m.notes || 'Exercício',
    when: formatRecordWhen(m.date_time),
    value: m.numeric_value ? `${m.numeric_value} min` : '',
  }))

  const periodLabel =
    maxDays === 30
      ? 'último mês (30 dias)'
      : maxDays === 60
        ? 'últimos 2 meses (60 dias)'
        : 'últimos 3 meses (90 dias)'

  return (
    <div className="min-h-dvh bg-background pb-20">
      <header className="sticky top-0 z-20 bg-background/95 backdrop-blur border-b border-border/60">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            aria-label="Voltar para o painel"
            onClick={() => navigate(-1)}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <h1 className="font-display text-lg font-semibold text-foreground flex items-center gap-2">
            <Footprints className="h-5 w-5 text-orange-600" aria-hidden="true" />
            Atividade · Passos
          </h1>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-4 space-y-4">
        {/* Totais: dia / semana / mês */}
        <Card className="border-border/60 rounded-2xl">
          <CardHeader className="pb-1">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Smartphone className="h-4 w-4 text-orange-600" aria-hidden="true" />
              Quantidade de passos
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {loading ? (
              <Skeleton className="h-16 w-full rounded-xl" />
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'dia', label: 'Por dia', value: today },
                    { id: 'semana', label: 'Por semana', value: week },
                    { id: 'mes', label: 'Por mês', value: month },
                  ].map((c) => (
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
                        className="inline-flex items-center gap-1 text-orange-700 dark:text-orange-400 hover:underline"
                        onClick={() => setGoalOpen(true)}
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        Editar meta
                      </button>
                    </div>
                    <div
                      className="h-2 rounded-full bg-muted overflow-hidden"
                      role="progressbar"
                      aria-valuenow={todayPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Progresso de hoje: ${todayPct}% da meta de passos`}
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
                      onClick={() => setGoalOpen(true)}
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                      Definir meta
                    </Button>
                  </div>
                )}
                {lastSync && (
                  <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Watch className="h-3.5 w-3.5" aria-hidden="true" />
                    Último dado recebido de app/relógio: {formatRecordWhen(lastSync)}
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Gráficos: semana e mês */}
        {loading ? (
          <Skeleton className="h-56 w-full rounded-2xl" />
        ) : (
          <>
            <StepsChart
              series={weekSeries}
              target={target}
              title="Passos — semana"
              subtitle="Últimos 7 dias, por dia"
              gradientId="stepsWeekFill"
            />
            <StepsChart
              series={monthSeries}
              target={target}
              title="Passos — mês"
              subtitle={periodLabel}
              gradientId="stepsMonthFill"
            />
          </>
        )}

        {/* Gravações de exercícios e dados imputados */}
        <Card className="border-border/60 rounded-2xl">
          <CardHeader className="pb-1">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <ActivityIcon className="h-4 w-4 text-orange-600" aria-hidden="true" />
              Gravações de exercícios
              <CalendarDays
                className="h-3.5 w-3.5 ml-auto text-muted-foreground"
                aria-hidden="true"
              />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {loading ? (
              <Skeleton className="h-12 w-full rounded-xl" />
            ) : (
              <>
                <ExerciseList items={exerciseItems} />
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Watch className="h-3.5 w-3.5" aria-hidden="true" />
                  Dados imputados de outros aplicativos e relógios
                  {lastSync
                    ? ` — última sincronização ${formatRecordWhen(lastSync)}`
                    : ' — sem dados ainda'}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/registrar?category=atividade')}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                  Registrar atividade
                </Button>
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
      </main>
    </div>
  )
}
