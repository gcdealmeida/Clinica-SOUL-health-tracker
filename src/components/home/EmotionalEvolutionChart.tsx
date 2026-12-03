import { useMemo } from 'react'
import { EmotionalLog } from '@/types'
import { averageLogsByDay } from '@/lib/emotionalMetrics'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Link } from 'react-router-dom'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'
import { TrendingUp, ChevronRight } from 'lucide-react'

/**
 * Gráfico "Evolução no Período" do Painel Hoje — mesma fonte de dados do
 * diário emocional (check-ins) e a MESMA transformação de
 * src/components/emotional/Life360View.tsx (humor/energia/estresse em 0–100),
 * apenas recortada nos últimos 30 dias. Sem novos cálculos nem contagem extra.
 *
 * Estilo visual do Painel: paleta dourado/cobre/creme da v0.0.144 (Scores),
 * empilhável no celular e legível em claro/escuro.
 */

export interface EmotionalEvolutionChartProps {
  logs: EmotionalLog[]
}

interface EvolutionPoint {
  date: string
  fullDate: string
  humor: number
  energia: number
  estresse: number
  humorRaw: number
  label: string
}

const GOLD = '#B98A44' // soul-gold-deep — Humor
const COPPER = '#B06A52' // soul-copper — Energia

/** "2026-01-07" → "07/01" (rótulo curto do eixo X) */
function shortDayLabel(dateStr: string): string {
  const ymd = (dateStr || '').slice(0, 10)
  const parts = ymd.split('-')
  return parts.length === 3 ? `${parts[2]}/${parts[1]}` : ymd
}

export function EmotionalEvolutionChart({ logs }: EmotionalEvolutionChartProps) {
  // Últimos 30 dias (mês), ordenados — mesmo recorte do filtro "Mês" da Vida 360º
  const evolutionData = useMemo<EvolutionPoint[]>(() => {
    const since = new Date()
    since.setDate(since.getDate() - 29)
    since.setHours(0, 0, 0, 0)
    const sinceKey = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, '0')}-${String(
      since.getDate(),
    ).padStart(2, '0')}`

    // Média por dia: quando há vários check-ins rápidos no mesmo dia, o ponto do
    // gráfico é a média dos valores imputados naquele dia (humor, energia, estresse).
    return averageLogsByDay([...logs].filter((l) => (l.date || '').slice(0, 10) >= sinceKey)).map(
      (log) => ({
        date: shortDayLabel(log.date || ''),
        fullDate: log.date || '',
        humor: (log.mood_score || 3) * 20,
        energia: (log.energy_level || 3) * 20,
        estresse: (6 - (log.stress_level || 3)) * 20, // invertido: quanto maior, mais zen
        humorRaw: Math.round((log.mood_score || 3) * 10) / 10,
        label: log.mood_label || 'Check-in',
      }),
    )
  }, [logs])

  const pointCount = evolutionData.length

  return (
    <Card className="rounded-2xl border-soul-gold/25 bg-gradient-to-b from-soul-gold/10 via-card to-soul-copper/10 dark:from-soul-gold/15 dark:via-card dark:to-soul-copper/15 shadow-subtle">
      <CardHeader className="pb-2">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <CardTitle className="text-sm font-bold flex items-center gap-1.5">
              <TrendingUp
                className="h-4 w-4 text-soul-gold-deep dark:text-soul-gold-light"
                aria-hidden="true"
              />
              Evolução no Período
            </CardTitle>
            <CardDescription className="text-[11px]">
              Humor, vitalidade e controle do estresse — últimos 30 dias
              {pointCount > 0 ? ` (${pointCount} ponto${pointCount > 1 ? 's' : ''})` : ''}
            </CardDescription>
          </div>
          <Link
            to="/diario-emocional"
            className="inline-flex items-center gap-0.5 text-xs font-semibold text-soul-gold-deep hover:text-soul-brown dark:text-soul-gold-light dark:hover:text-soul-gold rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0"
          >
            Ver diário
            <ChevronRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
      </CardHeader>

      <CardContent className="pt-0 space-y-3">
        {pointCount === 0 ? (
          <p className="text-xs text-muted-foreground rounded-xl border border-dashed border-soul-gold/30 p-3">
            Sem check-ins nos últimos 30 dias. Faça um check-in para acompanhar sua evolução aqui.
          </p>
        ) : (
          <>
            {/* Legenda com as cores do Painel (sem depender do tema para os traços) */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-semibold text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full inline-block"
                  style={{ backgroundColor: GOLD }}
                />
                Humor
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full inline-block"
                  style={{ backgroundColor: COPPER }}
                />
                Energia
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full inline-block soul-estresse-dot"
                  aria-hidden="true"
                />
                Estresse Zen
              </span>
              <span className="ml-auto text-[10px] font-normal text-muted-foreground/80">
                escala 0–100%
              </span>
            </div>

            <div className="h-48 sm:h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={evolutionData}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="currentColor"
                    className="text-muted/20"
                  />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: 'currentColor', fontSize: 10 }}
                    stroke="currentColor"
                    className="text-muted-foreground"
                    interval="preserveStartEnd"
                    minTickGap={24}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: 'currentColor', fontSize: 10 }}
                    stroke="currentColor"
                    className="text-muted-foreground"
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null
                      const item = payload[0].payload as EvolutionPoint
                      return (
                        <div className="bg-popover border border-soul-gold/30 p-2.5 rounded-xl shadow-md text-xs space-y-1">
                          <p className="font-bold text-foreground">
                            {item.fullDate || item.date} • {item.label}
                          </p>
                          <p className="font-semibold" style={{ color: GOLD }}>
                            Humor: {item.humorRaw}/5 ({item.humor}%)
                          </p>
                          <p className="font-semibold" style={{ color: COPPER }}>
                            Energia: {item.energia}%
                          </p>
                          <p className="font-semibold text-foreground">
                            Estresse (serenidade): {item.estresse}%
                          </p>
                        </div>
                      )
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="humor"
                    name="Humor"
                    stroke={GOLD}
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: GOLD }}
                    activeDot={{ r: 5 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="energia"
                    name="Energia"
                    stroke={COPPER}
                    strokeWidth={2}
                    dot={{ r: 2.5, fill: COPPER }}
                  />
                  <Line
                    type="monotone"
                    dataKey="estresse"
                    name="Estresse Zen"
                    stroke="var(--soul-estresse-line)"
                    strokeWidth={2}
                    dot={{ r: 2.5, fill: 'var(--soul-estresse-line)' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
