import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  Download,
  Share2,
  Loader2,
  FileText,
  Image as ImageIcon,
  FileWarning,
  ExternalLink,
  Minus,
  Plus,
  Maximize,
  X,
} from 'lucide-react'
import {
  examArchiveService,
  fileKindOf,
  archiveFileName,
  type ExamArchiveEntry,
  type ExamFileKind,
} from '@/services/examArchive'
import { PdfCanvasPager } from './PdfCanvasPager'
import { useViewerZoom } from './useViewerZoom'

/**
 * Visualizador de exame dentro do app:
 * - PDF é DESENHADO com PDF.js em canvas (SEM iframe/embed/data:) — o Chrome do
 *   Android bloqueia PDF aberto dentro de iframe e não tem leitor embutido;
 * - imagem busca o blob (token de sessão), mostra em <img> com URL local
 *   (URL.createObjectURL) e libera a memória com revokeObjectURL ao fechar;
 * - Word e outros formatos não têm preview — mostra aviso + Baixar/Compartilhar;
 * - "Baixar/Compartilhar": Web Share API (nível 2, com arquivos) quando o
 *   dispositivo suporta; fallback download direto. Fluxo intacto da v0.0.175.
 */

interface ExamViewerProps {
  exam: ExamArchiveEntry | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

function fileIcon(kind: ExamFileKind) {
  if (kind === 'image') return ImageIcon
  if (kind === 'pdf' || kind === 'word' || kind === 'other') return FileText
  return FileText
}

export function ExamViewer({ exam, open, onOpenChange }: ExamViewerProps) {
  const [blob, setBlob] = useState<Blob | null>(null)
  /** Bytes do PDF (transferíveis para o PdfCanvasPager), lidos do blob uma vez. */
  const [pdfData, setPdfData] = useState<ArrayBuffer | null>(null)
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  const zoomCtl = useViewerZoom()
  // Guarda a URL criada para o <img> — liberada no unmount/fecho do dialog.
  const objectUrlRef = useRef<string | null>(null)

  const kind = exam ? fileKindOf(exam) : 'other'

  useEffect(() => {
    if (!open || !exam || !exam.file) {
      setBlob(null)
      setBlobUrl(null)
      setPdfData(null)
      setError(null)
      zoomCtl.resetZoom()
      return
    }
    // PDF e imagem carregam o blob (com token de sessão) e mostram inline.
    if (kind !== 'pdf' && kind !== 'image') {
      setError(null)
      return
    }
    let alive = true
    setLoading(true)
    setError(null)
    zoomCtl.resetZoom()
    examArchiveService
      .blobOf(exam)
      .then((b) => {
        if (!alive) return
        setBlob(b)
        if (kind === 'pdf') {
          return b
            .arrayBuffer()
            .then((buf) => {
              if (alive) setPdfData(buf)
            })
            .catch((e) => {
              if (!alive) return
              console.error('[ExamViewer] falha ao ler os bytes do PDF:', e)
              setError('Não foi possível ler os bytes do PDF no navegador.')
            })
        }
        if (kind === 'image') {
          const url = URL.createObjectURL(b)
          objectUrlRef.current = url
          setBlobUrl(url)
        }
      })
      .catch((err) => {
        if (!alive) return
        console.error('[ExamViewer] falha ao carregar arquivo do exame:', err)
        const msg = err instanceof Error ? err.message : 'Não foi possível abrir o arquivo.'
        setError(msg)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current)
        objectUrlRef.current = null
      }
      setBlob(null)
      setBlobUrl(null)
      setPdfData(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, exam, kind])

  if (!exam) return null

  const handleDownload = async () => {
    if (!exam.file) {
      if (exam.source_url) {
        window.open(exam.source_url, '_blank', 'noopener,noreferrer')
        return
      }
      return
    }
    setSharing(true)
    try {
      const blob = await examArchiveService.blobOf(exam)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = examArchiveService.downloadNameOf(exam)
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('[ExamViewer] download falhou:', err)
      const msg = err instanceof Error ? err.message : 'Falha ao baixar o arquivo.'
      setError(msg)
    } finally {
      setSharing(false)
    }
  }

  const handleShare = async () => {
    if (exam.source_url && !exam.file) {
      // Exame criado só com link: compartilha a URL.
      if (navigator.share) {
        try {
          await navigator.share({ title: exam.title, url: exam.source_url })
          return
        } catch {
          /* usuário cancelou — cai no fallback abaixo */
        }
      }
      window.open(exam.source_url, '_blank', 'noopener,noreferrer')
      return
    }
    if (!exam.file) return
    setSharing(true)
    try {
      const blob = await examArchiveService.blobOf(exam)
      const fileObj = new File([blob], examArchiveService.downloadNameOf(exam), {
        type: blob.type || exam.file_type || 'application/octet-stream',
      })
      if (navigator.canShare?.({ files: [fileObj] })) {
        await navigator.share({
          files: [fileObj],
          title: exam.title,
          text: exam.description || exam.title,
        })
      } else {
        // Sem Web Share de arquivos: download direto.
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = examArchiveService.downloadNameOf(exam)
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
      console.error('[ExamViewer] compartilhamento falhou:', err)
      const msg = err instanceof Error ? err.message : 'Falha ao compartilhar o arquivo.'
      setError(msg)
    } finally {
      setSharing(false)
    }
  }

  const zoomBar =
    (kind === 'pdf' || kind === 'image') && !loading && !error && blob ? (
      <div className="flex items-center gap-1.5 pb-2">
        <Button
          variant="outline"
          size="sm"
          className="h-7 w-7 p-0"
          aria-label="Diminuir zoom"
          onClick={zoomCtl.zoomOut}
        >
          <Minus className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 w-7 p-0"
          aria-label="Aumentar zoom"
          onClick={zoomCtl.zoomIn}
        >
          <Plus className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-7 px-2 text-xs gap-1"
          aria-label="Ajustar à largura"
          onClick={zoomCtl.resetZoom}
        >
          <Maximize className="h-3.5 w-3.5" />
          {Math.round(zoomCtl.zoom * 100)}%
        </Button>
      </div>
    ) : null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden">
        <DialogHeader className="pb-2 border-b">
          <DialogTitle className="font-display text-lg flex items-center gap-2 pr-8">
            {(() => {
              const Icon = fileIcon(kind)
              return <Icon className="h-4 w-4 text-primary" />
            })()}
            {exam.title}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {exam.type} • {archiveFileName(exam) || 'sem arquivo'}
          </DialogDescription>
        </DialogHeader>

        {zoomBar}

        <div
          ref={zoomCtl.scrollRef}
          className="flex-1 min-h-0 overflow-auto bg-muted/30 rounded-lg relative touch-pan-y touch-pinch-zoom overscroll-contain"
        >
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              Carregando arquivo…
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-3 py-16 px-6 text-center">
              <FileWarning className="h-8 w-8 text-destructive/70" />
              <p className="text-sm text-destructive max-w-sm">{error}</p>
              {exam.file ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={sharing}
                  onClick={handleDownload}
                  className="h-8 text-xs gap-1.5"
                >
                  {sharing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Baixar como alternativa
                </Button>
              ) : null}
            </div>
          ) : blobUrl && kind === 'image' ? (
            // Zoom via LARGURA (não transform:scale) — o layout cresce com o
            // zoom e a rolagem alcança as bordas da imagem ampliada.
            <div className="p-4">
              <img
                src={blobUrl}
                alt={`Imagem do exame ${exam.title}`}
                style={{ width: `${zoomCtl.zoom * 100}%` }}
                className="block h-auto max-w-none rounded-md bg-white"
              />
            </div>
          ) : pdfData && kind === 'pdf' ? (
            <PdfCanvasPager data={pdfData} zoom={zoomCtl.zoom} />
          ) : blob && kind === 'pdf' ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              Abrindo PDF…
            </div>
          ) : kind === 'word' ? (
            <div className="flex flex-col items-center gap-2 py-16 px-6 text-center">
              <FileText className="h-8 w-8 text-muted-foreground/60" />
              <p className="text-sm text-muted-foreground">
                Documento Word — este formato não tem visualização no app.
              </p>
              <p className="text-xs text-muted-foreground">
                Use "Baixar/Compartilhar" para entregar o arquivo ao médico.
              </p>
            </div>
          ) : exam.source_url && !exam.file ? (
            <div className="flex flex-col items-center gap-3 py-16 px-6 text-center">
              <ExternalLink className="h-8 w-8 text-muted-foreground/60" />
              <p className="text-sm text-muted-foreground">Este exame foi guardado como link.</p>
              <Button asChild size="sm" variant="outline" className="h-8 text-xs gap-1.5">
                <a href={exam.source_url} target="_blank" rel="noreferrer">
                  <Download className="h-3.5 w-3.5" />
                  Abrir link para download
                </a>
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 py-16 px-6 text-center">
              <FileWarning className="h-8 w-8 text-muted-foreground/60" />
              <p className="text-sm text-muted-foreground">
                Visualização não disponível para este formato.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t">
          {exam.source_url ? (
            <Button asChild variant="outline" size="sm" className="h-8 text-xs gap-1.5">
              <a href={exam.source_url} target="_blank" rel="noreferrer">
                <ExternalLink className="h-3.5 w-3.5" />
                Abrir link
              </a>
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            disabled={sharing || (!exam.file && !exam.source_url)}
            onClick={handleDownload}
            className="h-8 text-xs gap-1.5"
          >
            {sharing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Baixar
          </Button>
          <Button
            size="sm"
            disabled={sharing || (!exam.file && !exam.source_url)}
            onClick={handleShare}
            className="h-8 text-xs gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            {sharing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Share2 className="h-3.5 w-3.5" />
            )}
            Baixar/Compartilhar
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="h-8 text-xs gap-1.5"
          >
            <X className="h-3.5 w-3.5" />
            Fechar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
