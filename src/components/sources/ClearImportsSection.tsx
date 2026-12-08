import pb from '@/lib/pocketbase/client'
import { useState, useCallback } from 'react'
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
import { Trash2, Loader2, Eraser } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import {
  clearImportsPreview,
  clearImports as clearImportsExecute,
  type ClearImportsResult,
} from '@/services/clearImports'

/**
 * Cartão "Limpar importações" (Fontes): apaga SOMENTE os registros de
 * importação do próprio usuário logado — exams com type='importacao' (os
 * "arquivos" que aparecem na lista após enviar export.xml / CSV) e a fila
 * exam_imports vinculada, incluindo os content_hash usados na deduplicação
 * de reenvio. Exames reais (type ≠ 'importacao') nunca são tocados; dados de
 * outros usuários também não.
 */
export default function ClearImportsSection({ patientName }: { patientName: string }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState<ClearImportsResult | null>(null)
  const [typedName, setTypedName] = useState('')

  const openDialog = useCallback(async () => {
    setOpen(true)
    setPreview(null)
    setTypedName('')
    try {
      setPreview(await clearImportsPreview())
    } catch (err) {
      console.error('Falha na prévia da limpeza:', err)
      toast.error('Não foi possível verificar suas importações. Tente novamente.')
      setOpen(false)
    }
  }, [])

  const handleClear = useCallback(async () => {
    setLoading(true)
    try {
      const result = await clearImportsExecute()
      const ex = result?.deleted?.exams ?? 0
      const im = result?.deleted?.exam_imports ?? 0
      const bio = result?.deleted?.profile_biomarkers ?? 0
      const bioMsg = bio > 0 ? ` e ${bio} valor(es) pendente(s)/órfão(s) de importação` : ''
      if (ex === 0 && im === 0 && bio === 0) {
        toast.info('Nada para limpar — você não possui importações registradas.')
      } else if (result?.failures?.length) {
        toast.error(
          `${ex} importação(ões) e ${im} registro(s) da fila apagados, mas ${result.failures.length} falharam. Tente novamente.`,
        )
      } else {
        toast.success(
          `${ex} importação(ões)${bioMsg} removidos. Agora você pode reenviar os arquivos sem bloqueio de duplicados.`,
        )
      }
      setOpen(false)
      // Atualiza a lista de exames/arquivos, a fila e o card de pendências
      // (biomarcadores de importação apagados) na mesma página.
      window.dispatchEvent(new CustomEvent('soul:imports-cleared'))
    } catch (err: unknown) {
      console.error('Falha ao limpar importações:', err)
      toast.error(
        err instanceof Error ? err.message : 'Erro ao limpar. Tente novamente em instantes.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  const previewExams = preview?.deleted?.exams ?? 0
  const previewImports = preview?.deleted?.exam_imports ?? 0
  const previewBios = preview?.deleted?.profile_biomarkers ?? 0
  // Confirmação: o nome digitado tem que ser exatamente o nome do paciente.
  const nameMatches = patientName.trim() !== '' && typedName.trim() === patientName.trim()

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Eraser className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          Limpar importações
        </CardTitle>
        <CardDescription>
          Remove apenas os registros de importação (Apple Health, Garmin e exames enviados como
          importação) da sua conta, para você reenviá-los do zero — incluindo os valores
          pendentes/órfãos que aparecem no card de direcionamento. Seus exames reais, medições e
          biomarcadores validados não são afetados.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" size="sm" onClick={openDialog} disabled={loading}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Limpar importações
        </Button>
      </CardContent>

      <AlertDialog open={open} onOpenChange={(v) => !loading && setOpen(v)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Limpar importações?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>
                  {preview
                    ? `Serão apagados ${previewExams} importação(ões), ${previewImports} registro(s) da fila de importação e ${previewBios} valor(es) pendente(s)/órfão(s) de importação da sua conta.`
                    : 'Carregando suas importações…'}
                </p>
                <p className="text-xs text-muted-foreground">
                  Exames reais (como laudos de laboratório) não são apagados — apenas registros
                  criados ao importar arquivos de saúde. Após a limpeza, os mesmos arquivos poderão
                  ser reenviados sem aviso de duplicado. Esta ação não pode ser desfeita.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="clear-imports-confirm-name">
              Para confirmar, digite seu nome completo: <strong>{patientName}</strong>
            </Label>
            <Input
              id="clear-imports-confirm-name"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              disabled={loading}
              autoComplete="off"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={loading}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={loading || !preview || !nameMatches}
              onClick={(e) => {
                e.preventDefault()
                handleClear()
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              {loading ? 'Limpando…' : 'Limpar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
