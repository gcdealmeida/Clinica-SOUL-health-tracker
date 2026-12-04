// Direcionamento de pendências de importação em /sources.
//
// Card "X valores precisam de direcionamento": lista os valores que o
// importador não soube rotear (ex.: resumo mensal do Garmin, sem data por
// linha) e deixa o usuário escolher a categoria de destino de cada um
// (Atividade Física, Passos, Sono, Água, Álcool, Remédios, Peso...). Ao
// direcionar, o valor é gravado em health_metrics (hook health_pendencies.js)
// e sai da pendência — o card some quando a lista zera.
import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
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
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import {
  fetchImportPendencies,
  directPendencies,
  type ImportPendencyItem,
} from '@/services/importPendencies'

/** Categorias de destino (mesmo mapa do hook health_pendencies.js). */
const DESTINATION_CATEGORIES: Array<{ id: string; label: string; unit: string }> = [
  { id: 'atividade', label: 'Atividade Física', unit: 'min' },
  { id: 'passos', label: 'Passos', unit: 'passos' },
  { id: 'calorias', label: 'Calorias', unit: 'kcal' },
  { id: 'distancia', label: 'Distância', unit: 'km' },
  { id: 'sono', label: 'Sono', unit: 'h' },
  { id: 'agua', label: 'Água', unit: 'ml' },
  { id: 'alcool', label: 'Álcool', unit: 'dose' },
  { id: 'remedio', label: 'Remédios', unit: 'dose' },
  { id: 'peso', label: 'Peso', unit: 'kg' },
  { id: 'pressao', label: 'Pressão', unit: 'mmHg' },
  { id: 'glicemia', label: 'Glicemia', unit: 'mg/dL' },
  { id: 'fc', label: 'Frequência Cardíaca', unit: 'bpm' },
  { id: 'fc_repouso', label: 'FC em Repouso', unit: 'bpm' },
  { id: 'hrv', label: 'HRV', unit: 'ms' },
  { id: 'saturacao', label: 'Saturação', unit: '%' },
  { id: 'temperatura', label: 'Temperatura', unit: '°C' },
  { id: 'vo2max', label: 'VO2 Máximo', unit: 'ml/kg/min' },
  { id: 'freq_respiratoria', label: 'Frequência Respiratória', unit: 'irpm' },
  { id: 'body_battery', label: 'Body Battery', unit: 'pts' },
  { id: 'sleep_score', label: 'Score de Sono', unit: 'score' },
  { id: 'estresse', label: 'Estresse', unit: 'pts' },
  { id: 'cafe', label: 'Café', unit: 'xícara' },
  { id: 'sauna', label: 'Sauna', unit: 'min' },
  { id: 'meditacao', label: 'Meditação', unit: 'min' },
  { id: 'urinacao', label: 'Urinação', unit: 'vezes' },
]

function localToday(): string {
  const n = new Date()
  const p = (v: number) => String(v).padStart(2, '0')
  return `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`
}

function formatWhen(iso: string): string {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return ''
    return d.toLocaleDateString('pt-BR')
  } catch {
    return ''
  }
}

function formatValue(v: number | null): string {
  if (v === null || v === undefined || isNaN(Number(v))) return '—'
  return String(v)
}

interface Props {
  /** Recarrega a lista ao abrir/mudar algo fora (ex.: nova importação). */
  refreshKey?: number
  className?: string
}

