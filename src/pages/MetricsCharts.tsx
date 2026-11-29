import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, LineChart, Plus, TrendingUp } from 'lucide-react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as ReTooltip,
} from 'recharts'
import { useAuth } from '@/context/AuthContext'
import { healthService } from '@/services/health'
import { HealthMetric } from '@/types'
import { Navbar } from '@/components/Navbar'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from 'sonner'
import { CATEGORY_DEFINITIONS } from '@/pages/RegisterMetric'
import { recordValues } from '@/lib/metricDetail'
import { formatMetricValue, formatRecordWhen } from '@/lib/metricsCatalog'

/** Página "Charts": gráfico de linha de uma métrica por período (7d/30d/3m/1a). */

// Cores da marca (dourado/cobre)
const STROKE = '#b07d3f'
const FILL = '#c99a5b'

interface ChartPeriod {
  id: '7d' | '30d' | '3m' | '1a'
  label: string
  days: number
  bucketDays: number
}

const PERIODS: ChartPeriod[] = [
  { id: '7d', label: '7 dias', days: 7, bucketDays: 1 },
  { id: '30d', label: '30 dias', days: 30, bucketDays: 1 },
  { id: '3m', label: '3 meses', days: 90, bucketDays: 7 },
  { id: '1a', label: '1 ano', days: 365, bucketDays: 30 },
]

