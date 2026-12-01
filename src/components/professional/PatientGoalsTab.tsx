import { useEffect, useState, useCallback } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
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
import { useToast } from '@/hooks/use-toast'
import {
  GOAL_GROUPS,
  listGoals,
  createGoal,
  updateGoal,
  deleteGoal,
  buildGoalProgress,
  listMetricsSince,
  formatGoalValue,
  isClinicGoal,
  HealthGoal,
} from '@/services/goals'
import { HealthMetric } from '@/types'
import { todayStr, daysAgoStr } from '@/lib/localDate'
import { cn } from '@/lib/utils'
import { Plus, Target, Pencil, Trash2, Building2, User, Bell } from 'lucide-react'

/** Mesmos rótulos/emojis da página /metas do cliente. */
const CATEGORY_META: Record<string, { label: string; emoji: string }> = {
  agua: { label: 'Água', emoji: '💧' },
  cafe: { label: 'Café', emoji: '☕' },
  alcool: { label: 'Álcool', emoji: '🍷' },
  atividade: { label: 'Atividade Física', emoji: '🏃' },
  meditacao: { label: 'Meditação', emoji: '🧘' },
  passos: { label: 'Passos', emoji: '👟' },
  sono: { label: 'Sono', emoji: '😴' },
  sauna: { label: 'Sauna', emoji: '♨️' },
}

interface GoalFormState {
  groupId: string
  category: string
  targetValue: string
  unit: string
  title: string
  reminderEnabled: boolean
  reminderTime: string
}

const emptyForm = (): GoalFormState => ({
  groupId: 'bebidas',
  category: 'agua',
  targetValue: '',
  unit: 'ml',
  title: '',
  reminderEnabled: false,
  reminderTime: '08:00',
})

interface PatientGoalsTabProps {
  patientId: string
}

