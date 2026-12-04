/// <reference lib="dom" />
import pb from '@/lib/pocketbase/client'

/**
 * Importação da exportação do Apple Saúde (Apple Health Export.xml) — /sources.
 *
 * O iPhone gera "Exportar todos os dados de saúde" → export.zip (que contém
 * export.xml + workouts). O backend JSVM do PocketBase NÃO tem descompactador
 * nativo, então:
 *  - export.xml (ou .xml renomeado): aceito e processado AQUI no navegador,
 *    com leitura STREAMING (File.slice + Blob.text, 5 MB por vez) e detecção
 *    de <Record> por regex — o arquivo pode ter centenas de MB sem estourar
 *    memória nem travar a request do backend;
 *  - .zip: recusado com mensagem clara pedindo o export.xml.
 *
 * Os registros (<Record type="HKQuantityTypeIdentifierSteps" ... value="..." />)
 * são agregados por (categoria, dia) e enviados em lotes para o hook
 * apple_health_import.js (POST /backend/v1/health/apple/import), que faz
 * upsert por (usuário, categoria, dia) — a MESMA regra dos endpoints de
 * passos/calorias (apple_health.js): reenviar o mesmo dia ATUALIZA, nunca
 * duplica.
 */

const BACKEND_IMPORT = '/backend/v1/health/apple/import'

/**
 * Tamanho máximo aceito (export.xml completo costuma ficar entre 10 MB e 2 GB).
 * A leitura é EM STREAMING (File.slice + Blob.text, 5 MB por vez) — o arquivo
 * NUNCA é carregado inteiro na memória, então o teto protege apenas contra
 * abusos absurdos; 250 MB recusava export.xml reais de quem usa o Saúde há anos.
 */
export const MAX_APPLE_EXPORT_BYTES = 2 * 1024 * 1024 * 1024 // 2 GB

/** Tamanho do bloco de leitura em streaming (5 MB). */
const SLICE_SIZE = 5 * 1024 * 1024

/** Registros por lote enviado ao backend. */
const BATCH_ENTRIES = 150

export type AppleImportCategory =
  | 'passos'
  | 'calorias'
  | 'distancia'
  | 'peso'
  | 'fc'
  | 'fc_repouso'
  | 'freq_respiratoria'
  | 'vo2max'
  | 'temperatura'
  | 'saturacao'
  | 'hrv'
  | 'atividade'
  | 'estresse'
  | 'body_battery'
  | 'sleep_score'
  | 'sono_horas'

/** Métricas agregadas por MÉDIA dentro do dia (as demais são SOMA, ex. passos). */
const AVERAGED: AppleImportCategory[] = [
  'peso',
  'fc',
  'fc_repouso',
  'freq_respiratoria',
  'vo2max',
  'temperatura',
  'saturacao',
  'hrv',
  'estresse',
  'body_battery',
  'sleep_score',
  'sono_horas',
]

/** Tipos HK do HealthKit → categoria do app. */
const HK_TYPE_MAP: Array<[string, AppleImportCategory]> = [
  ['HKQuantityTypeIdentifierStepCount', 'passos'],
  ['HKQuantityTypeIdentifierActiveEnergyBurned', 'calorias'],
  ['HKQuantityTypeIdentifierDistanceWalkingRunning', 'distancia'],
  ['HKQuantityTypeIdentifierBodyMass', 'peso'],
  ['HKQuantityTypeIdentifierHeartRate', 'fc'],
  ['HKQuantityTypeIdentifierRestingHeartRate', 'fc_repouso'],
  ['HKQuantityTypeIdentifierRespiratoryRate', 'freq_respiratoria'],
  ['HKQuantityTypeIdentifierVO2Max', 'vo2max'],
  ['HKQuantityTypeIdentifierBodyTemperature', 'temperatura'],
  ['HKQuantityTypeIdentifierOxygenSaturation', 'saturacao'],
  ['HKQuantityTypeIdentifierHeartRateVariabilitySDNN', 'hrv'],
]

const UNIT_BY_CATEGORY: Record<AppleImportCategory, string> = {
  passos: 'passos',
  calorias: 'kcal',
  distancia: 'km',
  peso: 'kg',
  fc: 'bpm',
  fc_repouso: 'bpm',
  freq_respiratoria: 'irpm',
  vo2max: 'ml/kg/min',
  temperatura: '°C',
  saturacao: '%',
  hrv: 'ms',
  atividade: 'min',
  estresse: 'pts',
  body_battery: 'pts',
  sleep_score: 'score',
  sono_horas: 'h',
}