const pad = (n: number) => String(n).padStart(2, '0')

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`)
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const dayOf = (m: HealthMetric) => (m.date_time || '').slice(0, 10)

function bucketLabel(start: string, periodId: ChartPeriod['id']): string {
  const d = new Date(`${start}T00:00:00`)
  if (isNaN(d.getTime())) return start
  if (periodId === '1a') return d.toLocaleDateString('pt-BR', { month: 'short' })
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}

interface SeriesPoint {
  label: string
  value: number | null
  day: string
}

/** Média (ou soma para métricas acumuladas) por bucket de dias. */
function buildChartSeries(
  items: HealthMetric[],
  period: ChartPeriod,
  cumulative: boolean,
): SeriesPoint[] {
  const today = new Date()
  const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
  const start = addDays(todayStr, -(period.days - 1))
  const out: SeriesPoint[] = []

  for (let b = start; b <= todayStr; b = addDays(b, period.bucketDays)) {
    const bEnd = addDays(b, period.bucketDays - 1)
    const inBucket = items.filter((m) => {
      const d = dayOf(m)
      return d >= b && d <= bEnd
    })
    const vals = inBucket.flatMap(recordValues)
    let value: number | null = null
    if (vals.length) {
      value = cumulative
        ? vals.reduce((s, v) => s + v, 0)
        : vals.reduce((s, v) => s + v, 0) / vals.length
      value = Math.round(value * 100) / 100
    }
    out.push({ label: bucketLabel(b, period.id), value, day: b })
  }
  return out
}

/** Métricas que somam o dia (passos, calorias, água...) — as demais usam média. */
const CUMULATIVE_IDS = new Set(['passos', 'calorias', 'agua', 'cafe', 'atividade', 'distancia'])

export default function MetricsChartsPage() {
  const navigate = useNavigate()
  const { user } = useAuth()

  const [available, setAvailable] = useState<string[]>([])
  const [loadingAvailable, setLoadingAvailable] = useState(true)
  const [selectedId, setSelectedId] = useState<string>('')
  const [periodId, setPeriodId] = useState<ChartPeriod['id']>('30d')
  const [records, setRecords] = useState<HealthMetric[]>([])
  const [loadingRecords, setLoadingRecords] = useState(false)

  // Quais métricas têm pelo menos um registro
  useEffect(() => {
    if (!user) return
    let cancelled = false
    setLoadingAvailable(true)
    Promise.all(
      CATEGORY_DEFINITIONS.map(async (def) => {
        const [last] = await healthService.listUserMetrics(undefined, 1, def.id)
        return last ? def.id : null
      }),
    )
      .then((ids) => {
        if (cancelled) return
        const withData = ids.filter((id): id is NonNullable<typeof id> => !!id)
        setAvailable(withData)
        setSelectedId((prev) => prev || withData[0] || '')
      })
      .catch(() => toast.error('Não foi possível carregar as métricas'))
      .finally(() => {
        if (!cancelled) setLoadingAvailable(false)
      })
    return () => {
      cancelled = true
    }
  }, [user])

  // Registros da métrica selecionada (1 ano cobre o maior período)
  useEffect(() => {
    if (!user || !selectedId) {
      setRecords([])
      return
    }
    let cancelled = false
    setLoadingRecords(true)
    healthService
      .listUserMetrics(undefined, 1000, selectedId as never)
      .then((list) => {
        if (!cancelled) setRecords(list)
      })
      .catch(() => {
        if (!cancelled) toast.error('Não foi possível carregar os registros')
      })
      .finally(() => {
        if (!cancelled) setLoadingRecords(false)
      })
    return () => {
      cancelled = true
    }
  }, [user, selectedId])

  const def = useMemo(() => CATEGORY_DEFINITIONS.find((c) => c.id === selectedId), [selectedId])
  const period = useMemo(() => PERIODS.find((p) => p.id === periodId)!, [periodId])

  const series = useMemo(
    () =>
      def
        ? buildChartSeries(records, period, CUMULATIVE_IDS.has(def.id) && period.bucketDays === 1)
        : [],
    [records, period, def],
  )

  const latest = records[0]
  const hasDataInPeriod = series.some((p) => p.value !== null)

  const availableDefs = useMemo(
    () => CATEGORY_DEFINITIONS.filter((c) => available.includes(c.id)),
    [available],
  )

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <Navbar />

      <main className="flex-1 container mx-auto px-4 py-6 max-w-3xl space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-foreground flex items-center gap-2">
              <LineChart className="h-6 w-6 text-primary" aria-hidden="true" />
              Charts
            </h1>
            <p className="text-xs text-muted-foreground">
              Evolução de cada métrica ao longo do tempo
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate('/metricas')}>
            <ArrowLeft className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
            Voltar
          </Button>
        </div>

        {/* Seletor de métrica (apenas as com registros) */}
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">
            Métrica
          </p>
          {loadingAvailable ? (
            <div className="flex gap-2 overflow-hidden">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-28 rounded-xl shrink-0" />
              ))}
            </div>
          ) : availableDefs.length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">
              Nenhuma métrica com registros ainda. Registre a primeira medição para ver o gráfico.
            </p>
          ) : (
            <div
              className="flex items-center gap-2 overflow-x-auto pb-2"
              role="tablist"
              aria-label="Selecionar métrica"
            >
              {availableDefs.map((c) => {
                const CatIcon = c.icon
                const isSelected = selectedId === c.id
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedId(c.id)}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all border shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      isSelected
                        ? 'bg-primary text-primary-foreground border-transparent'
                        : 'bg-card text-muted-foreground border-border/80 hover:bg-muted/50'
                    }`}
                  >
                    <CatIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{c.name}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Seletor de período */}
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Selecionar período">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={periodId === p.id}
              onClick={() => setPeriodId(p.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                periodId === p.id
                  ? 'bg-primary text-primary-foreground border-transparent'
                  : 'bg-card text-muted-foreground border-border/80 hover:bg-muted/50'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Gráfico */}
        <Card className="border-border/60 rounded-2xl">
          <CardContent className="p-4 sm:p-5">
            {def && (
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-semibold text-foreground truncate">
                    {def.name}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {latest
                      ? `Último registro: ${formatMetricValue(latest, def)} • ${formatRecordWhen(latest.date_time)}`
                      : 'Sem registros'}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground shrink-0">{period.label}</span>
              </div>
            )}

            {loadingRecords || loadingAvailable ? (
              <div className="h-64 flex items-center justify-center">
                <Skeleton className="h-full w-full rounded-xl" />
              </div>
            ) : !def || !hasDataInPeriod ? (
              <div className="h-64 flex flex-col items-center justify-center gap-3 text-center px-4">
                <TrendingUp className="h-8 w-8 text-muted-foreground/50" aria-hidden="true" />
                <p className="text-sm text-muted-foreground max-w-xs">
                  {def
                    ? `Sem registros de ${def.name.toLowerCase()} nos ${period.label.toLowerCase()}. Registre uma medição para acompanhar a evolução.`
                    : 'Escolha uma métrica com registros para ver o gráfico.'}
                </p>
                {def && (
                  <Button
                    size="sm"
                    onClick={() => navigate(`/registrar?category=${def.id}`)}
                    className="bg-primary text-primary-foreground"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                    Registrar {def.name}
                  </Button>
                )}
              </div>
            ) : (
              <div className="h-64 motion-reduce:hidden">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={series} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="chartsFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={FILL} stopOpacity={0.35} />
                        <stop offset="100%" stopColor={FILL} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10 }}
                      interval="preserveStartEnd"
                      minTickGap={18}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10 }}
                      tickLine={false}
                      axisLine={false}
                      width={46}
                      domain={['auto', 'auto']}
                    />
                    <ReTooltip
                      formatter={(v: any) => {
                        const num = Number(v)
                        const unit = def?.defaultUnit || ''
                        return [`${num.toLocaleString('pt-BR')}${unit ? ` ${unit}` : ''}`, 'Valor']
                      }}
                      labelFormatter={(l) => String(l)}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke={STROKE}
                      strokeWidth={2}
                      fill="url(#chartsFill)"
                      dot={series.length <= 30 ? { r: 2 } : false}
                      activeDot={{ r: 4 }}
                      connectNulls
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
            {!loadingRecords && !loadingAvailable && hasDataInPeriod && (
              <div className="h-64 hidden motion-reduce:block mt-2 text-xs text-muted-foreground space-y-1">
                {series
                  .filter((p) => p.value !== null)
                  .slice(-10)
                  .reverse()
                  .map((p) => (
                    <p key={p.day}>
                      {p.label}: {p.value?.toLocaleString('pt-BR')} {def?.defaultUnit || ''}
                    </p>
                  ))}
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
