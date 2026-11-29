import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Plus, LineChart } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { healthService } from '@/services/health'
import { HealthCategory, HealthMetric } from '@/types'
import { Navbar } from '@/components/Navbar'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { CATEGORY_DEFINITIONS } from '@/pages/RegisterMetric'
import { findCardDef } from '@/lib/metricDetail'
import { localDayOf, formatMetricValue, formatRecordWhen } from '@/lib/metricsCatalog'

/** Página de uma métrica: valor mais recente, contagem e histórico de registros. */
export default function MetricsCategoryPage() {
  const { categoria = '' } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()

  const def = useMemo(() => CATEGORY_DEFINITIONS.find((c) => c.id === categoria), [categoria])
  const analysisCard = useMemo(() => findCardDef(categoria), [categoria])

  const [records, setRecords] = useState<HealthMetric[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user || !def) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    healthService
      .listUserMetrics(undefined, 500, def.id as HealthCategory)
      .then((list) => {
        if (!cancelled) setRecords(list)
      })
      .catch(() => toast.error('Não foi possível carregar os registros da métrica'))
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [user, def])

  // Registros dos últimos 30 dias (data local)
  const last30Count = useMemo(() => {
    const start = new Date()
    start.setDate(start.getDate() - 29)
    const startStr = localDayOf(start)
    return records.filter((m) => (m.date_time || '').slice(0, 10) >= startStr).length
  }, [records])

  const latest = records[0]

  const backButton = (
    <Button variant="outline" size="sm" onClick={() => navigate('/metricas')}>
      <ArrowLeft className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
      Voltar
    </Button>
  )

  if (!def) {
    return (
      <div className="min-h-dvh bg-background flex flex-col">
        <Navbar />
        <main className="flex-1 container mx-auto px-4 py-6 max-w-3xl space-y-4">
          {backButton}
          <h1 className="font-display text-2xl font-semibold text-foreground">
            Métrica não encontrada
          </h1>
        </main>
      </div>
    )
  }

  const Icon = def.icon

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <Navbar />

      <main className="flex-1 container mx-auto px-4 py-6 max-w-3xl space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 ${def.theme.badgeBg}`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-foreground truncate">
                {def.name}
              </h1>
              <p className="text-xs text-muted-foreground truncate">{def.subtitle}</p>
            </div>
          </div>
          {backButton}
        </div>

        {/* Valor mais recente em destaque */}
        <Card className="border-border/60 rounded-2xl">
          <CardContent className="p-5 space-y-1">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Último registro</p>
            {loading ? (
              <p className="text-sm text-muted-foreground">Carregando registros...</p>
            ) : (
              <>
                <p className="font-display text-3xl sm:text-4xl font-semibold text-foreground">
                  {formatMetricValue(latest, def)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {latest ? formatRecordWhen(latest.date_time) : 'Nenhum registro ainda'}
                </p>
              </>
            )}
            <div className="flex flex-wrap gap-2 pt-3">
              <Button
                size="sm"
                onClick={() => navigate(`/registrar?category=${def.id}`)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Plus className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                Registrar
              </Button>
              {analysisCard && (
                <Button size="sm" variant="outline" asChild>
                  <Link to={`/metrics/${analysisCard.id}`}>
                    <LineChart className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                    Análise detalhada
                  </Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Resumo */}
        {!loading && (
          <div className="grid grid-cols-2 gap-2.5">
            <Card className="border-border/60 rounded-2xl">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Registros (30 dias)</p>
                <p className="font-display text-xl font-semibold text-foreground">{last30Count}</p>
              </CardContent>
            </Card>
            <Card className="border-border/60 rounded-2xl">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Total de registros</p>
                <p className="font-display text-xl font-semibold text-foreground">
                  {records.length >= 500 ? '500+' : records.length}
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Histórico */}
        <Card className="border-border/60 rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="font-display text-lg">Histórico</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? null : records.length === 0 ? (
              <p className="px-4 pb-4 text-sm text-muted-foreground">
                Nenhum registro ainda. Use Registrar para lançar a primeira medição.
              </p>
            ) : (
              <ul className="divide-y divide-border/60 max-h-[60dvh] overflow-y-auto">
                {records.slice(0, 200).map((m) => (
                  <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
                    <time
                      dateTime={m.date_time}
                      className="text-xs text-muted-foreground w-28 shrink-0"
                    >
                      {formatRecordWhen(m.date_time)}
                    </time>
                    <span className="flex-1 min-w-0 text-sm font-medium text-foreground truncate">
                      {formatMetricValue(m, def)}
                    </span>
                    {m.notes && (
                      <span className="text-xs text-muted-foreground truncate max-w-[40%]">
                        {m.notes}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