export function PendenciesSection({ refreshKey = 0, className }: Props) {
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [items, setItems] = useState<ImportPendencyItem[]>([])
  const [choices, setChoices] = useState<Record<string, string>>({})
  const [dates, setDates] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  // Tick disparado quando o usuário limpa importações ("Limpar importações" /
  // "Limpar TUDO" emitem 'soul:imports-cleared'): força nova busca de pendências.
  const [clearedTick, setClearedTick] = useState(0)

  // Busca no mount também: o card precisa da contagem real ao abrir a página,
  // não só quando o dialog já está aberto ou após uma importação.
  useEffect(() => {
    const onCleared = () => setClearedTick((t) => t + 1)
    window.addEventListener('soul:imports-cleared', onCleared)
    return () => window.removeEventListener('soul:imports-cleared', onCleared)
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetchImportPendencies()
      .then((res) => {
        if (cancelled) return
        setItems(res.items)
        setChoices((prev) => {
          const next = { ...prev }
          for (const it of res.items) if (!next[it.id]) next[it.id] = ''
          return next
        })
        setDates((prev) => {
          const next = { ...prev }
          for (const it of res.items) if (!next[it.id]) next[it.id] = localToday()
          return next
        })
      })
      .catch(() => {
        if (!cancelled) setItems([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, refreshKey, clearedTick])

  const directOne = async (it: ImportPendencyItem) => {
    const category = choices[it.id]
    const date = dates[it.id] || localToday()
    if (!category) return
    setSaving(true)
    try {
      const res = await directPendencies([{ id: it.id, category, date }])
      if (res.failed.length > 0) {
        toast({
          title: 'Não foi possível direcionar',
          description: res.failed[0].error,
          variant: 'destructive',
        })
        return
      }
      toast({
        title: 'Valor direcionado',
        description: `“${it.name}” gravado com sucesso na categoria escolhida.`,
      })
      setItems((prev) => prev.filter((p) => p.id !== it.id))
    } catch (err: unknown) {
      toast({
        title: 'Erro ao direcionar',
        description: err instanceof Error ? err.message : 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const discard = async (it: ImportPendencyItem) => {
    // Descartar = apagar a pendência (profile_biomarker pendente) sem gravar.
    setSaving(true)
    try {
      await pb.collection('profile_biomarkers').delete(it.id)
      setItems((prev) => prev.filter((p) => p.id !== it.id))
      toast({ title: 'Valor descartado', description: `“${it.name}” removido.` })
    } catch (err: unknown) {
      toast({
        title: 'Erro ao descartar',
        description: err instanceof Error ? err.message : 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const total = items.length

  return (
    <div className={cn('space-y-3', className)}>
      <div
        className={cn(
          'rounded-xl border p-4',
          total > 0
            ? 'border-amber-300 bg-amber-50/60 dark:border-amber-700/60 dark:bg-amber-950/30'
            : 'border-border bg-muted/40',
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">
              {total > 0
                ? `${total} ${total === 1 ? 'valor precisa' : 'valores precisam'} de direcionamento`
                : 'Nenhum valor pendente de direcionamento'}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {total > 0
                ? 'Valores importados que não foram reconhecidos — escolha onde inseri-los.'
                : 'Importações futuras com valores não reconhecidos aparecem aqui.'}
            </p>
          </div>
          {total > 0 && (
            <Button size="sm" onClick={() => setOpen(true)}>
              Direcionar
            </Button>
          )}
        </div>
      </div>

      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v)
          if (!v) setSaving(false)
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Direcionar valores importados</DialogTitle>
            <DialogDescription>
              Cada valor abaixo veio de uma importação sem destino claro. Escolha a categoria em que
              ele deve ser inserido e a data do registro.
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Carregando…</p>
          ) : total === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nada pendente — tudo direcionado.
            </p>
          ) : (
            <div className="space-y-4">
              {items.map((it) => (
                <div
                  key={it.id}
                  className="rounded-lg border border-border/70 bg-card p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium">{it.name || 'Valor sem nome'}</p>
                    <Badge variant="outline" className="shrink-0">
                      {formatValue(it.value)} {it.unit}
                    </Badge>
                  </div>
                  {it.evidence && (
                    <p className="truncate text-xs text-muted-foreground">Origem: {it.evidence}</p>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <div className="flex-1 space-y-1">
                      <Label htmlFor={`cat-${it.id}`}>Inserir em</Label>
                      <Select
                        value={choices[it.id] || ''}
                        onValueChange={(v) => setChoices((prev) => ({ ...prev, [it.id]: v }))}
                      >
                        <SelectTrigger id={`cat-${it.id}`} className="w-full">
                          <SelectValue placeholder="Escolher categoria" />
                        </SelectTrigger>
                        <SelectContent>
                          {DESTINATION_CATEGORIES.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1 sm:w-40">
                      <Label htmlFor={`date-${it.id}`}>Data</Label>
                      <input
                        id={`date-${it.id}`}
                        type="date"
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                        value={dates[it.id] || ''}
                        max={localToday()}
                        onChange={(e) => setDates((prev) => ({ ...prev, [it.id]: e.target.value }))}
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={saving || !choices[it.id]}
                        onClick={() => directOne(it)}
                      >
                        Inserir
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={saving}
                        onClick={() => discard(it)}
                      >
                        Descartar
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default PendenciesSection
