import pb from '@/lib/pocketbase/client'
import { medicalService, mapExamForArchive } from '@/services/medical'
import type { Exam } from '@/types'

/**
 * Passo 1 do novo fluxo de exames — "Guardar e ver exames".
 *
 * Serviço puro do módulo de arquivo de exames: criar (arquivo OU link +
 * descrição), listar e excluir. O arquivo original é IMUTÁVEL depois do envio
 * (a regra update da coleção exams rejeita qualquer payload com `file`) —
 * nova versão = novo registro; aqui não existe "substituir arquivo".
 */

/** Tipos de arquivo aceitos: PDF, qualquer imagem e Word (.doc/.docx). */
export const EXAM_ARCHIVE_ACCEPT =
  'application/pdf,image/*,.pdf,.png,.jpg,.jpeg,.webp,.heic,.heif,.doc,.docx'

export function isWordFile(fileName: string, mime?: string): boolean {
  if (
    mime === 'application/msword' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  )
    return true
  return /\.(docx?|docm|dotx?)$/i.test(fileName || '')
}

export function isImageFile(fileName: string, mime?: string): boolean {
  if (mime?.startsWith('image/')) return true
  return /\.(png|jpe?g|webp|gif|bmp|heic|heif|avif|svg)$/i.test(fileName || '')
}

export function isPdfFile(fileName: string, mime?: string): boolean {
  if (mime === 'application/pdf') return true
  return /\.pdf$/i.test(fileName || '')
}

export type ExamFileKind = 'pdf' | 'image' | 'word' | 'other'

export function fileKindOf(exam: {
  file?: string
  title?: string
  file_type?: string
}): ExamFileKind {
  const name = exam.title || exam.file || ''
  const mime = exam.file_type
  if (isPdfFile(name, mime)) return 'pdf'
  if (isImageFile(name, mime)) return 'image'
  if (isWordFile(name, mime)) return 'word'
  return 'other'
}

/** Erro de negócio: registro tem campo file, mas o arquivo não existe mais no
 *  armazenamento (perdido em reprocessamento/limpeza). */
export class ExamFileMissingError extends Error {
  constructor() {
    super(
      'O arquivo deste exame não foi encontrado no armazenamento do servidor. Use "Excluir" e crie um novo exame com o arquivo correto.',
    )
    this.name = 'ExamFileMissingError'
  }
}

/** Erro de acesso: sessão expirada ou sem permissão para o arquivo. */
export class ExamFileAccessError extends Error {
  constructor() {
    super(
      'Sua sessão expirou ou você não tem acesso a este arquivo. Faça login novamente e tente de novo.',
    )
    this.name = 'ExamFileAccessError'
  }
}

/**
 * Fetch "cru" do arquivo: SEM credentials (o PocketBase não usa cookies, e
 * credentials:'include' em requisição cross-origin com Access-Control-Allow-Origin
 * "*" faz o navegador BLOQUEAR a resposta — o JS vê "Failed to fetch" mesmo com
 * HTTP 200 no servidor, que era exatamente o bug do botão Visualizar).
 */
async function rawFetchFile(url: string): Promise<Response> {
  try {
    return await fetch(url)
  } catch {
    throw new Error(
      'Não foi possível conectar ao servidor para baixar o arquivo (falha de rede). Verifique a conexão e tente novamente.',
    )
  }
}

/** Busca o arquivo no servidor com token de arquivo do PocketBase (?token=) e
 *  devolve o blob. O campo file é PROTEGIDO: sem token o servidor responde 404.
 *  Classifica a falha: 404 ausente, 401/403 sessão/permissão, rede. */
export async function fetchExamFileBlob(fileUrl: string): Promise<Blob> {
  const clean = fileUrl.split('#')[0]
  const hasToken = /[?&]token=/.test(clean)
  // 1ª tentativa: sempre com um token de arquivo FRESCO (files.getToken) —
  // protege contra token velho/expirado já embutido na URL.
  let res = await rawFetchFile(hasToken ? clean : await medicalService.withExamFileToken(clean))
  if (!res.ok && !hasToken && res.status !== 404) {
    // Sem token na URL e o servidor negou: tenta de novo com token fresco antes
    // de classificar (cobre campo protegido respondendo 401/403 sem token).
    res = await rawFetchFile(await medicalService.withExamFileToken(clean))
  }
  if (!res.ok) {
    if (res.status === 404) throw new ExamFileMissingError()
    if (res.status === 401 || res.status === 403) throw new ExamFileAccessError()
    throw new Error(`O servidor respondeu com erro ${res.status} ao buscar o arquivo do exame.`)
  }
  return res.blob()
}

