import {
  examArchiveService,
  archiveFileName,
  isPdfFile,
  type ExamArchiveEntry,
} from '@/services/examArchive'
import { startAsyncExamAnalysis } from '@/services/examAsync'
import { extractPdfText } from '@/services/examReader'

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
 *
 * ETAPA B: para PDFs com camada de texto, o texto é extraído NO FRONTEND com o
 * MESMO PDF.js de CDN já carregado para renderizar as páginas (getPdfJs —
 * pdfjs-dist NÃO é dependência npm do projeto; o JSVM do PocketBase não
 * suporta import npm, então a extração server-side da v0.0.180 foi desfeita). O
 * texto vai junto ao PRIMEIRO pedaço da fila (campo pdf_text) e alimenta a
 * conferência letra por letra do servidor. PDF escaneado (texto vazio ou
 * curto): nada é enviado — o runner marca os itens "conferir na imagem" em vez
 * de verificar/reprovar. Falha na extração NUNCA derruba a análise: segue sem
 * pdf_text (comportamento antigo, conferência apenas desativada).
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

  // ETAPA B: extração de texto (apenas PDF, best-effort — nunca bloqueia).
  let pdfText: string | undefined
  if (isPdfFile(name, file.type)) {
    try {
      onProgress?.('Extraindo o texto do PDF para a conferência...')
      const text = await extractPdfText(file)
      // Texto curto demais (escaneado): NÃO envia; o servidor marca
      // pdf_text_state='scanned' e os itens vão "conferir na imagem".
      if (text.trim().length >= 200) {
        pdfText = text.trim()
        console.log(
          `[examArchiveAnalysis] texto do PDF extraído no cliente para conferência: ${pdfText.length} chars`,
        )
      } else {
        console.log(
          `[examArchiveAnalysis] PDF sem camada de texto utilizável (${text.trim().length} chars) — itens serão marcados "conferir na imagem"`,
        )
        pdfText = ''
      }
    } catch (err) {
      console.warn(
        '[examArchiveAnalysis] extração de texto falhou (análise segue sem conferência):',
        err,
      )
      pdfText = undefined
    }
  }

  return startAsyncExamAnalysis({
    examId: exam.id,
    fileUrlOrFile: file,
    title: exam.title,
    onProgress,
    pdfText,
  })
}