/**
 * Detecta se o arquivo é candidato a export do Apple Saúde (xml ou zip).
 * CSV fica FORA de propósito: o Garmin Connect também nomeia os exports
 * "export_*.csv" — se cair aqui, o CSV iria para o fluxo Apple e viria o erro
 * "nenhum dado de saúde reconhecido". CSV segue o fluxo de importação comum.
 */
export function looksLikeAppleHealthExport(file: File): boolean {
  const n = file.name.toLowerCase()
  // Todo CSV segue fluxo próprio (Garmin/atividades ou exames) — nunca o
  // fluxo Apple, que só aceita XML (o ZIP do Apple Saúde precisa ser aberto).
  if (n.endsWith('.csv')) return false
  return n.endsWith('.xml') || n.endsWith('.zip') || n.startsWith('export')
}

/** Motivo (pt-BR) pelo qual o arquivo NÃO pode ser importado — null se pode. */
export function appleExportRejection(file: File): string | null {
  const n = file.name.toLowerCase()
  const isZip = n.endsWith('.zip') || file.type === 'application/zip'
  const isXml = n.endsWith('.xml')

  if (isZip) {
    return (
      'O Apple Saúde exporta um ZIP (export.zip) que contém o arquivo export.xml dentro. ' +
      'Este app lê o XML diretamente: abra o ZIP no seu computador/celular e envie aqui apenas o arquivo export.xml.'
    )
  }
  if (!isXml) return null // não é candidato: segue o fluxo normal de exames
  if (file.size === 0) {
    return 'O arquivo XML está vazio (0 bytes). Exporte novamente em Saúde → compartilhar dados de saúde.'
  }
  if (file.size > MAX_APPLE_EXPORT_BYTES) {
    // teto com Math.ceil: um arquivo de 250,4 MB não pode aparecer como "250 MB"
    // abaixo de um limite de "250 MB" — o número exibido tem que explicar a recusa.
    const mb = Math.round(MAX_APPLE_EXPORT_BYTES / (1024 * 1024))
    const fileMb = Math.ceil(file.size / (1024 * 1024))
    return (
      `O arquivo tem ${fileMb.toLocaleString('pt-BR')} MB e o limite para importação é ${mb.toLocaleString('pt-BR')} MB (2 GB). ` +
      'Exporte um período menor de dados no app Saúde (Saúde → compartilhar → escolher período) e tente novamente.'
    )
  }
  return null
}

export interface AppleDailyEntry {
  category: AppleImportCategory
  date: string // "AAAA-MM-DD"
  value: number
  unit: string
  samples: number
}

export interface AppleImportProgress {
  phase: 'reading' | 'aggregating' | 'uploading' | 'done'
  bytesRead: number
  totalBytes: number
  recordsFound: number
  daysAggregated: number
  uploaded: number
}

export interface AppleImportResult {
  ok: boolean
  created: number
  updated: number
  per_category: Record<string, number>
  skipped: Record<string, number>
  /** Tipos HK encontrados no export que o app não mapeia (informativo). */
  unmapped_types: Record<string, number>
  recordsFound: number
}

/**
 * Dia local "AAAA-MM-DD" a partir de "2026-12-02 14:35:22 -0300" (HealthKit).
 * O export usa a data LOCAL do aparelho — pegamos a parte da data diretamente.
 */
function dayOf(healthkitDate: string): string {
  return healthkitDate.slice(0, 10)
}

/** Converte a duração do <Workout> (durationUnit: 's' | 'min' | 'h') em minutos. */
function workoutDurationToMinutes(raw: string, unit: string): number {
  const v = parseFloat(raw.replace(',', '.'))
  if (!isFinite(v) || v <= 0) return NaN
  if (unit === 's') return v / 60
  if (unit === 'h') return v * 60
  return v // 'min' ou vazio
}

/** Fator para km por unidade de distância do HealthKit. */
const DIST_UNIT_TO_KM: Record<string, number> = {
  km: 1,
  mi: 1.609344,
  m: 0.001,
  ft: 0.0003048,
  yd: 0.0009144,
}

function accumAdd(
  accum: Map<string, { sum: number; count: number; unit: string }>,
  category: AppleImportCategory,
  day: string,
  value: number,
  unit: string,
) {
  const key = `${category}|${day}`
  const cur = accum.get(key) || { sum: 0, count: 0, unit }
  cur.sum += value
  cur.count++
  if (unit) cur.unit = unit
  accum.set(key, cur)
}

