import { useEffect, useMemo, useState, useCallback } from 'react'
import { Navbar } from '@/components/Navbar'
import { SoulBrandLogo, SoulLoader } from '@/components/brand/SoulLogo'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/hooks/use-toast'
import {
  GOAL_GROUPS,
  listGoals,
  createGoal,
  updateGoal,
  deleteGoal,
  isClinicGoal,
  buildGoalProgress,
  buildGoalSeries,
  listMetricsSince,
  formatGoalValue,
  HealthGoal,
} from '@/services/goals'
import { HealthMetric, HealthCategory } from '@/types'
import { todayStr, daysAgoStr } from '@/lib/localDate'
import { cn } from '@/lib/utils'
import { Plus, Target, Pencil, Trash2, Trophy, TrendingUp, Building2, Bell } from 'lucide-react'

/** Rótulos e ícones por categoria de meta (cores da marca). */
const CATEGORY_META: Record<string, { label: string; emoji: string; bar: string }> = {
  agua: { label: 'Água', emoji: '💧', bar: 'bg-sky-500' },
  cafe: { label: 'Café', emoji: '☕', bar: 'bg-amber-700' },
  alcool: { label: 'Álcool', emoji: '🍷', bar: 'bg-rose-500' },
  atividade: { label: 'Atividade Física', emoji: '🏃', bar: 'bg-orange-500' },
  meditacao: { label: 'Meditação', emoji: '🧘', bar: 'bg-violet-500' },
  passos: { label: 'Passos', emoji: '👟', bar: 'bg-emerald-500' },
  sono: { label: 'Sono', emoji: '😴', bar: 'bg-indigo-500' },
  sauna: { label: 'Sauna', emoji: '♨️', bar: 'bg-red-500' },
}

const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

interface GoalFormState {
  groupId: string
  category: HealthCategory
  targetValue: string
  unit: string
  title: string
  reminderEnabled: boolean
  reminderTime: string
}

const emptyForm = (cat: HealthCategory = 'agua', unit = 'ml'): GoalFormState => ({
  groupId: 'bebidas',
  category: cat,
  targetValue: '',
  unit,
  title: '',
  reminderEnabled: false,
  reminderTime: '08:00',
})

