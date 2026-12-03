import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/context/AuthContext'
import { profileService } from '@/services/profile'
import { medicalService } from '@/services/medical'
import { loadDashboardPreferences } from '@/services/preferences'
import { Sparkles, HeartPulse, ShieldCheck, Activity } from 'lucide-react'
import { EmotionalLog, HealthMetric } from '@/types'
import { Medication } from '@/services/medications'
import {
  Exam,
  ProfileBiomarker,
  ProfileLifestyle,
  ProfileVaccination,
  UserBasicProfile,
} from '@/types'
import { computePreventiveHealthScore } from '@/lib/preventiveScore'
import { computeEmotionalScore } from '@/lib/emotionalMetrics'
import { computeScoreGeral } from '@/components/professional/PatientExtendedTabs'
import { cn } from '@/lib/utils'

/**
 * Faixa dos 3 scores do Painel Hoje (abaixo da linha do tempo):
 * - Geral (0–100) em destaque, centralizado e maior: computeScoreGeral (aba clínica)
 * - Preventivo (0–10) e Emocional (0–100%) logo abaixo, menores: motores do Profile e do diário
 * Nada além dos três cards. Números reais, sem recálculo divergente.
 */

const RING_RADIUS = 26
const RING_CIRC = 2 * Math.PI * RING_RADIUS

function ScoreRing({
  value, // 0..1
  color,
  size,
  children,
}: {
  value: number
  color: string
  size: 'lg' | 'sm'
  children: React.ReactNode
}) {
  const clamped = Math.min(1, Math.max(0, value))
  const dashOffset = RING_CIRC - clamped * RING_CIRC
  const sizeClass =
    size === 'lg'
      ? 'w-[76px] h-[76px] sm:w-[88px] sm:h-[88px]'
      : 'w-[68px] h-[68px] sm:w-[76px] sm:h-[76px]'
  return (
    <div className={cn('relative flex items-center justify-center shrink-0', sizeClass)}>
      <svg className="w-full h-full -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
        <circle
          cx="32"
          cy="32"
          r={RING_RADIUS}
          stroke="currentColor"
          strokeWidth="6"
          className="text-soul-gold-deep/15 dark:text-soul-gold-light/15"
          fill="transparent"
        />
        <circle
          cx="32"
          cy="32"
          r={RING_RADIUS}
          stroke={color}
          strokeWidth="6"
          strokeDasharray={RING_CIRC}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          fill="transparent"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  )
}

interface HomeScoresSectionProps {
  metrics: HealthMetric[]
  emotionalLogs: EmotionalLog[]
  meals: { date_time: string }[]
  medications: Medication[]
  loading?: boolean
}

interface ScoreCardSpec {
  key: string
  eyebrow: string
  title: string
  value: string
  sub: string | null
  ringValue: number // 0..1 para o arco
  ringColor: string
  icon: typeof ShieldCheck
  to: string
}

interface ExtraScoreData {
  exams: Exam[]
  biomarkers: ProfileBiomarker[]
  vaccinations: ProfileVaccination[]
  lifestyle: ProfileLifestyle | null
  basicProfile: UserBasicProfile | null
  sleepGoalHours?: number
}

function computeAge(birthDate?: string): number | undefined {
  if (!birthDate) return undefined
  const parts = birthDate.split('-')
  if (parts.length !== 3) return undefined
  const birth = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10))
  const diff = Date.now() - birth.getTime()
  return Math.abs(new Date(diff).getUTCFullYear() - 1970)
}

