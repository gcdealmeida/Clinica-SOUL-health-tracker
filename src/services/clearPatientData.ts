import pb from '@/lib/pocketbase/client'

/**
 * "Limpar TUDO (recomeçar do zero)" (página Fontes, /sources) — limpeza
 * COMPLETA do paciente logado: TODOS os exams (qualquer type, inclusive
 * exames reais), exam_imports, health_metrics, profile_biomarkers, TODOS os
 * check-ins do diário emocional (emotional_logs), profile_lifestyle,
 * medical_records, profile_conditions/allergies/vaccinations/events/genetics/
 * care_providers, medications, meals, diets, ai_analyses e reminders — e os
 * campos de dados de saúde de user_preferences (o registro em si permanece,
 * pois guarda dashboard_metrics usado pelo painel).
 *
 * Nunca toca em: a conta/perfil do usuário (users), metas (health_goals),
 * dashboard_metrics / metrics_catalog_hidden / apple_health_* de
 * user_preferences e nenhum dado de outro usuário.
 */

/** Contagem por coleção/campo retornado pelo hook (chaves dinâmicas). */
export type ClearPatientDataDeleted = Record<string, number>

export interface ClearPatientDataResult {
  ok: boolean
  dry_run: boolean
  deleted: ClearPatientDataDeleted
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
