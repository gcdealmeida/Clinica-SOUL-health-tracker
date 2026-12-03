// Serviço da integração Apple Saúde (HealthKit) para o cliente.
//
// Usa a SESSÃO PocketBase do usuário logado (token do authStore) — nunca
// credenciais administrativas. O endpoint faz upsert por (usuário, dia) e
// devolve a data da última sincronização bem-sucedida.

import pb from '@/lib/pocketbase/client'
import { nowLocalDateTime, todayStr } from '@/lib/localDate'

export const APPLE_STEPS_ENDPOINT = '/backend/v1/health/apple/steps'
export const APPLE_CALORIES_ENDPOINT = '/backend/v1/health/apple/active-calories'

export interface AppleSyncResult {
  ok: boolean
  mode: 'created' | 'updated'
  record_id: string
  date: string
  steps: number
  unit: string
  last_sync: string
  source: string
  connected: boolean
}

export interface AppleCaloriesSyncResult {
  ok: boolean
  mode: 'created' | 'updated'
  record_id: string
  date: string
  calories: number
  unit: string
  last_sync: string
  source: string
  connected: boolean
}

/** Erro com status/código do endpoint (mensagens já vêm em pt-BR). */
export class AppleSyncError extends Error {
  status: number
  code: string
  constructor(message: string, status: number, code: string) {
    super(message)
    this.name = 'AppleSyncError'
    this.status = status
    this.code = code
  }
}

/**
 * Envia um resumo diário de passos ao endpoint autenticado, usando o token da
 * sessão atual. `date` default = hoje (AAAA-MM-DD local).
 */
export async function syncAppleSteps(
  steps: number,
  date: string = todayStr(),
): Promise<AppleSyncResult> {
  const token = pb.authStore.token
  if (!token) {
    throw new AppleSyncError('Sessão expirada — faça login novamente.', 401, 'UNAUTHENTICATED')
  }

  const res = await fetch(pb.buildUrl(APPLE_STEPS_ENDPOINT), {
    method: 'POST',
    headers: {
      Authorization: token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ date, steps }),
  })

  let payload: any = null
  try {
    payload = await res.json()
  } catch {
    payload = null
  }

  if (!res.ok) {
    throw new AppleSyncError(
      payload?.error || `Falha na sincronização (HTTP ${res.status}).`,
      res.status,
      payload?.code || 'HTTP_' + res.status,
    )
  }
  return payload as AppleSyncResult
}

/**
 * Envia um resumo diário de CALORIAS ATIVAS (kcal) ao endpoint autenticado,
 * com a sessão atual. Mesmo tratamento dos passos: mesmo dia atualiza o registro
 * (upsert), zero é valor válido. `date` default = hoje (AAAA-MM-DD local).
 */
export async function syncAppleCalories(
  calories: number,
  date: string = todayStr(),
): Promise<AppleCaloriesSyncResult> {
  const token = pb.authStore.token
  if (!token) {
    throw new AppleSyncError('Sessão expirada — faça login novamente.', 401, 'UNAUTHENTICATED')
  }

  const res = await fetch(pb.buildUrl(APPLE_CALORIES_ENDPOINT), {
    method: 'POST',
    headers: {
      Authorization: token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ date, calories }),
  })

  let payload: any = null
  try {
    payload = await res.json()
  } catch {
    payload = null
  }

  if (!res.ok) {
    throw new AppleSyncError(
      payload?.error || `Falha na sincronização (HTTP ${res.status}).`,
      res.status,
      payload?.code || 'HTTP_' + res.status,
    )
  }
  return payload as AppleCaloriesSyncResult
}

/**
 * Registra (ou revoga) a autorização ESPECÍFICA do paciente para compartilhar
 * os indicadores com a equipe da Clínica SOUL — gravada no banco, com data.
 */
export async function saveAppleShareAuthorization(authorized: boolean): Promise<void> {
  const prefs = await loadApplePrefs()
  if (!prefs) throw new Error('Preferências do usuário não encontradas.')
  await pb.collection('user_preferences').update(prefs.id, {
    apple_health_share_authorized: authorized,
    apple_health_authorized_at: authorized ? nowLocalDateTime() : '',
  })
}

/** Campos Apple Saúde persistidos em user_preferences. */
export interface AppleHealthPrefs {
  id: string
  /** Sempre false: a conexão real só existirá com o app iOS. */
  connected: boolean
  /** "AAAA-MM-DD HH:MM" da última sincronização bem-sucedida; '' = nunca. */
  lastSync: string
  /** Autorização do paciente para compartilhar indicadores com a equipe. */
  shareAuthorized: boolean
  /** Data/hora em que o paciente autorizou (ou revogou); '' = nunca. */
  authorizedAt: string
}

/** Carrega os campos Apple Saúde das preferências do usuário (ou null). */
export async function loadApplePrefs(): Promise<AppleHealthPrefs | null> {
  if (!pb.authStore.model?.id) return null
  const rows = await pb
    .collection('user_preferences')
    .getList(1, 1, { filter: `user = "${pb.authStore.model.id}"` })
  const row: any = rows.items[0]
  if (!row) return null
  return {
    id: row.id,
    connected: row.apple_health_connected === true,
    lastSync: row.apple_health_last_sync || '',
    shareAuthorized: row.apple_health_share_authorized === true,
    authorizedAt: row.apple_health_authorized_at || '',
  }
}
