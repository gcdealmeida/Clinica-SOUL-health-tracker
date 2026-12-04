import pb from '@/lib/pocketbase/client'

/**
 * "Limpar importações" (página Fontes, /sources) — apaga SOMENTE os registros
 * de importação do usuário logado: exams com type='importacao' dele e os
 * exam_imports vinculados (por exam OU content_hash). Nunca toca em exames
 * reais (type diferente de 'importacao') nem em dados de outros usuários.
 *
 * Limpar o content_hash junto é o que destrava o reenvio do mesmo arquivo:
 * o dedupe procura (user, content_hash) em exam_imports.
 */

export interface ClearImportsResult {
  ok: boolean
  dry_run: boolean
  deleted: { exams: number; exam_imports: number; profile_biomarkers?: number }
  failed: string[]
  total_deleted: number
  failures: string[]
}

export class ClearImportsError extends Error {
  code: string
  constructor(message: string, code = 'UNKNOWN') {
    super(message)
    this.code = code
  }
}

async function call(dryRun: boolean): Promise<ClearImportsResult> {
  try {
    return (await pb.send('/backend/v1/imports/clear', {
      method: 'POST',
      body: JSON.stringify({ dry_run: dryRun }),
    })) as ClearImportsResult
  } catch (err) {
    const e = err as { response?: { error?: string; code?: string }; message?: string }
    throw new ClearImportsError(
      e?.response?.error || e?.message || 'Falha na limpeza das importações.',
      e?.response?.code || 'UNKNOWN',
    )
  }
}

/** Prévia: conta o que será apagado, SEM apagar nada (usada no diálogo). */
export async function clearImportsPreview(): Promise<ClearImportsResult> {
  return call(true)
}

/** Executa a limpeza de fato (após a confirmação do usuário). */
export async function clearImports(): Promise<ClearImportsResult> {
  return call(false)
}
