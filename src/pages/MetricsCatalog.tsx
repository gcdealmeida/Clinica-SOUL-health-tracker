import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ChevronRight } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { healthService } from '@/services/health'
import { HealthMetric } from '@/types'
import { Navbar } from '@/components/Navbar'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { CATEGORY_DEFINITIONS } from '@/pages/RegisterMetric'
import { formatMetricValue, formatRecordWhen } from '@/lib/metricsCatalog'

/** Lista de todas as métricas do app, com o registro mais recente de cada uma. */
export default function MetricsCatalogPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [latest, setLatest] = useState<Record<string, HealthMetric | undefined>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    setLoading(true)
    Promise.all(
      CATEGORY_DEFINITIONS.map(async (def) => {
        const [last] = await healthService.listUserMetrics(undefined, 1, def.id)
        return [def.id, last] as const
      }),
    )
      .then((entries) => {
        if (!cancelled) setLatest(Object.fromEntries(entries))
      })
      .catch(() => toast.error('Não foi possível carregar as métricas'))
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [user])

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

        <Card className="border-border/60 rounded-2xl overflow-hidden">
          <CardContent className="p-0">
            <ul className="divide-y divide-border/60">
              {CATEGORY_DEFINITIONS.map((def) => {
                const last = latest[def.id]
                const Icon = def.icon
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
                          {loading
                            ? 'Carregando...'
                            : last
                              ? formatRecordWhen(last.date_time)
                              : 'sem registros'}
                        </span>
                      </span>
                      <span className="text-sm font-semibold text-foreground text-right shrink-0">
                        {loading ? '' : formatMetricValue(last, def)}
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
      </main>
    </div>
  )
}