function buildCards(input: HomeScoresSectionProps, extra: ExtraScoreData | null): ScoreCardSpec[] {
  const GOLD = '#B98A44'
  const COPPER = '#B06A52'

  // 1) Preventivo — mesmo motor do Profile (0..10)
  const preventive = extra
    ? computePreventiveHealthScore({
        metrics: input.metrics,
        exams: extra.exams,
        biomarkers: extra.biomarkers,
        vaccinations: extra.vaccinations,
        lifestyle: extra.lifestyle,
        meals: input.meals,
        sleepGoalHours: extra.sleepGoalHours,
        userAge: computeAge(extra.basicProfile?.birthDate),
        userGender: extra.basicProfile?.gender,
      })
    : null
  const prevVal = preventive?.overallScore ?? 0

  // 2) Emocional — computeEmotionalScore (0..10) => % (mesma conversão do Vida 360º)
  const emotional = computeEmotionalScore(input.emotionalLogs)
  const emoPct = emotional.hasData ? Math.round((emotional.score / 10) * 100) : null

  // 3) Geral — mesma fórmula da aba clínica Score Geral (0..100)
  const geral = computeScoreGeral(input.emotionalLogs, input.medications, input.metrics)
  const geralTotal = geral.total

  return [
    {
      key: 'geral',
      eyebrow: 'Clínica Soul',
      title: 'Score Geral',
      value: geralTotal !== null ? String(geralTotal) : '—',
      sub: geralTotal !== null ? 'de 100' : 'sem dados',
      ringValue: geralTotal !== null ? geralTotal / 100 : 0,
      ringColor: geralTotal !== null && geralTotal >= 75 ? GOLD : COPPER,
      icon: Sparkles,
      to: '/profile',
    },
    {
      key: 'preventivo',
      eyebrow: 'Prevenção',
      title: 'Score Preventivo',
      value: preventive && prevVal > 0 ? prevVal.toFixed(1) : '—',
      sub: preventive && prevVal > 0 ? 'de 10' : 'sem dados',
      ringValue: prevVal / 10,
      ringColor: preventive?.overallColor || GOLD,
      icon: ShieldCheck,
      to: '/profile',
    },
    {
      key: 'emocional',
      eyebrow: 'Bem-estar',
      title: 'Score Emocional',
      value: emoPct !== null ? `${emoPct}%` : '—',
      sub: emoPct !== null ? emotional.level : 'sem dados',
      ringValue: emoPct !== null ? emoPct / 100 : 0,
      ringColor: emotional.color || COPPER,
      icon: HeartPulse,
      to: '/diario-emocional',
    },
  ]
}

