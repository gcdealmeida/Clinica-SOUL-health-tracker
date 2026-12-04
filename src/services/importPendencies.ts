// Direcionamento de valores importados sem destino (pendências de /sources).
//
// O importador (apple_health_import.js) grava valores sem data (ex.: resumo
// mensal do Garmin Connect) como profile_biomarkers validation_status='pending'
// em vez de descartá-los. Este serviço conversa com o hook health_pendencies.js:
//  - GET  /backend/v1/health/pendencies         → card "X valores precisam de
//    direcionamento" em /sources;
//  - POST /backend/v1/health/pendencies/direct  → grava cada valor na categoria
//    escolhida (health_metrics, mesma regra de upsert do fluxo Apple) e remove
//    a pendência.
import pb from '@/lib/pocketbase/client'

export interface ImportPendencyItem {
  id: string
  name: string
  value: number | null
  unit: string
  evidence: string
  created: string
  exam_id: string
}

export interface ImportPendenciesResult {
  ok: boolean
  total: number
  items: ImportPendencyItem[]
  exam_ids: string[]
}

export interface DirectPendencyInput {
  id: string
  category: string
  date: string // AAAA-MM-DD
  unit?: string
}

export interface DirectPendencyResult {
  ok: boolean
  moved: number
  failed: Array<{ id: string; error: string }>
}

export async function fetchImportPendencies(): Promise<ImportPendenciesResult> {
  try {
    const res = await pb.send('/backend/v1/health/pendencies', { method: 'GET' })
    return {
      ok: !!res?.ok,
      total: Number(res?.total || 0),
      items: Array.isArray(res?.items) ? res.items : [],
      exam_ids: Array.isArray(res?.exam_ids) ? res.exam_ids : [],
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Falha ao buscar pendências.'
    throw new Error(message)
  }
}

export async function directPendencies(
  items: DirectPendencyInput[],
): Promise<DirectPendencyResult> {
  try {
    const res = await pb.send('/backend/v1/health/pendencies/direct', {
      method: 'POST',
      body: { items },
    })
    return {
      ok: !!res?.ok,
      moved: Number(res?.moved || 0),
      failed: Array.isArray(res?.failed) ? res.failed : [],
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Falha ao direcionar valores.'
    throw new Error(message)
  }
}
