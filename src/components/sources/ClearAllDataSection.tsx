import { useState, useCallback, useEffect } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Trash2, Loader2, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import {
  clearPatientDataPreview,
  clearPatientData,
  type ClearPatientDataResult,
} from '@/services/clearPatientData'

/**
 * Cartão "Limpar TUDO (recomeçar do zero)" (Fontes): limpeza COMPLETA do
 * paciente — TODOS os exames (inclusive reais), a fila de importação, TODAS as
 * medições de saúde, TODOS os biomarcadores e TODOS os check-ins do Diário
 * Emocional. Não toca em conta, metas, lembretes nem preferências.
 */

const DELETE_LABELS: {
  key: keyof NonNullable<ClearPatientDataResult['deleted']>
  label: string
}[] = [
  { key: 'exams', label: 'exame(s) enviado(s)' },
  { key: 'exam_imports', label: 'registro(s) da fila de importação' },
  { key: 'health_metrics', label: 'medição(ões) de saúde (todas as categorias)' },
  { key: 'profile_biomarkers', label: 'biomarcador(es) do profile' },
  { key: 'emotional_logs', label: 'check-in(s) do Diário Emocional' },
]

export default function ClearAllDataSection() {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState<ClearPatientDataResult | null>(null)

  const openDialog = useCallback(async () => {
    setOpen(true)
    setPreview(null)
    try {
      setPreview(await clearPatientDataPreview())
    } catch (err) {
      console.error('Falha na prévia da limpeza completa:', err)
      toast.error('Não foi possível verificar seus dados. Tente novamente.')
      setOpen(false)
    }
  }, [])

  const handleClear = useCallback(async () => {
    setLoading(true)
    try {
      const result = await clearPatientData()
      const d = result?.deleted
      const total = result?.total_deleted ?? 0
      if (total === 0) {
        toast.info('Nada para limpar — sua conta já está sem esses dados.')
      } else if (result?.failures?.length) {
        toast.error(
          `${total} registro(s) apagados, mas ${result.failures.length} falharam. Tente novamente.`,
        )
      } else {
        toast.success(
          `Tudo limpo: ${d?.exams ?? 0} exame(s), ${d?.exam_imports ?? 0} registro(s) da fila, ${
            d?.health_metrics ?? 0
          } medição(ões), ${d?.profile_biomarkers ?? 0} biomarcador(es) e ${
            d?.emotional_logs ?? 0
          } check-in(s) do Diário Emocional apagados. Pronto para recomeçar do zero.`,
        )
      }
      setOpen(false)
      // Atualiza a lista de exames/arquivos e o estado da fila na mesma página.
      window.dispatchEvent(new CustomEvent('soul:imports-cleared'))
    } catch (err: unknown) {
      console.error('Falha ao limpar todos os dados:', err)
      toast.error(
        err instanceof Error ? err.message : 'Erro ao limpar. Tente novamente em instantes.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  // Segurança extra do diálogo: Enter num botão destrutivo já é perigoso —
  // exigimos 1,5s de janela antes de o botão "Apagar tudo" ficar habilitado.
  const [confirmReady, setConfirmReady] = useState(false)
  useEffect(() => {
    if (!open) {
      setConfirmReady(false)
      return
    }
    const t = setTimeout(() => setConfirmReady(true), 1500)
    return () => clearTimeout(t)
  }, [open])

  const hasSomething = DELETE_LABELS.some((l) => (preview?.deleted?.[l.key] ?? 0) > 0)

  return (
    <Card className="border-red-200 dark:border-red-900">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2 text-red-700 dark:text-red-400">
          <TriangleAlert className="h-4 w-4" aria-hidden="true" />
          Limpar TUDO (recomeçar do zero)
        </CardTitle>
        <CardDescription>
          Apaga da sua conta TODOS os exames enviados (inclusive laudos reais), a fila de
          importação, TODAS as medições de saúde (passos, sono, HRV, calorias etc.), TODOS os
          biomarcadores e TODOS os check-ins do Diário Emocional. Sua conta, metas, lembretes e
          preferências não são afetados.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button
          variant="destructive"
          size="sm"
          onClick={openDialog}
          disabled={loading}
          className="bg-red-600 hover:bg-red-700 text-white"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Limpar TUDO
        </Button>
      </CardContent>

      <AlertDialog open={open} onOpenChange={(v) => !loading && setOpen(v)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-red-700 dark:text-red-400">
              Apagar TUDO e recomeçar do zero?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                {preview ? (
                  hasSomething ? (
                    <div className="space-y-1">
                      <p className="font-medium text-foreground">
                        Serão apagados {preview.total_deleted} registro(s) da sua conta:
                      </p>
                      <ul className="list-disc pl-5 space-y-0.5">
                        {DELETE_LABELS.map((l) => (
                          <li key={l.key}>
                            <strong>{preview.deleted[l.key]}</strong> {l.label}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p>Sua conta já está sem exames, medições, biomarcadores e check-ins.</p>
                  )
                ) : (
                  <p>Carregando o que será apagado…</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Não são afetados: sua conta, metas, lembretes e preferências. Esta ação não pode
                  ser desfeita.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={loading}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={loading || !preview || !confirmReady}
              onClick={(e) => {
                e.preventDefault()
                handleClear()
              }}
              className="bg-red-600 text-white hover:bg-red-700"
            >
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              {loading ? 'Apagando…' : 'Apagar tudo'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