export function HomeScoresSection(props: HomeScoresSectionProps) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [extra, setExtra] = useState<ExtraScoreData | null>(null)

  // Dados extras do score preventivo (exames, biomarcadores, vacinas, hábitos, perfil)
  useEffect(() => {
    let cancelled = false
    if (!user) return
    Promise.all([
      medicalService.listExams(user.id).catch(() => []),
      profileService.getBiomarkers(user.id).catch(() => []),
      profileService.getVaccinations(user.id).catch(() => []),
      profileService.getLifestyle(user.id).catch(() => null),
      profileService.getBasicProfile(user.id).catch(() => null),
      loadDashboardPreferences().catch(() => null),
    ])
      .then(([exams, biomarkers, vaccinations, lifestyle, basicProfile, prefs]) => {
        if (cancelled) return
        setExtra({
          exams,
          biomarkers,
          vaccinations,
          lifestyle,
          basicProfile,
          sleepGoalHours: prefs?.sleepGoalHours,
        })
      })
      .catch(() => {
        if (!cancelled) setExtra(null)
      })
    return () => {
      cancelled = true
    }
  }, [user])

  const cards = useMemo(() => buildCards(props, extra), [props, extra])
  const featuredCard = cards.find((c) => c.key === 'geral')
  const compactCards = cards.filter((c) => c.key !== 'geral')

  const openCard = (to: string) => navigate(to)

  const renderFeatured = (c: ScoreCardSpec) => {
    const Icon = c.icon
    return (
      <div
        key={c.key}
        role="link"
        tabIndex={0}
        onClick={() => openCard(c.to)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            openCard(c.to)
          }
        }}
        aria-label={`${c.title}: ${c.value} ${c.sub ?? ''} — abrir`}
        className="group flex flex-col items-center gap-3 cursor-pointer rounded-xl border border-soul-gold/40 bg-gradient-to-b from-soul-gold/25 via-soul-gold/10 to-soul-copper/15 dark:from-soul-gold/25 dark:via-soul-gold/10 dark:to-soul-copper/20 p-4 sm:p-5 shadow-md hover:shadow-lg hover:border-soul-gold/60 transition-all duration-200 focus-visible:ring-2 focus-visible:ring-soul-gold-deep dark:focus-visible:ring-soul-gold-light focus-visible:outline-none motion-reduce:transition-none"
      >
        <ScoreRing value={c.ringValue} color={c.ringColor} size="lg">
          <span className="text-xl sm:text-2xl font-bold tracking-tight text-foreground tabular-nums leading-none">
            {c.value}
          </span>
        </ScoreRing>
        <div className="min-w-0 space-y-0.5 text-center w-full">
          <p className="eyebrow leading-tight">{c.eyebrow}</p>
          <h3 className="font-display text-lg sm:text-xl font-semibold text-foreground leading-snug w-full break-words">
            {c.title}
          </h3>
          {c.sub && <p className="text-xs text-muted-foreground leading-snug">{c.sub}</p>}
        </div>
        <Icon
          className="h-3.5 w-3.5 text-soul-gold-deep dark:text-soul-gold-light transition-transform group-hover:scale-110 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </div>
    )
  }

  const renderCompact = (c: ScoreCardSpec) => {
    const Icon = c.icon
    return (
      <div
        key={c.key}
        role="link"
        tabIndex={0}
        onClick={() => openCard(c.to)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            openCard(c.to)
          }
        }}
        aria-label={`${c.title}: ${c.value} ${c.sub ?? ''} — abrir`}
        className="group flex flex-col cursor-pointer rounded-xl border border-soul-gold/30 bg-gradient-to-br from-soul-gold/10 to-soul-copper/10 dark:from-soul-gold/15 dark:to-soul-copper/15 p-3.5 shadow-subtle hover:shadow-md hover:border-soul-gold/50 transition-all duration-200 focus-visible:ring-2 focus-visible:ring-soul-gold-deep dark:focus-visible:ring-soul-gold-light focus-visible:outline-none motion-reduce:transition-none"
      >
        <div className="flex items-center gap-3 min-w-0">
          <ScoreRing value={c.ringValue} color={c.ringColor} size="sm">
            <span className="text-sm sm:text-base font-bold tracking-tight text-foreground tabular-nums leading-none">
              {c.value}
            </span>
          </ScoreRing>
          <div className="min-w-0 flex-1">
            <p className="eyebrow leading-tight">{c.eyebrow}</p>
            <h3 className="font-display text-base sm:text-lg font-semibold text-foreground leading-snug break-words">
              {c.title}
            </h3>
            {c.sub && <p className="text-xs text-muted-foreground leading-snug">{c.sub}</p>}
          </div>
        </div>
        <Icon
          className="mt-2.5 h-4 w-4 self-end text-soul-gold-deep dark:text-soul-gold-light opacity-70 group-hover:opacity-100 transition-opacity motion-reduce:transition-none"
          aria-hidden="true"
        />
      </div>
    )
  }

  const loadingState = props.loading || (props.metrics.length === 0 && !extra)

  return (
    <section className="min-w-0" aria-label="Seus scores de saúde">
      <div className="relative overflow-hidden rounded-2xl border border-soul-gold/30 bg-gradient-to-br from-[#faf4ea] via-card to-[#f5e9d6] dark:from-[#2d2216] dark:via-card dark:to-[#3a2a1b] p-4 sm:p-5 shadow-md space-y-4">
        {/* Brilho radial dourado discreto, ecoando o soul-bg das telas de marca */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(700px_260px_at_50%_-40%,rgba(232,211,168,0.5),transparent_70%)] dark:bg-[radial-gradient(700px_260px_at_50%_-40%,rgba(201,160,92,0.18),transparent_70%)]"
        />

        {/* Cabeçalho */}
        <div className="relative flex items-center justify-between gap-2">
          <h2 className="font-display text-lg sm:text-xl font-semibold text-foreground">Scores</h2>
          <div className="flex items-center gap-1.5">
            <Activity
              className="h-3.5 w-3.5 text-soul-gold-deep dark:text-soul-gold-light"
              aria-hidden="true"
            />
            <span className="eyebrow">Saúde e Bem Estar</span>
          </div>
        </div>

        {loadingState ? (
          <>
            <div className="flex justify-center">
              <Skeleton className="h-[108px] sm:h-[128px] w-full max-w-sm rounded-xl" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[0, 1].map((i) => (
                <Skeleton key={i} className="h-[96px] sm:h-[104px] rounded-xl" />
              ))}
            </div>
          </>
        ) : (
          <div className="relative grid grid-cols-1 sm:grid-cols-[1fr_minmax(0,2fr)] gap-3 items-start">
            {featuredCard && renderFeatured(featuredCard)}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0 self-center">
              {compactCards.map((c) => renderCompact(c))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