export interface CreateExamArchiveInput {
  /** Título do exame (obrigatório; sugerimos o nome do arquivo quando existe). */
  title: string
  /** Tipo escolhido no formulário (livre). */
  type: string
  /** Data do exame (YYYY-MM-DD) — cai em todayStr() quando vazio. */
  date?: string
  /** Arquivo original (PDF, foto, imagem, Word) — nunca depois editável. */
  file?: File | null
  /** Link para download — usado quando não há arquivo (fonte alternativa). */
  sourceUrl?: string
  /** Descrição em texto livre. */
  description?: string
  /** Paciente dono da ficha (profissional preenchendo por um cliente). */
  userId?: string
}

export interface ExamArchiveEntry extends Exam {
  /** Link para download guardado (quando o exame foi criado por URL). */
  source_url?: string
  /** Descrição em texto livre do envio. */
  description?: string
  /** Nome de quem enviou, congelado no momento do envio. */
  uploaded_by_name?: string
  /** Tipo MIME gravado no envio. */
  file_type?: string
  /** Tamanho do arquivo em bytes. */
  file_size?: number
  /** Nome original do arquivo (derivado da URL guardada). */
  file_name?: string
}

function mapArchiveRecord(r: any): ExamArchiveEntry {
  return mapExamForArchive(r) as ExamArchiveEntry
}

/** Nome original do arquivo, a partir da URL pública do PocketBase. */
export function archiveFileName(exam: ExamArchiveEntry): string {
  if (!exam.file) return ''
  const clean = exam.file.split('?')[0]
  const last = clean.substring(clean.lastIndexOf('/') + 1)
  try {
    return decodeURIComponent(last)
  } catch {
    return last
  }
}

export const examArchiveService = {
  async list(userId?: string): Promise<ExamArchiveEntry[]> {
    const current = pb.authStore.record
    const targetId = userId || current?.id
    if (!targetId) return []
    // Mesma listagem, MESMO filtro por dono (as regras da coleção continuam
    // valendo: quem não tem vínculo com o paciente não lista nada) — só o
    // sort tem plano B. Em produção o sort=-created já respondeu 400
    // "Something went wrong…" após 113s com o runner de análise em carga,
    // enquanto o MESMO filtro com sort=-date (coberto pelo índice
    // idx_exams_user_date (user, date DESC)) respondeu 200 — a busca cai
    // para o sort alternativo antes de mostrar "Erro ao carregar a lista".
    const filter = `user = '${targetId}'`
    const fetchList = (sort: string) => pb.collection('exams').getFullList({ filter, sort })
    let records
    try {
      records = await fetchList('-created')
    } catch (errCreated) {
      try {
        records = await fetchList('-date')
      } catch {
        throw errCreated
      }
    }
    return records.map((r) => mapArchiveRecord(r))
  },

  async create(input: CreateExamArchiveInput): Promise<ExamArchiveEntry> {
    const current = pb.authStore.record
    const user = input.userId || current?.id
    if (!user) throw new Error('Usuário não autenticado')
    if (!input.file && !input.sourceUrl?.trim()) {
      throw new Error(
        'Envie um arquivo (PDF, foto, imagem, Word) ou informe um link para download.',
      )
    }
    const me = current as any
    const uploadedByName = me?.name || me?.email?.split('@')[0] || 'Usuário'

    const formData = new FormData()
    formData.append('user', user)
    formData.append('title', input.title.trim() || 'Exame')
    formData.append('type', input.type.trim() || 'Exame')
    formData.append('date', input.date || '')
    if (input.description?.trim()) formData.append('description', input.description.trim())
    if (input.sourceUrl?.trim()) formData.append('source_url', input.sourceUrl.trim())
    formData.append('uploaded_by_name', uploadedByName)
    if (input.file) {
      formData.append('file', input.file)
      // Metadados reais do arquivo guardado.
      formData.append('file_size', String(input.file.size))
      formData.append('file_type', input.file.type || '')
    }

    const r = await pb.collection('exams').create(formData)
    return mapArchiveRecord(r)
  },

  /** Exclusão com confirmação é responsabilidade da UI; aqui é definitivo. */
  async remove(id: string): Promise<void> {
    await pb.collection('exams').delete(id)
  },

  /** Baixa o arquivo como blob (com token de sessão). Para o link (source_url),
   *  quem baixa é o próprio navegador — o card abre o link externo. */
  async blobOf(exam: ExamArchiveEntry): Promise<Blob> {
    if (!exam.file) throw new ExamFileMissingError()
    return fetchExamFileBlob(exam.file)
  },

  /** Nome de arquivo sugerido para o download. */
  downloadNameOf(exam: ExamArchiveEntry): string {
    const original = archiveFileName(exam)
    if (original) return original
    const base = `${exam.type || 'exame'}-${exam.date || ''}`.replace(/[^\w.-]+/g, '_')
    const ext = exam.source_url
      ? exam.source_url
          .split('?')[0]
          .match(/\.([a-z0-9]{1,8})$/i)?.[1]
          ?.toLowerCase()
      : undefined
    return ext ? `${base}.${ext}` : base
  },
}