/**
 * Extrai TREINOS <Workout> de um bloco de texto via regex (sem DOM — streaming).
 * O HealthKit grava cada treino como <Workout workoutActivityType="..." duration="..."
 * durationUnit="..." totalEnergyBurned="..." totalDistance="..." startDate="...">,
 * com filhos (<WorkoutEvent>, <WorkoutStatistics>, <WorkoutRoute>) — a regex casa
 * apenas a TAG DE ABERTURA (<Workout seguido de espaço; nunca casa
 * <WorkoutEvent>/<WorkoutStatistics> nem o </Workout> de fechamento).
 * O '>' é OBRIGATÓRIO no padrão: com fechamento opcional, o lazy [^>]*?
 * casaria "<Workout " vazio e os atributos nunca seriam capturados.
 * Cada treino alimenta: 'atividade' (minutos), 'calorias' e 'distancia' do dia.
 */
function extractWorkoutsFromChunk(
  chunk: string,
  accum: Map<string, { sum: number; count: number; unit: string }>,
): number {
  let found = 0
  const re = /<Workout\s+([^>]*?)>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(chunk)) !== null) {
    const attrs = m[1]
    const dateM = /\bstartDate="([^"]*)"/.exec(attrs)
    if (!dateM) continue
    const day = dayOf(dateM[1])
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue

    const durM = /\bduration="([^"]*)"/.exec(attrs)
    if (durM) {
      const durUnit = /\bdurationUnit="([^"]*)"/.exec(attrs)?.[1] || 'min'
      const mins = workoutDurationToMinutes(durM[1], durUnit)
      if (isFinite(mins) && mins > 0 && mins <= 24 * 60) {
        accumAdd(accum, 'atividade', day, mins, 'min')
        found++
      }
    }
    const calM = /\btotalEnergyBurned="([^"]*)"/.exec(attrs)
    if (calM) {
      const kcal = parseFloat(calM[1].replace(',', '.'))
      if (isFinite(kcal) && kcal > 0 && kcal <= 20000) {
        accumAdd(accum, 'calorias', day, kcal, 'kcal')
        found++
      }
    }
    const distM = /\btotalDistance="([^"]*)"/.exec(attrs)
    if (distM) {
      const rawDist = parseFloat(distM[1].replace(',', '.'))
      const distUnit = /\btotalDistanceUnit="([^"]*)"/.exec(attrs)?.[1] || 'km'
      const km = rawDist * (DIST_UNIT_TO_KM[distUnit] || NaN)
      if (isFinite(km) && km > 0 && km <= 1000) {
        accumAdd(accum, 'distancia', day, km, 'km')
        found++
      }
    }
  }
  return found
}

/**
 * Extrai registros de um bloco de texto via regex (sem DOM — streaming).
 * No export do Apple Saúde cada <Record ... /> vem numa única linha.
 */
function extractRecordsFromChunk(
  chunk: string,
  accum: Map<string, { sum: number; count: number; unit: string }>,
  unmapped: Map<string, number>,
): number {
  let found = 0
  const re = /<Record\s+([^>]*?)\/>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(chunk)) !== null) {
    const attrs = m[1]
    const typeM = /type="([^"]+)"/.exec(attrs)
    const valueM = /\bvalue="([^"]*)"/.exec(attrs)
    const dateM = /\bstartDate="([^"]*)"/.exec(attrs)
    if (!typeM || !valueM || !dateM) continue
    found++

    const hkType = typeM[1]
    let mapped: AppleImportCategory | null = null
    for (const [t, cat] of HK_TYPE_MAP) {
      if (t === hkType) {
        mapped = cat
        break
      }
    }
    if (!mapped) {
      unmapped.set(hkType, (unmapped.get(hkType) || 0) + 1)
      continue
    }

    const value = parseFloat(valueM[1].replace(',', '.'))
    if (!isFinite(value) || value < 0) continue
    const day = dayOf(dateM[1])
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue

    const unit = /\bunit="([^"]*)"/.exec(attrs)?.[1] || ''
    accumAdd(accum, mapped, day, value, unit)
  }
  return found
}

/**
 * Lê o arquivo XML em STREAMING (File.slice + Blob.text, 5 MB por vez),
 * agrega cada <Record> por (categoria, dia) e devolve os resumos diários.
 * Suporta arquivos de centenas de MB sem carregar tudo na memória.
 */
