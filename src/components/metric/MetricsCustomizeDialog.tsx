import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { ScrollArea } from '@/components/ui/scroll-area'
import { CATEGORY_DEFINITIONS } from '@/pages/RegisterMetric'
import { saveMetricsCatalogHidden } from '@/services/preferences'
import { toast } from 'sonner'

/** Seletor estilo Guava "Metrics > Customize": mostra/oculta métricas na página /metricas. */
export function MetricsCustomizeDialog({
  open,
  onOpenChange,
  hidden,
  onChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  hidden: string[]
  onChange: (hidden: string[]) => void
}) {
  const [draft, setDraft] = useState<string[]>(hidden)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) setDraft(hidden)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const toggle = (id: string, show: boolean) => {
    setDraft((prev) => (show ? prev.filter((h) => h !== id) : [...prev, id]))
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await saveMetricsCatalogHidden(draft)
      onChange(draft)
      toast.success('Preferências salvas')
      onOpenChange(false)
    } catch {
      toast.error('Não foi possível salvar as preferências')
    } finally {
      setSaving(false)
    }
  }

  const shownCount = CATEGORY_DEFINITIONS.length - draft.length

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">Customizar métricas</DialogTitle>
          <DialogDescription>
            Escolha quais métricas aparecem na lista. {shownCount} de {CATEGORY_DEFINITIONS.length}{' '}
            visíveis.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[55vh] -mx-1 px-1">
          <ul className="divide-y divide-border/60">
            {CATEGORY_DEFINITIONS.map((def) => {
              const visible = !draft.includes(def.id)
              const Icon = def.icon
              return (
                <li key={def.id} className="flex items-center gap-3 py-2.5">
                  <span
                    className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${def.theme.badgeBg}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <label
                    htmlFor={`metric-toggle-${def.id}`}
                    className="flex-1 min-w-0 text-sm text-foreground cursor-pointer truncate"
                  >
                    {def.name}
                  </label>
                  <Switch
                    id={`metric-toggle-${def.id}`}
                    checked={visible}
                    onCheckedChange={(v) => toggle(def.id, v)}
                    aria-label={`${visible ? 'Ocultar' : 'Mostrar'} ${def.name}`}
                  />
                </li>
              )
            })}
          </ul>
        </ScrollArea>

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving}>
            {saving ? 'Salvando...' : 'Salvar'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
