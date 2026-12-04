import pb from '@/lib/pocketbase/client'
import type { AppleDailyEntry } from './appleHealthImport'
import { uploadAppleHealthEntries } from './appleHealthImport'

/**
 * Importação dos CSVs do Garmin Connect — /sources.
 *
 * O Garmin Connect exporta CSVs com cabeçalhos em pt-BR ou inglês. Dois tipos:
 *
 * 1) Relatório de ATIVIDADES ("Atividades.csv", "month.csv", export_*.csv…):
 *      Atividade,Data,Título,Distância,Calorias,Tempo,Freq. Cardíaca Média,...
 *    Cada LINHA é um treino:
 *      - Tempo (duração)      → categoria 'atividade' (min, SOMA do dia)
 *      - Calorias             → 'calorias' (kcal, SOMA)
 *      - Distância            → 'distancia' (km, SOMA)
 *      - Freq. Cardíaca Média → 'fc' (bpm, MÉDIA do dia)
 *      - HRV / VFC (quando presente) → 'hrv' (ms, MÉDIA)
 *
 * 2) Relatório de BEM-ESTAR ("Passos semanais.csv", CSV de bem-estar com
 *    colunas Data, Passos, FC em repouso, HRV, Saturação...): cada LINHA é um
 *    DIA — colunas mapeadas direto (passos, fc_repouso, hrv, saturacao,
 *    estresse, sono_horas...).
 *
 * O upload reutiliza o endpoint do Apple (upsert por usuário+categoria+dia).
 * Entradas SEM data (resumo mensal, "Jan 2026,Corrida,16") seguem pelo MESMO
 * endpoint, no ramo "categoria conhecida e sem data" do apple_health_import.js:
 * viram profile_biomarkers validation_status='pending' — o card de pendências
 * de /sources deixa o usuário escolher o destino, em vez de cair em "Outros
 * Marcadores" ou virar exame aguardando revisão.
 */