export async function parseAppleHealthExport(
  file: File,
  onProgress?: (p: AppleImportProgress) => void,
): Promise<{ entries: AppleDailyEntry[]; unmapped: Record<string, number>; recordsFound: number }> {
  const accum = new Map<string, { sum: number; count: number; unit: string }>()
  const unmapped = new Map<string, number>()
  let recordsFound = 0
  let bytesRead = 0
  let carry = ''

  // value= e startDate= podem ser cortados no limite do slice: o rabo (última
  // parte sem ">" que feche a tag) é carregado para o próximo bloco.
  while (bytesRead < file.size) {
    const slice = file.slice(bytesRead, Math.min(bytesRead + SLICE_SIZE, file.size))
    const text = await slice.text()
    bytesRead += slice.size
    const data = carry + text
    const lastGt = data.lastIndexOf('>')
    const safe = lastGt >= 0 ? data.slice(0, lastGt + 1) : ''
    // A tag de abertura <Workout ...> termina no primeiro '>' depois dos
    // atributos: como o corte é no ÚLTIMO '>', ela está sempre inteira em safe
    // (atributos do HealthKit nunca contêm '>').
    carry = lastGt >= 0 ? data.slice(lastGt + 1) : data
    recordsFound += extractRecordsFromChunk(safe, accum, unmapped)
    recordsFound += extractWorkoutsFromChunk(safe, accum)
    onProgress?.({
      phase: 'reading',
      bytesRead,
      totalBytes: file.size,
      recordsFound,
      daysAggregated: accum.size,
      uploaded: 0,
    })
  }
  if (carry) {
    recordsFound += extractRecordsFromChunk(carry, accum, unmapped)
    recordsFound += extractWorkoutsFromChunk(carry, accum)
  }

  const entries: AppleDailyEntry[] = []
  for (const [key, agg] of accum) {
    const [category, date] = key.split('|')
    const cat = category as AppleImportCategory
    const aggValue = AVERAGED.includes(cat) ? agg.sum / agg.count : agg.sum
    entries.push({
      category: cat,
      date,
      value: Math.round(aggValue * 100) / 100,
      unit: UNIT_BY_CATEGORY[cat] || agg.unit,
      samples: agg.count,
    })
  }
  entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))

  const unmappedObj: Record<string, number> = {}
  for (const [t, c] of unmapped) unmappedObj[t] = c

  onProgress?.({
    phase: 'aggregating',
    bytesRead: file.size,
    totalBytes: file.size,
    recordsFound,
    daysAggregated: entries.length,
    uploaded: 0,
  })

  return { entries, unmapped: unmappedObj, recordsFound }
}

/** Envia os resumos diários em lotes ao hook de importação (upsert por dia). */
export async function uploadAppleHealthEntries(
  entries: AppleDailyEntry[],
  onProgress?: (p: AppleImportProgress) => void,
  source?: 'apple_xml' | 'garmin_csv',
): Promise<{
  created: number
  updated: number
  per_category: Record<string, number>
  skipped: Record<string, number>
}> {
  let created = 0
  let updated = 0
  const perCategory: Record<string, number> = {}
  const skipped: Record<string, number> = {}
  let uploaded = 0

  for (let i = 0; i < entries.length; i += BATCH_ENTRIES) {
    const batch = entries.slice(i, i + BATCH_ENTRIES)
    const res: any = await pb.send(BACKEND_IMPORT, {
      method: 'POST',
      body: JSON.stringify(source ? { entries: batch, source } : { entries: batch }),
    })
    created += res?.created || 0
    updated += res?.updated || 0
    for (const [k, v] of Object.entries(res?.per_category || {})) {
      perCategory[k] = (perCategory[k] || 0) + Number(v || 0)
    }
    for (const [k, v] of Object.entries(res?.skipped || {})) {
      skipped[k] = (skipped[k] || 0) + Number(v || 0)
    }
    uploaded += batch.length
    onProgress?.({
      phase: 'uploading',
      bytesRead: 0,
      totalBytes: 0,
      recordsFound: 0,
      daysAggregated: entries.length,
      uploaded,
    })
  }

  onProgress?.({
    phase: 'done',
    bytesRead: 0,
    totalBytes: 0,
    recordsFound: 0,
    daysAggregated: entries.length,
    uploaded,
  })

  return { created, updated, per_category: perCategory, skipped }
}
