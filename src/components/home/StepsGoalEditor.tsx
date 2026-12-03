import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'

/**
 * Editor da META de passos por dia, compartilhado pela seção de Atividade
 * (painel Hoje) e pelo painel de acompanhamento (/metricas/passos).
 * Persiste na coleção health_goals (category 'passos', period 'daily').
 */
export function GoalEditorDialog({
  open,
  onOpenChange,
  current,
  onSave,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  current: number
  onSave: (target: number) => Promise<void>
}) {
  const [value, setValue] = useState(String(current || 8000))
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    const n = parseInt(value.replace(/\D/g, ''), 10)
    if (!n || n <= 0) {
      toast.error('Informe uma quantidade de passos válida')
      return
    }
    setSaving(true)
    try {
      await onSave(n)
      toast.success('Meta de passos salva!')
      onOpenChange(false)
    } catch (err) {
      console.error(err)
      toast.error('Não foi possível salvar a meta')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display">Meta de passos por dia</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="steps-goal-input">Quantidade de passos ao dia</Label>
            <Input
              id="steps-goal-input"
              inputMode="numeric"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Ex: 8000"
              autoComplete="off"
            />
          </div>
          <div className="flex gap-2 justify-end pt-1">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={saving}
              onClick={submit}
              className="bg-orange-600 hover:bg-orange-700 text-white"
            >
              {saving ? 'Salvando...' : 'Salvar meta'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
