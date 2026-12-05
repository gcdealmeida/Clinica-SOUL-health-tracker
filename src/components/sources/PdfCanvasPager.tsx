import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'

/**
 * Pager de PDF desenhado com PDF.js — SEM iframe/embed/data: (o Chrome do
 * Android bloqueia o PDF aberto dentro de iframe e não tem leitor embutido em
 * páginas; o Safari do iPhone idem). Uma página por linha, rolagem vertical
 * entre elas, zoom por botões/pinça, render em devicePixelRatio para nitidez.
 *
 * pdf.js vem de CDN com import dinâmico @vite-ignore — MESMO padrão do
 * examReader.getPdfJs (pdfjs-dist NÃO é dependência npm deste projeto; instalar
 * o pacote quebra o build). O worker vem do MESMO CDN de onde o módulo veio.
 */

const PDFJS_VERSION = '4.10.38'
const PDFJS_SOURCES = [
  `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.mjs`,
  `https://unpkg.com/pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.mjs`,
  `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.min.mjs`,
]

let pdfJsPromise: Promise<any> | null = null
async function loadPdfJs(): Promise<any> {
  if (!pdfJsPromise) {
    pdfJsPromise = (async () => {
      let lastErr: unknown = null
      for (const url of PDFJS_SOURCES) {
        try {
          const mod: any = await import(/* @vite-ignore */ url)
          mod.GlobalWorkerOptions.workerSrc = url.replace(/pdf\.min\.mjs$/, 'pdf.worker.min.mjs')
          return mod
        } catch (err) {
          lastErr = err
          console.warn('[PdfCanvasPager] falha ao carregar pdf.js de ' + url, err)
        }
      }
      pdfJsPromise = null // permite nova tentativa na próxima abertura
      throw new Error(
        'Não foi possível carregar o leitor de PDF no navegador (verifique sua conexão ou bloqueadores de extensão).',
      )
    })()
  }
  return pdfJsPromise
}

/** Largura (px CSS) da página com zoom = 1. */
const BASE_PAGE_WIDTH = 860

interface PdfCanvasPagerProps {
  data: ArrayBuffer
  /** Zoom externo (pinça/botões do ExamViewer). Muda → re-render das páginas. */
  zoom: number
}

