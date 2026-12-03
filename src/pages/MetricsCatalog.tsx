import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ChevronRight, LineChart, Settings2 } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { healthService } from '@/services/health'
import { HealthMetric } from '@/types'
import { Navbar } from '@/components/Navbar'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from 'sonner'
import { CATEGORY_DEFINITIONS } from '@/pages/RegisterMetric'
import { formatMetricValue, formatRecordWhen, numericValueOf } from '@/lib/metricsCatalog'
import { stepsToday } from '@/lib/stepsAgg'
import { todayStr } from '@/lib/localDate'
import { loadMetricsCatalogHidden } from '@/services/preferences'
import { MetricsCustomizeDialog } from '@/components/metric/MetricsCustomizeDialog'

/** Lista de todas as métricas do app, no estilo lista compacta do Guava:
 *  nome, valor mais recente com unidade, data relativa e % de variação. */
export default function MetricsCatalogPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [latest, setLatest] = useState<Record<string, HealthMetric | undefined>>({})
  const [previous, setPrevious] = useState<Record<string, HealthMetric | undefined>>({})
  const [stepsList, setStepsList] = useState<HealthMetric[]>([])
  const [loading, setLoading] = useState(true)
  const [hidden, setHidden] = useState<string[]>([])
  const [customizeOpen, setCustomizeOpen] = useState(false)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    setLoading(true)
    Promise.all([
      loadMetricsCatalogHidden(),
      // Passos: trazemos mais registros para agregar o TOTAL do dia atual
      // (cada registro do relógio/app é um acumulado parcial do mesmo dia)
      healthService.listUserMetrics(undefined, 200, 'passos' as never),
      ...CATEGORY_DEFINITIONS.map(async (def) => {
        const [last, prev] = await healthService.listUserMetrics(undefined, 2, def.id)
        return [def.id, last, prev] as const
      }),
    ])
      .then(([hiddenList, stepsRecords, ...entries]) => {
        if (cancelled) return
        setHidden(hiddenList)
        setStepsList(stepsRecords)
        const lastMap: Record<string, HealthMetric | undefined> = {}
        const prevMap: Record<string, HealthMetric | undefined> = {}
        for (const [id, last, prev] of entries) {
          lastMap[id] = last
          prevMap[id] = prev
        }
        setLatest(lastMap)
        setPrevious(prevMap)
      })
      .catch(() => toast.error('Não foi possível carregar as métricas'))
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [user])

  /** % de variação entre os dois últimos registros (quando numéricos). */
  const variationOf = (id: string): number | null => {
    const last = latest[id]
    const prev = previous[id]
    const a = numericValueOf(last)
    const b = numericValueOf(prev)
    if (a === null || b === null || b === 0) return null
    const pct = Math.round(((a - b) / b) * 100)
    return pct === 0 ? null : pct
  }

  const visibleDefs = useMemo(
    () => CATEGORY_DEFINITIONS.filter((def) => !hidden.includes(def.id)),
    [hidden],
  )

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <Navbar />

      <main className="flex-1 container mx-auto px-4 py-6 max-w-3xl space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-foreground">
              Todas as métricas
            </h1>
            <p className="text-xs text-muted-foreground">
              Último registro de cada métrica usada nas suas análises
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate('/')}>
            <ArrowLeft className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
            Voltar
          </Button>
        </div>

        {/* Ações: Customizar e Charts (estilo painel Metrics do Guava) */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCustomizeOpen(true)}
            className="rounded-full"
          >
            <Settings2 className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
            Customizar
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/metricas/charts')}
            className="rounded-full"
          >
            <LineChart className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
            Charts
          </Button>
        </div>

        <Card className="border-border/60 rounded-2xl overflow-hidden">
          <CardContent className="p-0">
            <ul className="divide-y divide-border/60">
              {visibleDefs.map((def) => {
                const last = latest[def.id]
                const Icon = def.icon
                const variation = variationOf(def.id)
                // Passos: a linha mostra SOMENTE o total do dia atual (agregado
                // do último acumulado de cada registro do relógio/app), nunca
                // o último registro bruto.
                const isSteps = def.id === 'passos'
                const todayTotal = isSteps ? stepsToday(stepsList) : null
                const when = isSteps
                  ? todayTotal !== null && stepsList.length > 0
                    ? formatRecordWhen(
                        stepsList.find((m) => (m.date_time || '').slice(0, 10) >= todayStr())
                          ?.date_time,
                      ) || 'hoje'
                    : 'hoje'
                  : last
                    ? formatRecordWhen(last.date_time)
                    : 'sem registros'
                return (
                  <li key={def.id}>
                    <Link
                      to={`/metricas/${def.id}`}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                    >
                      <span
                        className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 ${def.theme.badgeBg}`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium text-foreground truncate">
                          {def.name}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {loading ? <Skeleton className="h-3 w-16 rounded" /> : when}
                        </span>
                      </span>
                      {variation !== null && (
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            variation > 0 ? 'text-emerald-600' : 'text-rose-500'
                          }`}
                          aria-label={`Variação de ${Math.abs(variation)}%`}
                        >
                          {variation > 0 ? '↑' : '↓'} {Math.abs(variation)}%
                        </span>
                      )}
                      <span className="text-sm font-semibold text-foreground text-right shrink-0">
                        {loading
                          ? ''
                          : isSteps
                            ? `${todayTotal !== null && todayTotal > 0 ? todayTotal.toLocaleString('pt-BR') : '0'} passos hoje`
                            : formatMetricValue(last, def)}
                      </span>
                      <ChevronRight
                        className="h-4 w-4 text-muted-foreground shrink-0"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                )
              })}
            </ul>
          </CardContent>
        </Card>

        {visibleDefs.length === 0 && !loading && (
          <p className="text-sm text-muted-foreground text-center py-6">
            Todas as métricas estão ocultas. Use “Customizar” para mostrar alguma.
          </p>
        )}
      </main>

      <MetricsCustomizeDialog
        open={customizeOpen}
        onOpenChange={setCustomizeOpen}
        hidden={hidden}
        onChange={setHidden}
      />
    </div>
  )
}