/** Cabeçalho do CSV de ATIVIDADES (linha é um treino). */
export function looksLikeGarminActivitiesCsv(headerLine: string): boolean {
  const h = headerLine.toLowerCase()
  const hasDate = /(^|[;,"'])\s*(data|date)\s*($|[;,"'])/.test(h)
  const hasActivity = /(^|[;,"'])\s*(atividade|activity)\s*($|[;,"'])/.test(h)
  return hasDate && hasActivity
}

/** Cabeçalho do CSV de RESUMO por período (ex.: "Tipo de atividade,Valor" com
 * linhas "Jan 2026,Corrida,16"): tem coluna de tipo de atividade mas NÃO tem
 * coluna de data — o valor não mapeia direto para um dia, então vira pendência
 * de direcionamento em Sources (nunca cai no fluxo de exames/IA). */
export function looksLikeGarminSummaryCsv(headerLine: string): boolean {
  const h = headerLine.toLowerCase()
  const hasDate = /(^|[;,"'])\s*(data|date)\s*($|[;,"'])/.test(h)
  const hasActivityType =
    /tipo de atividade|activity type/.test(h) ||
    /(^|[;,"'])\s*(atividade|activity)\s*($|[;,"'])/.test(h)
  return hasActivityType && !hasDate
}

/** Cabeçalho do CSV de BEM-ESTAR (linha é um dia): Passos/FC repouso/HRV... */
export function looksLikeGarminWellnessCsv(headerLine: string): boolean {
  const h = headerLine.toLowerCase()
  const hasDate = /(^|[;,"'])\s*(data|date)\s*($|[;,"'])/.test(h)
  const wellnessCol =
    /passos|steps/.test(h) ||
    /fc em repouso|resting heart|repouso/.test(h) ||
    /\bhrv\b|\bvfc\b/.test(h) ||
    /saturação|saturacao|spo2|oxigen/.test(h)
  return hasDate && wellnessCol
}

/** Detecta pelo CONTEÚDO (lê só os primeiros KB) — o nome do arquivo varia. */
export async function looksLikeGarminCsv(file: File): Promise<boolean> {
  if (!file.name.toLowerCase().endsWith('.csv')) return false
  const head = await file.slice(0, 64 * 1024).text()
  const firstLines = head.split(/\r?\n/).slice(0, 5)
  return firstLines.some(
    (l) =>
      looksLikeGarminActivitiesCsv(l) ||
      looksLikeGarminWellnessCsv(l) ||
      looksLikeGarminSummaryCsv(l),
  )
}

/** Limite do CSV lido inteiro na memória (o textImportSizeRejection geral é 150MB). */
export const GARMIN_CSV_MAX_BYTES = 150 * 1024 * 1024

/** Motivo (pt-BR) pelo qual o CSV do Garmin não pode ser importado — null se pode. */
export function garminCsvRejection(file: File): string | null {
  const mb = Math.round(GARMIN_CSV_MAX_BYTES / (1024 * 1024))
  const fileMb = Math.ceil(file.size / (1024 * 1024))
  if (file.size > GARMIN_CSV_MAX_BYTES) {
    return `O arquivo tem ${fileMb.toLocaleString('pt-BR')} MB e o limite para importação de CSV é ${mb} MB. Exporte um período menor no Garmin Connect e tente novamente.`
  }
  return null
}

/** Divide uma linha CSV respeitando aspas duplas (títulos contêm vírgula). */
function splitCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"'
        i++
      } else inQuotes = !inQuotes
    } else if ((ch === ',' || ch === ';') && !inQuotes) {
      out.push(cur.trim())
      cur = ''
    } else cur += ch
  }
  out.push(cur.trim())
  return out
}

/** "1:05:03" | "05:03" | "63" (min) → minutos. */
function durationToMinutes(raw: string): number {
  const v = raw.trim()
  if (!v) return NaN
  if (v.includes(':')) {
    const parts = v.split(':').map((p) => parseFloat(p) || 0)
    if (parts.length === 3) return parts[0] * 60 + parts[1] + parts[2] / 60
    if (parts.length === 2) return parts[0] + parts[1] / 60
  }
  const n = parseFloat(v.replace(',', '.'))
  return isFinite(n) ? n : NaN
}

function numPt(raw: string): number {
  const n = parseFloat(String(raw).replace(/\s/g, '').replace(/\./g, '').replace(',', '.'))
  return isFinite(n) ? n : NaN
}

/** "29/11/2026" | "2026-11-29" | "Sat, 29/11/2026" → "2026-11-29". */
function dateToDay(raw: string): string | null {
  const s = raw.trim().replace(/^[A-Za-zÀ-ú]+,\s*/, '')
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s)
  if (m) {
    const d = Number(m[1])
    const mo = Number(m[2])
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31)
      return `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    return null
  }
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  return null
}

/** "Jan 2026" | "Janeiro/2026" | "2026-01" → primeiro dia do mês ("2026-01-01"). */
const MONTH_START: Record<string, string> = {
  jan: '01',
  january: '01',
  janeiro: '01',
  fev: '02',
  february: '02',
  fevereiro: '02',
  mar: '03',
  march: '03',
  marco: '03',
  março: '03',
  abr: '04',
  april: '04',
  abril: '04',
  mai: '05',
  may: '05',
  maio: '05',
  jun: '06',
  june: '06',
  junho: '06',
  jul: '07',
  july: '07',
  julho: '07',
  ago: '08',
  aug: '08',
  august: '08',
  agosto: '08',
  set: '09',
  sep: '09',
  september: '09',
  setembro: '09',
  out: '10',
  oct: '10',
  october: '10',
  outubro: '10',
  nov: '11',
  november: '11',
  novembro: '11',
  dez: '12',
  dec: '12',
  december: '12',
  dezembro: '12',
}

export function periodStartDay(period: string): string {
  const s = (period || '').trim()
  let m = /([A-Za-zÀ-ú]+)[\s/.-]+(\d{4})/.exec(s)
  if (m) {
    const mo = MONTH_START[m[1].toLowerCase()]
    if (mo) return `${m[2]}-${mo}-01`
  }
  m = /^(\d{4})[-/](\d{1,2})$/.exec(s)
  if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-01`
  return ''
}

interface Acc {
  sum: number
  count: number
}
const bump = (map: Map<string, Acc>, cat: string, day: string, v: number) => {
  const key = `${cat}|${day}`
  const cur = map.get(key) || { sum: 0, count: 0 }
  cur.sum += v
  cur.count++
  map.set(key, cur)
}

/** Tolerância por coluna: intervalos plausíveis evitam lixo (ex. título parseado). */
const RANGES: Record<string, [number, number]> = {
  atividade: [0.1, 24 * 60],
  calorias: [1, 20000],
  distancia: [0.01, 1000],
  fc: [20, 250],
  fc_repouso: [20, 130],
  hrv: [1, 500],
  saturacao: [50, 100],
  freq_respiratoria: [4, 45],
  passos: [0, 200000],
  estresse: [0, 100],
  body_battery: [0, 100],
  sleep_score: [0, 100],
  sono_horas: [0, 24],
  peso: [20, 400],
  vo2max: [5, 100],
  temperatura: [30, 45],
}

/** Valor extraído de um CSV sem destino conhecido — vira pendência de
 * direcionamento em Sources (o usuário escolhe a categoria de destino). */
export interface GarminUnmappedItem {
  id: string
  filename: string
  activity: string
  period: string
  value: number
  raw: string
  defaultDate: string
}

export interface GarminImportResult {
  ok: boolean
  created: number
  updated: number
  per_category: Record<string, number>
  rows: number
  days: number
  /** Entradas sem data gravadas como pendências de direcionamento em /sources. */
  pending: number
  unmapped: GarminUnmappedItem[]
}

/** Lê o CSV inteiro, agrega por (categoria, dia) e envia ao backend. */
export async function parseAndUploadGarminCsv(
  file: File,
  onProgress?: (msg: string) => void,
): Promise<GarminImportResult> {
  const text = await file.text()
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0)

  // Cabeçalho: primeira linha com colunas reconhecíveis de um dos dois tipos.
  let headerIdx = -1
  let isActivities = false
  let isSummary = false
  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    if (looksLikeGarminActivitiesCsv(lines[i])) {
      headerIdx = i
      isActivities = true
      break
    }
    if (looksLikeGarminWellnessCsv(lines[i])) {
      headerIdx = i
      break
    }
    if (looksLikeGarminSummaryCsv(lines[i])) {
      headerIdx = i
      isSummary = true
      break
    }
  }
  if (headerIdx < 0) {
    throw new Error(
      'Este CSV não parece ser um relatório do Garmin Connect (sem colunas de Data com Passos, FC em repouso, HRV, Saturação ou Atividade).',
    )
  }
  const headers = splitCsvLine(lines[headerIdx])
  const findCol = (...names: RegExp[]): number => {
    for (const re of names) {
      const idx = headers.findIndex((h) => re.test(h.toLowerCase()))
      if (idx >= 0) return idx
    }
    return -1
  }
  const colDate = findCol(/^data$/, /^date$/, /data/, /date/)

  const sums = new Map<string, Acc>()
  const avgs = new Map<string, Acc>()
  let rows = 0
  let parsed = 0
  const unmapped: GarminUnmappedItem[] = []

  // Seta (categoria, unidade, é-média) para cada coluna reconhecida.
  const COL_MAP: Array<[RegExp, string, string, boolean]> = [
    [/tempo|time moved|duração|duracao/, 'atividade', 'min', false],
    [/calorias|calories/, 'calorias', 'kcal', false],
    [/distância|distancia|distance/, 'distancia', 'km', false],
    [/fc em repouso|repouso|resting heart/, 'fc_repouso', 'bpm', true],
    [/média.*card|freq.*média|avg.*hr|heart.*avg|fc média|heart rate/, 'fc', 'bpm', true],
    [/hrv|vfc/, 'hrv', 'ms', true],
    [/saturação|saturacao|spo2|oxigen/, 'saturacao', '%', true],
    [/freq.*resp|respiratory/, 'freq_respiratoria', 'irpm', true],
    [/passos|steps/, 'passos', 'passos', false],
    [/estresse|stress/, 'estresse', 'pts', true],
    [/body battery|bateria/, 'body_battery', 'pts', true],
    [/sono|sleep/, 'sono_horas', 'h', true],
    [/peso|weight/, 'peso', 'kg', true],
    [/vo2/, 'vo2max', 'ml/kg/min', true],
    [/temperatura|temperature/, 'temperatura', '°C', true],
  ]

  const target = (avg: boolean) => (avg ? avgs : sums)
  const addVal = (cat: string, avg: boolean, unit: string, day: string, v: number) => {
    const range = RANGES[cat]
    if (range && (!isFinite(v) || v < range[0] || v > range[1])) return
    bump(target(avg), cat, day, v)
    parsed++
  }

  if (isSummary) {
    // Resumo por período (ex.: "Jan 2026,Corrida,16"): sem coluna de data —
    // cada linha vira pendência de direcionamento (destino escolhido em Sources).
    const colAct = findCol(/tipo de atividade|activity type/, /atividade|activity/)
    const colPeriod = headers.findIndex((h) => /m[eê]s|month|per[ií]odo|period/i.test(h))
    for (let i = headerIdx + 1; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i])
      if (cols.length < 2) continue
      const activity = (colAct >= 0 ? cols[colAct] : '') || ''
      const period = (colPeriod >= 0 ? cols[colPeriod] : '') || ''
      const rawVal = cols.find(
        (c, ix) => ix !== colAct && ix !== colPeriod && c && isFinite(numPt(c)),
      )
      const value = numPt(rawVal || '')
      if (!isFinite(value)) continue
      rows++
      unmapped.push({
        id: `um-${i}-${Math.random().toString(36).slice(2, 8)}`,
        filename: file.name,
        activity,
        period,
        value,
        raw: lines[i],
        defaultDate: periodStartDay(period),
      })
    }
  } else if (isActivities) {
    const colTime = findCol(/tempo|duración|duracao|duration/)
    const colDist = findCol(/distância|distancia|distance/)
    const colCal = findCol(/calorias|calories/)
    const colHr = findCol(/média.*card|freq.*média|avg.*hr|heart.*avg|fc média|heart rate/)
    const colHrv = findCol(/hrv|vfc/)
    for (let i = headerIdx + 1; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i])
      if (cols.length < 2) continue
      const day = colDate >= 0 ? dateToDay(cols[colDate]) : null
      if (!day) {
        // Linha de treino sem data interpretável: pendência de direcionamento.
        const rawVal = cols.find((c, ix) => ix !== colDate && c && isFinite(numPt(c)))
        if (rawVal) {
          const colAct = headers.findIndex((h) => /atividade|activity/i.test(h))
          unmapped.push({
            id: `um-${i}-${Math.random().toString(36).slice(2, 8)}`,
            filename: file.name,
            activity: colAct >= 0 ? cols[colAct] || '' : '',
            period: cols[colDate >= 0 ? colDate : 0] || '',
            value: numPt(rawVal),
            raw: lines[i],
            defaultDate: '',
          })
        }
        continue
      }
      rows++
      if (colTime >= 0) addVal('atividade', false, 'min', day, durationToMinutes(cols[colTime]))
      if (colCal >= 0) addVal('calorias', false, 'kcal', day, numPt(cols[colCal]))
      if (colDist >= 0) addVal('distancia', false, 'km', day, numPt(cols[colDist]))
      if (colHr >= 0) addVal('fc', true, 'bpm', day, numPt(cols[colHr]))
      if (colHrv >= 0) addVal('hrv', true, 'ms', day, numPt(cols[colHrv]))
    }
  } else {
    // CSV de bem-estar: cada linha é um dia, colunas mapeadas direto.
    const colSpecs = COL_MAP.map(([re, cat, unit, avg]) => ({
      cat,
      unit,
      avg,
      idx: findCol(re),
    })).filter((c) => c.idx >= 0)
    for (let i = headerIdx + 1; i < lines.length; i++) {
      const cols = splitCsvLine(lines[i])
      if (cols.length < 2) continue
      const day = colDate >= 0 ? dateToDay(cols[colDate]) : null
      if (!day) {
        // Linha de bem-estar sem data interpretável: pendência de direcionamento.
        const rawVal = cols.find((c, ix) => ix !== colDate && c && isFinite(numPt(c)))
        if (rawVal) {
          unmapped.push({
            id: `um-${i}-${Math.random().toString(36).slice(2, 8)}`,
            filename: file.name,
            activity: '',
            period: cols[colDate >= 0 ? colDate : 0] || '',
            value: numPt(rawVal),
            raw: lines[i],
            defaultDate: '',
          })
        }
        continue
      }
      rows++
      for (const spec of colSpecs) {
        if (spec.cat === 'atividade') continue // só existe no CSV de atividades
        addVal(spec.cat, spec.avg, spec.unit, day, numPt(cols[spec.idx]))
      }
    }
  }

  if (parsed === 0 && unmapped.length === 0) {
    throw new Error(
      'O CSV foi lido, mas nenhuma linha com valores reconhecíveis pôde ser usada. Verifique se é um relatório do Garmin Connect (Passos, FC em repouso, HRV, Saturação, Sono, Estresse, Calorias, Distância, Tempo...).',
    )
  }

  const UNIT: Record<string, string> = {
    atividade: 'min',
    calorias: 'kcal',
    distancia: 'km',
    fc: 'bpm',
    fc_repouso: 'bpm',
    hrv: 'ms',
    saturacao: '%',
    freq_respiratoria: 'irpm',
    passos: 'passos',
    estresse: 'pts',
    body_battery: 'pts',
    sleep_score: 'score',
    sono_horas: 'h',
    peso: 'kg',
    vo2max: 'ml/kg/min',
    temperatura: '°C',
  }
  const AVG_CATS = new Set([
    'fc',
    'fc_repouso',
    'hrv',
    'saturacao',
    'freq_respiratoria',
    'estresse',
    'body_battery',
    'sono_horas',
    'peso',
    'vo2max',
    'temperatura',
  ])
  const entries: AppleDailyEntry[] = []
  const pushAgg = (map: Map<string, Acc>) => {
    for (const [key, agg] of map) {
      const [category, date] = key.split('|')
      const value = AVG_CATS.has(category) ? agg.sum / agg.count : agg.sum
      entries.push({
        category: category as AppleDailyEntry['category'],
        date,
        value: Math.round(value * 100) / 100,
        unit: UNIT[category] || '',
        samples: agg.count,
      })
    }
  }
  pushAgg(sums)
  pushAgg(avgs)
  entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))

  let res = { created: 0, updated: 0, per_category: {} as Record<string, number> }
  if (entries.length > 0) {
    onProgress?.(`Enviando ${entries.length} resumos diários do Garmin...`)
    res = await uploadAppleHealthEntries(entries, undefined, 'garmin_csv')
  }

  // Ponte para o card de pendências: entradas sem data (resumo mensal) vão ao
  // MESMO endpoint do Apple — o ramo "sem data" do hook grava cada valor como
  // profile_biomarker pendente (validation_status='pending', sem date), que o
  // card de /sources lista para o usuário direcionar. Categoria 'atividade' é
  // só a ESTIMATIVA de roteamento: o destino final é escolhido em /sources.
  let pending = 0
  if (unmapped.length > 0) {
    onProgress?.(`Enviando ${unmapped.length} valor(es) sem data para direcionamento em Fontes...`)
    const pendEntries = unmapped.map((u) => ({
      category: 'atividade',
      name: u.activity || 'Valor sem data (Garmin)',
      value: u.value,
      unit: 'vezes',
      label:
        'Garmin Connect' +
        (u.activity ? `: ${u.activity}` : '') +
        (u.period ? ` — ${u.period}` : '') +
        ` (${u.filename})`,
    }))
    const PEND_BATCH = 150
    for (let i = 0; i < pendEntries.length; i += PEND_BATCH) {
      const batch = pendEntries.slice(i, i + PEND_BATCH)
      const pendRes: any = await pb.send('/backend/v1/health/apple/import', {
        method: 'POST',
        body: JSON.stringify({ entries: batch, source: 'garmin_csv' }),
      })
      pending += Number(pendRes?.pending || 0)
    }
  }
  return {
    ok: true,
    created: res.created,
    updated: res.updated,
    per_category: res.per_category,
    rows,
    days: entries.length,
    pending,
    unmapped,
  }
}