export function PdfCanvasPager({ data, zoom }: PdfCanvasPagerProps) {
  const [numPages, setNumPages] = useState(0)
  const [err, setErr] = useState<string | null>(null)
  const [rendered, setRendered] = useState(0)
  const [pageSizes, setPageSizes] = useState<{ w: number; h: number }[]>([])
  const docRef = useRef<any>(null)
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([])
  const tasksRef = useRef<any[]>([])
  const zoomRef = useRef(zoom)
  const rafRef = useRef<number | null>(null)
  const loopAliveRef = useRef(false)

  zoomRef.current = zoom

  // Carrega o documento UMA vez por abertura do dialog.
  useEffect(() => {
    let alive = true
    setErr(null)
    setRendered(0)
    setNumPages(0)
    setPageSizes([])
    loadPdfJs()
      .then((pdfjs) => pdfjs.getDocument({ data: data.slice(0) }).promise)
      .then(async (pdf: any) => {
        if (!alive) {
          pdf.destroy?.()
          return
        }
        docRef.current = pdf
        setNumPages(pdf.numPages)
        // getPage devolve Promise — resolvida em sequência para saber o
        // tamanho natural de cada página (placeholders e proporção).
        const list: { w: number; h: number }[] = []
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i)
          if (!alive) return
          const vp = page.getViewport({ scale: 1 })
          list.push({ w: vp.width, h: vp.height })
        }
        if (alive) setPageSizes(list)
      })
      .catch((e) => {
        if (!alive) return
        console.error('[PdfCanvasPager] falha ao abrir o PDF:', e)
        setErr(e instanceof Error ? e.message : 'Não foi possível abrir o arquivo PDF do exame.')
      })
    return () => {
      alive = false
      docRef.current?.destroy?.()
      docRef.current = null
    }
  }, [data])

  // Renderiza as páginas em sequência (da 1ª à última), sempre a próxima que
  // ainda não foi desenhada no zoom atual. Um requestAnimationFrame por página
  // mantém a UI responsiva e permite rolar enquanto as demais carregam.
  useEffect(() => {
    if (!numPages || err) return
    loopAliveRef.current = true
    const doc = docRef.current
    if (!doc) return

    const cancelPendingTasks = () => {
      for (const t of tasksRef.current) {
        try {
          t?.cancel?.()
        } catch {
          /* tarefa já concluída */
        }
      }
      tasksRef.current = []
    }

    const step = () => {
      if (!loopAliveRef.current) return
      const idx = canvasRefs.current.findIndex((c) => c && (c as any)._pz !== zoomRef.current)
      if (idx === -1) {
        setRendered(numPages)
        return
      }
      const canvas = canvasRefs.current[idx]
      if (!canvas) return
      const pageNum = idx + 1
      const task = doc
        .getPage(pageNum)
        .then((page: any) => {
          if (!loopAliveRef.current) return
          const vp1 = page.getViewport({ scale: 1 })
          const cssScale = (zoomRef.current * BASE_PAGE_WIDTH) / vp1.width
          const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
          const vp = page.getViewport({ scale: cssScale * dpr })
          canvas.width = Math.max(1, Math.floor(vp.width))
          canvas.height = Math.max(1, Math.floor(vp.height))
          canvas.style.width = `${Math.floor(vp.width / dpr)}px`
          canvas.style.height = `${Math.floor(vp.height / dpr)}px`
          const ctx = canvas.getContext('2d')
          if (!ctx) return
          const t = page.render({ canvasContext: ctx, viewport: vp })
          tasksRef.current.push(t)
          return t.promise.then(() => {
            ;(canvas as any)._pz = zoomRef.current
            if (loopAliveRef.current) setRendered((r) => Math.max(r, pageNum))
          })
        })
        .catch((e: unknown) => {
          // RenderTask cancelada ao fechar o dialog / trocar o zoom não é erro.
          if ((e as any)?.name === 'RenderingCancelledException') return
          console.error('[PdfCanvasPager] falha ao renderizar a página ' + pageNum, e)
        })
      tasksRef.current.push(task)
      task.finally(() => {
        if (loopAliveRef.current) rafRef.current = requestAnimationFrame(step)
      })
    }
    rafRef.current = requestAnimationFrame(step)

    return () => {
      loopAliveRef.current = false
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
      rafRef.current = null
      cancelPendingTasks()
    }
  }, [numPages, err, zoom, pageSizes])

  const setCanvas = (i: number) => (el: HTMLCanvasElement | null) => {
    canvasRefs.current[i] = el
  }

  if (err) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-6 text-center text-sm text-destructive">
        {err}
      </div>
    )
  }

  return (
    <div className="w-full">
      {numPages === 0 && (
        <div className="flex flex-col items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Abrindo PDF…
        </div>
      )}
      <div className="flex flex-col items-center gap-4 py-3">
        {Array.from({ length: numPages }, (_, i) => {
          const p = pageSizes[i]
          // Placeholder com a proporção real quando já conhecida.
          const w = zoom * BASE_PAGE_WIDTH
          const h = p ? (p.h / (p.w || 1)) * w : w * 1.35
          return (
            <div key={i} className="relative" style={{ maxWidth: '100%' }}>
              <canvas
                ref={setCanvas(i)}
                style={{ width: `${Math.round(w)}px`, height: `${Math.round(h)}px` }}
                className="block rounded-md bg-white shadow-md"
              />
              {i >= rendered && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              )}
            </div>
          )
        })}
      </div>
      {numPages > 0 && (
        <div className="sticky bottom-0 flex justify-center pb-3 pointer-events-none">
          <span className="pointer-events-auto rounded-full bg-background/80 px-3 py-1 text-xs text-muted-foreground border shadow-sm">
            Página {Math.min(rendered || 1, numPages)} de {numPages}
          </span>
        </div>
      )}
    </div>
  )
}
