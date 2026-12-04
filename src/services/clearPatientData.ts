import pb from '@/lib/pocketbase/client'

/**
 * "Limpar TUDO (recomeçar do zero)" (página Fontes, /sources) — limpeza
 * COMPLETA do paciente logado: TODOS os exams (qualquer type, inclusive
 * exames reais), todos os exam_imports, TODAS as linhas de health_metrics,
 * TODOS os profile_biomarkers e TODOS os check-ins do diário emocional
 * (emotional_logs, qualquer type) dele.
 *
 * Nunca toca em: a conta/perfil do usuário, metas (health_goals), lembretes
 * (reminders), user_preferences/dashboard_metrics e nenhum dado de outro
 * usuário.
 */

export interface ClearPatientDataResult {
  ok: boolean
  dry_run: boolean
  deleted: {
    exams: number
    exam_imports: number
    health_metrics: number
    profile_biomarkers: number
    emotional_logs: number
  }
  total_deleted: number
  failures: string[]
  failures_count: number
}

export class ClearPatientDataError extends Error {
  code: string
  constructor(message: string, code = 'UNKNOWN') {
    super(message)
    this.code = code
  }
}

async function call(dryRun: boolean): Promise<ClearPatientDataResult> {
  try {
    return (await pb.send('/backend/v1/patient/clear-all', {
      method: 'POST',
      body: JSON.stringify({ dry_run: dryRun }),
    })) as ClearPatientDataResult
  } catch (err) {
    const e = err as { response?: { error?: string; code?: string }; message?: string }
    throw new ClearPatientDataError(
      e?.response?.error || e?.message || 'Falha na limpeza completa dos dados.',
      e?.response?.code || 'UNKNOWN',
    )
  }
}

/** Prévia: conta por coleção o que será apagado, SEM apagar nada (diálogo). */
export async function clearPatientDataPreview(): Promise<ClearPatientDataResult> {
  return call(true)
}

/** Executa a limpeza completa de fato (após a confirmação do usuário). */
export async function clearPatientData(): Promise<ClearPatientDataResult> {
  return call(false)
}