/** Aba "Metas" do prontuário profissional: clínica cria/edita/exclui metas do paciente. */
export default function PatientGoalsTab({ patientId }: PatientGoalsTabProps) {
  const { toast } = useToast()

  const [goals, setGoals] = useState<HealthGoal[]>([])
  const [metrics, setMetrics] = useState<HealthMetric[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<GoalFormState>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setLoading(true)
      const [g, m] = await Promise.all([
        listGoals(patientId),
        listMetricsSince(patientId, daysAgoStr(6)),
      ])
      setGoals(g)
      setMetrics(m)
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar metas do paciente', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }, [patientId, toast])

  useEffect(() => {
    load()
  }, [load])

  const progress = buildGoalProgress(goals, metrics, todayStr())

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
    setForm((f) => ({ ...f, category: opt?.category ?? category, unit: opt?.unit ?? f.unit }))
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const target = Number(form.targetValue.replace(',', '.'))
    if (!Number.isFinite(target) || target <= 0) return
    try {
      setSaving(true)
      if (editingId) {
        await updateGoal(editingId, {
          category: form.category as HealthGoal['category'],
          title: form.title,
          target_value: target,
          unit: form.unit,
          reminder_enabled: form.reminderEnabled,
          reminder_time: form.reminderEnabled ? form.reminderTime : '',
        })
        toast({ title: 'Meta atualizada!' })
      } else {
        await createGoal({
          userId: patientId,
          category: form.category as HealthGoal['category'],
          title: form.title,
          targetValue: target,
          unit: form.unit,
          reminderEnabled: form.reminderEnabled,
          reminderTime: form.reminderEnabled ? form.reminderTime : '',
        })
        toast({ title: 'Meta criada para o paciente!' })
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-semibold text-foreground flex items-center gap-2">
            <Target className="h-5 w-5 text-soul-gold-deep" />
            Metas Diárias do Paciente
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Metas criadas pela clínica aparecem na página Metas do cliente, com o selo "Clínica".
          </p>
        </div>
        <Button
          size="sm"
          onClick={openCreate}
          className="bg-gradient-to-r from-soul-gold-deep via-soul-gold to-soul-copper text-white hover:opacity-90"
        >
          <Plus className="h-4 w-4 mr-1" />
          Nova Meta
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground py-6 text-center">Carregando metas...</p>
      ) : goals.length === 0 ? (
        <Card className="border-dashed border-2 border-soul-gold/40">
          <CardContent className="py-10 text-center space-y-2">
            <Target className="h-8 w-8 mx-auto text-soul-gold" />
            <p className="text-sm text-muted-foreground">
              Nenhuma meta para este paciente ainda. Crie a primeira (água, atividade, sono...) e
              ela passa a aparecer no app do cliente.
            </p>
            <Button size="sm" variant="outline" onClick={openCreate}>
              <Plus className="h-4 w-4 mr-1" />
              Criar meta
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {progress.map(({ goal, current, target, percent, achieved }) => {
            const meta = CATEGORY_META[goal.category] ?? { label: goal.category, emoji: '🎯' }
            return (
              <Card key={goal.id} className={cn('border-border/60', !goal.active && 'opacity-60')}>
                <CardContent className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-display text-sm font-semibold text-foreground truncate">
                        {meta.emoji} {meta.label}
                        {goal.title && (
                          <span className="text-muted-foreground font-normal text-xs">
                            {' '}
                            · {goal.title}
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Meta diária: {formatGoalValue(target, goal.unit)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[9px] py-0 px-1.5 gap-0.5',
                          isClinicGoal(goal)
                            ? 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-900/40 dark:text-amber-200'
                            : 'bg-muted text-muted-foreground border-border',
                        )}
                      >
                        {isClinicGoal(goal) ? (
                          <>
                            <Building2 className="h-2.5 w-2.5" /> Clínica
                          </>
                        ) : (
                          <>
                            <User className="h-2.5 w-2.5" /> Paciente
                          </>
                        )}
                      </Badge>
                    </div>
                  </div>

                  {/* Status de hoje */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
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
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          achieved ? 'bg-emerald-500' : 'bg-soul-copper/80',
                        )}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      {formatGoalValue(current, goal.unit)} de {formatGoalValue(target, goal.unit)}{' '}
                      ({percent}%)
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
                    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                      <Switch checked={goal.active} onCheckedChange={() => toggleActive(goal)} />
                      Ativa
                    </label>
                    <div className="flex items-center gap-1">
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
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Dialog criar/editar */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl text-foreground">
              {editingId ? 'Editar Meta' : 'Nova Meta para o Paciente'}
            </DialogTitle>
            <DialogDescription>
              A meta entra no acompanhamento diário do cliente no app.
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
                <Label htmlFor="pro-goal-target">Valor alvo (por dia)</Label>
                <Input
                  id="pro-goal-target"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="2000"
                  value={form.targetValue}
                  onChange={(e) => setForm((f) => ({ ...f, targetValue: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pro-goal-unit">Unidade</Label>
                <Input
                  id="pro-goal-unit"
                  value={form.unit}
                  autoComplete="off"
                  onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                  placeholder="ml, min, h..."
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pro-goal-title">Observação (opcional)</Label>
              <Input
                id="pro-goal-title"
                value={form.title}
                autoComplete="off"
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Ex.: combinado na consulta"
                maxLength={120}
              />
            </div>

            {/* Lembrete: aviso no Painel Hoje do paciente (horário + o que fazer) */}
            <div className="rounded-lg border border-soul-gold/30 bg-soul-gold/5 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Label
                  htmlFor="pro-goal-reminder"
                  className="text-sm font-medium flex items-center gap-1.5"
                >
                  <Bell className="h-4 w-4 text-soul-gold-deep" />
                  Lembrete no Painel do Paciente
                </Label>
                <Switch
                  id="pro-goal-reminder"
                  checked={form.reminderEnabled}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, reminderEnabled: v }))}
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                Mostra um aviso no Painel Hoje do cliente com o horário e o que é para ser feito.
              </p>
              {form.reminderEnabled && (
                <div className="space-y-1.5">
                  <Label htmlFor="pro-goal-reminder-time">Horário do lembrete</Label>
                  <Input
                    id="pro-goal-reminder-time"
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
            <DialogTitle className="font-display text-lg">Excluir meta do paciente?</DialogTitle>
            <DialogDescription>
              Ela deixa de aparecer no app do cliente imediatamente.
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
    </div>
  )
}
