import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Flame, Footprints, RefreshCw, Watch } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { Navbar } from '@/components/Navbar'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from 'sonner'
import {
  AppleHealthPrefs,
  AppleSyncError,
  loadApplePrefs,
  saveAppleShareAuthorization,
  syncAppleCalories,
  syncAppleSteps,
} from '@/services/appleHealth'
import { healthService } from '@/services/health'
import { todayStr } from '@/lib/localDate'

/** Página Configurações → Integrações: cartão Apple Saúde (HealthKit). */
export default function IntegrationsPage() {
  const navigate = useNavigate()
  const { user } = useAuth()

  const [prefs, setPrefs] = useState<AppleHealthPrefs | null>(null)
  const [loading, setLoading] = useState(true)
  const [simulating, setSimulating] = useState(false)
  const [savingAuth, setSavingAuth] = useState(false)
  const [stepsToday, setStepsToday] = useState<number | null>(null)
  const [simulatingCalories, setSimulatingCalories] = useState(false)
  const [caloriesToday, setCaloriesToday] = useState<number | null>(null)

  // Carrega preferências + os resumos de passos e calorias de HOJE (podem não existir).
  useEffect(() => {
    if (!user) return
    let cancelled = false
    setLoading(true)
    Promise.all([
      loadApplePrefs(),
      healthService
        .listUserMetrics(undefined, 1, 'passos')
        .then((list) => list.find((m) => (m.date_time || '').slice(0, 10) === todayStr()) ?? null),
      healthService
        .listUserMetrics(undefined, 1, 'calorias')
        .then((list) => list.find((m) => (m.date_time || '').slice(0, 10) === todayStr()) ?? null),
    ])
      .then(([p, todayRecord, caloriesRecord]) => {
        if (cancelled) return
        setPrefs(p)
        setStepsToday(todayRecord ? (todayRecord.numeric_value ?? 0) : null)
        setCaloriesToday(caloriesRecord ? (caloriesRecord.numeric_value ?? 0) : null)
      })
      .catch(() => {
        if (!cancelled) toast.error('Não foi possível carregar a integração Apple Saúde')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [user])

  /** Simula a sincronização de HOJE: passos aleatórios 3000–12000. */
  const handleSimulate = async () => {
    setSimulating(true)
    try {
      const demoSteps = 3000 + Math.floor(Math.random() * 9001)
      const result = await syncAppleSteps(demoSteps, todayStr())
      setStepsToday(demoSteps)
      setPrefs((prev) => (prev ? { ...prev, lastSync: result.last_sync } : prev))
      toast.success(
        result.mode === 'updated'
          ? `Sincronização atualizada: ${demoSteps.toLocaleString('pt-BR')} passos hoje (registro do dia atualizado, sem duplicar)`
          : `Sincronização criada: ${demoSteps.toLocaleString('pt-BR')} passos hoje`,
      )
      // Re-carrega as preferências para refletir o last_sync gravado no banco.
      const fresh = await loadApplePrefs()
      if (fresh) setPrefs(fresh)
    } catch (err) {
      const msg =
        err instanceof AppleSyncError
          ? err.message
          : 'Não foi possível sincronizar — tente novamente.'
      toast.error(msg)
    } finally {
      setSimulating(false)
    }
  }

  /** Simula a sincronização de HOJE: calorias ativas aleatórias 150–900 kcal. */
  const handleSimulateCalories = async () => {
    setSimulatingCalories(true)
    try {
      const demoKcal = 150 + Math.floor(Math.random() * 751)
      const result = await syncAppleCalories(demoKcal, todayStr())
      setCaloriesToday(demoKcal)
      setPrefs((prev) => (prev ? { ...prev, lastSync: result.last_sync } : prev))
      toast.success(
        result.mode === 'updated'
          ? `Sincronização atualizada: ${demoKcal.toLocaleString('pt-BR')} kcal ativas hoje (registro do dia atualizado, sem duplicar)`
          : `Sincronização criada: ${demoKcal.toLocaleString('pt-BR')} kcal ativas hoje`,
      )
      const fresh = await loadApplePrefs()
      if (fresh) setPrefs(fresh)
    } catch (err) {
      const msg =
        err instanceof AppleSyncError
          ? err.message
          : 'Não foi possível sincronizar — tente novamente.'
      toast.error(msg)
    } finally {
      setSimulatingCalories(false)
    }
  }

  /** Liga/desliga a autorização de compartilhar indicadores com a equipe. */
  const handleShareToggle = async (checked: boolean) => {
    setSavingAuth(true)
    const previous = prefs
    // Otimista, com rollback em erro.
    setPrefs((prev) =>
      prev
        ? {
            ...prev,
            shareAuthorized: checked,
            authorizedAt: checked ? new Date().toISOString() : prev.authorizedAt,
          }
        : prev,
    )
    try {
      await saveAppleShareAuthorization(checked)
      const fresh = await loadApplePrefs()
      if (fresh) setPrefs(fresh)
      toast.success(
        checked
          ? 'Autorização registrada — seus indicadores podem ser compartilhados com a equipe da Clínica SOUL'
          : 'Autorização revogada',
      )
    } catch (_) {
      setPrefs(previous)
      toast.error('Não foi possível salvar a autorização — tente novamente.')
    } finally {
      setSavingAuth(false)
    }
  }

  const formatDateTime = (iso?: string) => {
    if (!iso) return ''
    const d = new Date(iso.replace('T', ' ').replace('Z', ''))
    if (isNaN(d.getTime())) return iso
    return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
  }

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <Navbar />

      <main className="flex-1 container mx-auto px-4 py-6 max-w-3xl space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-foreground">
              Integrações
            </h1>
            <p className="text-xs text-muted-foreground">
              Conecte dispositivos e apps de saúde à sua conta
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate('/perfil')}>
            <ArrowLeft className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
            Voltar
          </Button>
        </div>

        {/* Cartão Apple Saúde */}
        <Card className="border-border/60 rounded-2xl">
          <CardContent className="p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-10 w-10 rounded-full bg-muted flex items-center justify-center shrink-0">
                  <Watch className="h-5 w-5 text-foreground" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-display text-base font-semibold text-foreground">
                    Apple Saúde
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Passos diários via HealthKit (app iOS da Clínica Soul)
                  </p>
                </div>
              </div>
              <Badge
                variant="outline"
                className="shrink-0 border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
              >
                Desativada
              </Badge>
            </div>

            <p className="text-sm text-muted-foreground">
              A sincronização real será ativada quando o app iOS da Clínica Soul estiver disponível.
              Enquanto isso, você pode testar o fluxo completo simulando a sincronização do dia com
              a sua própria sessão.
            </p>

            {/* Última sincronização + passos e calorias do dia */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-border/60 bg-muted/30 p-3">
                <p className="text-xs font-medium text-muted-foreground">Última sincronização</p>
                {loading ? (
                  <Skeleton className="h-5 w-24 mt-1 rounded" />
                ) : (
                  <p className="text-sm font-semibold text-foreground mt-0.5">
                    {prefs?.lastSync ? formatDateTime(prefs.lastSync) : 'Nunca sincronizou'}
                  </p>
                )}
              </div>
              <div className="rounded-xl border border-border/60 bg-muted/30 p-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Passos de hoje (registro)
                </p>
                {loading ? (
                  <Skeleton className="h-5 w-24 mt-1 rounded" />
                ) : (
                  <p className="text-sm font-semibold text-foreground mt-0.5">
                    {stepsToday === null ? (
                      <span className="text-muted-foreground font-normal">Sem dados ainda</span>
                    ) : (
                      `${stepsToday.toLocaleString('pt-BR')} passos`
                    )}
                  </p>
                )}
              </div>
              <div className="rounded-xl border border-border/60 bg-muted/30 p-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Calorias ativas de hoje (registro)
                </p>
                {loading ? (
                  <Skeleton className="h-5 w-24 mt-1 rounded" />
                ) : (
                  <p className="text-sm font-semibold text-foreground mt-0.5">
                    {caloriesToday === null ? (
                      <span className="text-muted-foreground font-normal">Sem dados ainda</span>
                    ) : (
                      `${caloriesToday.toLocaleString('pt-BR')} kcal`
                    )}
                  </p>
                )}
              </div>
            </div>

            {/* Simular sincronização */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <Button
                onClick={handleSimulate}
                disabled={simulating || loading}
                className="bg-primary text-primary-foreground w-full sm:w-auto"
              >
                <RefreshCw
                  className={`h-4 w-4 mr-2 ${simulating ? 'animate-spin motion-reduce:animate-none' : ''}`}
                  aria-hidden="true"
                />
                {simulating ? 'Sincronizando…' : 'Simular sincronização de hoje'}
              </Button>
              <p className="text-xs text-muted-foreground">
                Grava um valor de exemplo (3.000–12.000 passos) como o resumo do dia via endpoint
                autenticado. Sincronizar de novo atualiza o registro do mesmo dia (upsert), sem
                duplicar.
              </p>
            </div>

            {/* Simular sincronização de calorias ativas */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <Button
                onClick={handleSimulateCalories}
                disabled={simulatingCalories || loading}
                variant="outline"
                className="w-full sm:w-auto"
              >
                <Flame
                  className={`h-4 w-4 mr-2 ${simulatingCalories ? 'animate-pulse motion-reduce:animate-none' : ''}`}
                  aria-hidden="true"
                />
                {simulatingCalories
                  ? 'Sincronizando…'
                  : 'Simular sincronização de calorias ativas de hoje'}
              </Button>
              <p className="text-xs text-muted-foreground">
                Grava um valor de exemplo (150–900 kcal) como calorias ativas do dia. Mesmo dia
                ressincronizado atualiza o registro, e zero kcal é um valor válido.
              </p>
            </div>

            {/* Autorização de compartilhamento */}
            <div className="rounded-xl border border-border/60 p-3 space-y-1">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <Label htmlFor="apple-share-auth" className="text-sm font-medium text-foreground">
                    Compartilhar indicadores com a equipe da Clínica SOUL
                  </Label>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Autorização específica sua, registrada com data — pode ser revogada a qualquer
                    momento.
                  </p>
                </div>
                <Switch
                  id="apple-share-auth"
                  checked={prefs?.shareAuthorized ?? false}
                  onCheckedChange={handleShareToggle}
                  disabled={savingAuth || loading}
                  aria-label="Compartilhar indicadores com a equipe da Clínica SOUL"
                />
              </div>
              {prefs?.shareAuthorized && prefs?.authorizedAt && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  Autorizado em {formatDateTime(prefs.authorizedAt)}
                </p>
              )}
            </div>

            {/* Estado da conexão real */}
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <Footprints className="h-3.5 w-3.5" aria-hidden="true" />
              Estado da conexão: desativada (nenhum app iOS vinculado à sua conta ainda).
            </p>
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
