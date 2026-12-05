import { examArchiveService, archiveFileName, type ExamArchiveEntry } from '@/services/examArchive'
import { startAsyncExamAnalysis } from '@/services/examAsync'

/**
 * Etapa A da integração dos fluxos de exames: análise de IA partindo do
 * ARQUIVO ARQUIVADO do módulo "Exames" (/sources).
 *
 * Baixa o arquivo original (imutável) via examArchiveService.blobOf — sempre
 * com token de arquivo fresco do PocketBase — e o entrega ao pipeline
 * existente (renderização JPEG 1536px no app + pedaços para
 * /backend/v1/ai/analyze-exam-async). O arquivo original NUNCA é alterado: ele
 * só é lido. O exame de origem dos resultados gravados em profile_biomarkers
 * é o próprio id do registro arquivado (examId abaixo).
 */
export async function startArchivedExamAnalysis(
  exam: ExamArchiveEntry,
  onProgress?: (msg: string) => void,
): Promise<{ totalPages: number }> {
  if (!exam.file) {
    throw new Error(
      'Este exame não tem arquivo anexado — use "Excluir" e crie um novo exame com o arquivo correto.',
    )
  }
  onProgress?.('Baixando o arquivo arquivado do servidor...')
  const blob = await examArchiveService.blobOf(exam)
  const name = archiveFileName(exam) || `${exam.title || 'exame'}`
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' })
  onProgress?.('Arquivo baixado — renderizando as páginas para a IA...')
  return startAsyncExamAnalysis({
    examId: exam.id,
    fileUrlOrFile: file,
    title: exam.title,
    onProgress,
  })
}
