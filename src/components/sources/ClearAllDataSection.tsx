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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import {
  clearPatientDataPreview,
  clearPatientData,
  type ClearPatientDataResult,
} from '@/services/clearPatientData'

/**
 * Cartão "Limpar TUDO (recomeçar do zero)" (Fontes): limpeza COMPLETA do
 * paciente — exames, fila de importação, medições, biomarcadores, check-ins do
 * Diário Emocional, estilo de vida, histórico médico, perfil clínico
 * (condições, alergias, vacinas, eventos, genética, profissionais),
 * medicações, refeições, dietas, análises de IA e lembretes; em
 * user_preferences zera apenas os campos de dados de saúde (o registro fica,
 * pois guarda dashboard_metrics). Não toca na conta nem nas metas.
 */

// Ordem e rótulos em pt-BR para a prévia — as chaves espelham o `deleted`
// devolvido pelo hook pocketbase/hooks/clear-patient-data.js.
const DELETE_LABELS: { key: string; label: string }[] = [
  { key: 'exams', label: 'importação(ões) de exame (laudos arquivados preservados)' },
  { key: 'exam_imports', label: 'registro(s) da fila de importação' },
  { key: 'health_metrics', label: 'medição(ões) de saúde (todas as categorias)' },
  { key: 'profile_biomarkers', label: 'biomarcador(es) do profile' },
  { key: 'emotional_logs', label: 'check-in(s) do Diário Emocional' },
  { key: 'profile_lifestyle', label: 'registro(s) de estilo de vida' },
  { key: 'medical_records', label: 'registro(s) de histórico médico' },
  { key: 'profile_conditions', label: 'condição(ões) de saúde (doenças prévias)' },
  { key: 'profile_allergies', label: 'alergia(s)' },
  { key: 'profile_vaccinations', label: 'vacin(a)(as)' },
  { key: 'profile_events', label: 'evento(s) de saúde' },
  { key: 'profile_genetics', label: 'dado(s) genético(s)' },
  { key: 'profile_care_providers', label: 'profissional(is) de saúde' },
  { key: 'medications', label: 'medicação(ões) de uso contínuo' },
  { key: 'meals', label: 'refeição(ões)' },
  { key: 'diets', label: 'dieta(s)' },
  { key: 'ai_analyses', label: 'análise(s) de IA' },
  { key: 'reminders', label: 'lembrete(s)' },
  { key: 'user_preferences_fields', label: 'dado(s) pessoais no perfil (sono, peso, altura…)' },
]

export default function ClearAllDataSection({ patientName }: { patientName: string }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState<ClearPatientDataResult | null>(null)
  const [typedName, setTypedName] = useState('')

  const openDialog = useCallback(async () => {
    setOpen(true)
    setPreview(null)
    setTypedName('')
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
      const d = result?.deleted ?? {}
      const total = result?.total_deleted ?? 0
      if (total === 0) {
        toast.info('Nada para limpar — sua conta já está sem esses dados.')
      } else if (result?.failures?.length) {
        toast.error(
          `${total} registro(s) apagados, mas ${result.failures.length} falharam. Tente novamente.`,
        )
      } else {
        toast.success(
          `Tudo limpo: ${total} registro(s)/dado(s) apagados (exames, medições, perfil clínico, estilo de vida, medicações, refeições, dietas, lembretes…). Pronto para recomeçar do zero.`,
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

  // Confirmação: o nome digitado tem que ser exatamente o nome do paciente.
  const nameMatches = patientName.trim() !== '' && typedName.trim() === patientName.trim()

  // Só lista no diálogo as linhas com algo a apagar.
  const previewRows = preview
    ? DELETE_LABELS.filter((l) => (preview.deleted?.[l.key] ?? 0) > 0)
    : []

  return (
    <Card className="border-red-200 dark:border-red-900">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2 text-red-700 dark:text-red-400">
          <TriangleAlert className="h-4 w-4" aria-hidden="true" />
          Limpar TUDO (recomeçar do zero)
        </CardTitle>
        <CardDescription>
          Apaga da sua conta as importações de exames (nunca os laudos arquivados), a fila de
          importação, TODAS as medições de saúde, biomarcadores, check-ins do Diário Emocional,
          dados de estilo de vida e do perfil clínico (condições, alergias, vacinas, eventos,
          genética, profissionais), medicações, refeições, dietas, análises de IA e lembretes — e
          zera os dados pessoais do perfil (sono, peso, altura…). Sua conta, metas e o layout do
          painel (dashboard_metrics) não são afetados. Exames arquivados (laudos reais) e seus
          arquivos são preservados.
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
                  previewRows.length > 0 ? (
                    <div className="space-y-1">
                      <p className="font-medium text-foreground">
                        Serão apagados {preview.total_deleted} registro(s)/dado(s) da sua conta:
                      </p>
                      <ul className="list-disc pl-5 space-y-0.5">
                        {previewRows.map((l) => (
                          <li key={l.key}>
                            <strong>{preview.deleted[l.key]}</strong> {l.label}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p>Sua conta já está sem esses dados — nada a apagar.</p>
                  )
                ) : (
                  <p>Carregando o que será apagado…</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Não são afetados: sua conta, metas, layout do painel e preferências de catálogo.
                  Esta ação não pode ser desfeita.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="clear-all-confirm-name">
              Para confirmar, digite seu nome completo: <strong>{patientName}</strong>
            </Label>
            <Input
              id="clear-all-confirm-name"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              disabled={loading}
              autoComplete="off"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={loading}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={loading || !preview || !confirmReady || !nameMatches}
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