export default function GoalsPage() {
  const { user } = useAuth()
  const { toast } = useToast()

  const [goals, setGoals] = useState<HealthGoal[]>([])
  const [metrics, setMetrics] = useState<HealthMetric[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<GoalFormState>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [chartGoal, setChartGoal] = useState<HealthGoal | null>(null)

  const load = useCallback(async () => {
    if (!user) return
    try {
      setLoading(true)
      const [g, m] = await Promise.all([
        listGoals(user.id),
        listMetricsSince(user.id, daysAgoStr(6)),
      ])
      setGoals(g)
      setMetrics(m)
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar metas', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [user, toast])

  useEffect(() => {
    load()
  }, [load])

  const progress = useMemo(() => buildGoalProgress(goals, metrics, todayStr()), [goals, metrics])

  const achievedCount = progress.filter((p) => p.achieved).length

  const openCreate = () => {
    setEditingId(null)
    setForm(emptyForm())
    setDialogOpen(true)
  }

  const openEdit = (goal: HealthGoal) => {
    const group = GOAL_GROUPS.find((gr) => gr.options.some((o) => o.category === goal.category))
    setEditingId(goal.id)
    setForm({
      groupId: group?.id || 'bebidas',
      category: goal.category,
      targetValue: String(goal.target_value),
      unit: goal.unit,
      title: goal.title,
      reminderEnabled: goal.reminder_enabled,
      reminderTime: goal.reminder_time || '08:00',
    })
    setDialogOpen(true)
  }

  const pickGroup = (groupId: string) => {
    const group = GOAL_GROUPS.find((g) => g.id === groupId)
    const first = group?.options[0]
    setForm((f) => ({
      ...f,
      groupId,
      category: first?.category ?? f.category,
      unit: first?.unit ?? f.unit,
    }))
  }

  const pickOption = (category: string) => {
    const opt = GOAL_GROUPS.flatMap((g) => g.options).find((o) => o.category === category)
    setForm((f) => ({
      ...f,
      category: opt?.category ?? (category as HealthCategory),
      unit: opt?.unit ?? f.unit,
    }))
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const target = Number(form.targetValue.replace(',', '.'))
    if (!user || !Number.isFinite(target) || target <= 0) return
    try {
      setSaving(true)
      const payload = {
        userId: user.id,
        category: form.category,
        title: form.title,
        targetValue: target,
        unit: form.unit,
        reminderEnabled: form.reminderEnabled,
        reminderTime: form.reminderEnabled ? form.reminderTime : '',
      }
      if (editingId) {
        await updateGoal(editingId, {
          category: payload.category,
          title: payload.title,
          target_value: payload.targetValue,
          unit: payload.unit,
          reminder_enabled: payload.reminderEnabled,
          reminder_time: payload.reminderTime,
        })
        toast({ title: 'Meta atualizada!' })
      } else {
        await createGoal(payload)
        toast({ title: 'Meta criada! Ela já entra no acompanhamento de hoje.' })
      }
      setDialogOpen(false)
      await load()
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao salvar a meta', variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (goal: HealthGoal) => {
    try {
      await updateGoal(goal.id, { active: !goal.active })
      await load()
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao atualizar a meta', variant: 'destructive' })
    }
  }

  const confirmDelete = async () => {
    if (!deletingId) return
    try {
      await deleteGoal(deletingId)
      toast({ title: 'Meta excluída' })
      setDeletingId(null)
      await load()
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao excluir a meta', variant: 'destructive' })
    }
  }

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <Navbar />
      <main className="flex-1 container mx-auto px-4 py-6 max-w-5xl space-y-6">
        <SoulBrandLogo className="h-14 w-auto" />

        {/* Cabeçalho */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-foreground flex items-center gap-2">
              <Target className="h-6 w-6 text-soul-gold-deep" />
              Metas Diárias
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Acompanhe suas metas de bebidas, atividades e rotina de sono — e veja como você está
              hoje.
            </p>
          </div>
          <Button
            onClick={openCreate}
            className="bg-gradient-to-r from-soul-gold-deep via-soul-gold to-soul-copper text-white hover:opacity-90 shrink-0"
          >
            <Plus className="h-4 w-4 mr-1" />
            Nova Meta
          </Button>
        </div>

        {loading ? (
          <div className="py-16 flex justify-center" aria-busy="true" aria-label="Carregando metas">
            <SoulLoader className="h-10 w-10" />
          </div>
        ) : goals.length === 0 ? (
          <Card className="border-dashed border-2 border-soul-gold/40 bg-soul-cream/40 dark:bg-soul-gold/5">
            <CardContent className="py-14 text-center space-y-3">
              <Target className="h-10 w-10 mx-auto text-soul-gold" />
              <p className="font-display text-lg text-foreground">Nenhuma meta ainda</p>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Crie sua primeira meta diária — beber água, caminhar, dormir melhor — e acompanhe
                aqui se você está dentro ou fora da meta a cada dia.
              </p>
              <Button
                onClick={openCreate}
                className="bg-gradient-to-r from-soul-gold-deep via-soul-gold to-soul-copper text-white hover:opacity-90"
              >
                <Plus className="h-4 w-4 mr-1" />
                Criar primeira meta
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Resumo do dia */}
            <Card className="border-soul-gold/30 bg-gradient-to-r from-soul-gold/10 via-transparent to-soul-copper/10">
              <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy className="h-5 w-5 text-soul-gold-deep shrink-0" />
                  <p className="text-sm text-foreground min-w-0">
                    <span className="font-semibold">{achievedCount}</span> de {progress.length}{' '}
                    metas batidas hoje ({todayStr()})
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={cn(
                    'shrink-0',
                    achievedCount === progress.length && progress.length > 0
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'bg-soul-gold/15 text-soul-brown border-soul-gold/40 dark:text-soul-gold-light',
                  )}
                >
                  {progress.length > 0 ? Math.round((achievedCount / progress.length) * 100) : 0}%
                  do dia
                </Badge>
              </CardContent>
            </Card>

            {/* Lista de metas com progresso de hoje */}
            <div className="grid gap-4 sm:grid-cols-2">
              {progress.map(({ goal, current, target, percent, achieved }) => {
                const meta = CATEGORY_META[goal.category] ?? {
                  label: goal.category,
                  emoji: '🎯',
                  bar: 'bg-soul-gold',
                }
                return (
                  <Card
                    key={goal.id}
                    className={cn(
                      'border-border/60 transition-shadow hover:shadow-md',
                      !goal.active && 'opacity-60',
                    )}
                  >
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-display text-base font-semibold text-foreground truncate">
                            {meta.emoji} {meta.label}
                            {goal.title && (
                              <span className="text-muted-foreground font-normal text-sm">
                                {' '}
                                · {goal.title}
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Meta diária: {formatGoalValue(target, goal.unit)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {isClinicGoal(goal) && (
                            <Badge
                              variant="outline"
                              className="text-[9px] py-0 px-1.5 bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-900/40 dark:text-amber-200 gap-0.5"
                            >
                              <Building2 className="h-2.5 w-2.5" /> Clínica
                            </Badge>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Editar meta ${meta.label}`}
                            className="h-7 w-7"
                            onClick={() => openEdit(goal)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Excluir meta ${meta.label}`}
                            className="h-7 w-7 text-destructive hover:text-destructive"
                            onClick={() => setDeletingId(goal.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* Progresso de hoje */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">Hoje</span>
                          <span
                            className={cn(
                              'font-semibold',
                              achieved ? 'text-emerald-600' : 'text-soul-copper',
                            )}
                          >
                            {achieved ? 'Dentro da meta ✓' : 'Fora da meta'}
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-muted overflow-hidden">
                          <div
                            className={cn(
                              'h-full rounded-full transition-all',
                              achieved ? 'bg-emerald-500' : meta.bar,
                            )}
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>
                            {formatGoalValue(current, goal.unit)} de{' '}
                            {formatGoalValue(target, goal.unit)}
                          </span>
                          <span>{percent}%</span>
                        </div>
                      </div>

                      {/* Rodapé: gráfico 7 dias + ativar/desativar */}
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-xs h-7 px-2 text-soul-gold-deep dark:text-soul-gold-light"
                          onClick={() => setChartGoal(goal)}
                        >
                          <TrendingUp className="h-3.5 w-3.5 mr-1" />
                          Últimos 7 dias
                        </Button>
                        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                          <Switch
                            checked={goal.active}
                            onCheckedChange={() => toggleActive(goal)}
                          />
                          Ativa
                        </label>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </>
        )}
      </main>

      {/* Dialog criar/editar */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl text-foreground">
              {editingId ? 'Editar Meta' : 'Nova Meta Diária'}
            </DialogTitle>
            <DialogDescription>
              Escolha a categoria, o valor alvo do dia e a unidade.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Grupo</Label>
              <Select value={form.groupId} onValueChange={pickGroup}>
                <SelectTrigger aria-label="Grupo da meta">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GOAL_GROUPS.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Categoria</Label>
              <Select value={form.category} onValueChange={pickOption}>
                <SelectTrigger aria-label="Categoria da meta">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GOAL_GROUPS.find((g) => g.id === form.groupId)?.options.map((o) => (
                    <SelectItem key={o.category} value={o.category}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="goal-target">Valor alvo (por dia)</Label>
                <Input
                  id="goal-target"
                  inputMode="decimal"
                  placeholder={String(
                    GOAL_GROUPS.find((g) => g.id === form.groupId)?.options.find(
                      (o) => o.category === form.category,
                    )?.suggested ?? 1,
                  )}
                  value={form.targetValue}
                  onChange={(e) => setForm((f) => ({ ...f, targetValue: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="goal-unit">Unidade</Label>
                <Input
                  id="goal-unit"
                  value={form.unit}
                  onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                  placeholder="ml, min, h, xíc..."
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="goal-title">Observação (opcional)</Label>
              <Input
                id="goal-title"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Ex.: meta combinada com a nutri"
                maxLength={120}
              />
            </div>

            {/* Lembrete no Painel Hoje: horário + o que é para ser feito */}
            <div className="rounded-lg border border-soul-gold/30 bg-soul-gold/5 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Label
                  htmlFor="goal-reminder"
                  className="text-sm font-medium flex items-center gap-1.5"
                >
                  <Bell className="h-4 w-4 text-soul-gold-deep" />
                  Lembrete no Painel
                </Label>
                <Switch
                  id="goal-reminder"
                  checked={form.reminderEnabled}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, reminderEnabled: v }))}
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                Mostra um aviso no seu Painel Hoje com o horário e o que é para ser feito.
              </p>
              {form.reminderEnabled && (
                <div className="space-y-1.5">
                  <Label htmlFor="goal-reminder-time">Horário do lembrete</Label>
                  <Input
                    id="goal-reminder-time"
                    type="time"
                    value={form.reminderTime}
                    onChange={(e) => setForm((f) => ({ ...f, reminderTime: e.target.value }))}
                    required
                  />
                </div>
              )}
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="bg-gradient-to-r from-soul-gold-deep via-soul-gold to-soul-copper text-white hover:opacity-90"
              >
                {saving ? 'Salvando...' : editingId ? 'Salvar alterações' : 'Criar meta'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog confirmar exclusão */}
      <Dialog open={!!deletingId} onOpenChange={(o) => !o && setDeletingId(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-lg">Excluir meta?</DialogTitle>
            <DialogDescription>
              O histórico de registros do app continua intacto — só a meta deixa de existir.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeletingId(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={confirmDelete}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog gráfico 7 dias */}
      <GoalChartDialog goal={chartGoal} metrics={metrics} onClose={() => setChartGoal(null)} />
    </div>
  )
}

/** Gráfico didático de barras (últimos 7 dias) + linha da meta. */
function GoalChartDialog({
  goal,
  metrics,
  onClose,
}: {
  goal: HealthGoal | null
  metrics: HealthMetric[]
  onClose: () => void
}) {
  if (!goal) return null
  const series = buildGoalSeries(goal, metrics, 7)
  const target = Number(goal.target_value || 0)
  const maxVal = Math.max(target, ...series.map((p) => p.current), 1)
  const meta = CATEGORY_META[goal.category] ?? {
    label: goal.category,
    emoji: '🎯',
    bar: 'bg-soul-gold',
  }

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
          <div className="relative h-44">
            {/* Linha da meta */}
            <div
              className="absolute left-0 right-0 border-t-2 border-dashed border-soul-gold-deep/70 z-10"
              style={{ bottom: `${(target / maxVal) * 100}%` }}
            >
              <span className="absolute -top-4 right-0 text-[10px] font-semibold text-soul-gold-deep dark:text-soul-gold-light">
                meta
              </span>
            </div>
            {/* Barras */}
            <div className="absolute inset-0 flex items-end justify-between gap-2">
              {series.map((p) => {
                const reached = p.current >= target && target > 0
                return (
                  <div key={p.date} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                    <div className="w-full h-full flex items-end justify-center">
                      <div
                        className={cn(
                          'w-full max-w-[36px] rounded-t-md transition-all',
                          reached ? 'bg-emerald-500' : 'bg-soul-copper/70',
                        )}
                        style={{
                          height: `${Math.max((p.current / maxVal) * 100, p.current > 0 ? 3 : 1)}%`,
                        }}
                        title={`${p.date}: ${formatGoalValue(p.current, goal.unit)}`}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
          {/* Eixo dos dias */}
          <div className="flex justify-between gap-2 mt-1">
            {series.map((p) => {
              const d = new Date(`${p.date}T12:00:00`)
              return (
                <span key={p.date} className="flex-1 text-center text-[10px] text-muted-foreground">
                  {WEEKDAY_SHORT[d.getDay()]}
                  <br />
                  <span className="font-medium text-foreground/80">
                    {p.current > 0
                      ? Number.isInteger(p.current)
                        ? p.current
                        : p.current.toFixed(1)
                      : '—'}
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
