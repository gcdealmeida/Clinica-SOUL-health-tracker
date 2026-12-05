import { useCallback, useRef, useState } from 'react'

/**
 * Zoom compartilhado do visualizador de exames (PDF e imagem):
 * - pinça de dois dedos (touch) com âncora no ponto médio do gesto;
 * - duplo toque alterna 100% ↔ 250%;
 * - botões +/- (chamados pela barra de zoom do ExamViewer).
 *
 * O `scrollRef` devolvido é um callback ref: anexa listeners NATIVOS de touch
 * no container de rolagem (os handlers de touch do React são passivos no root,
 * então e.preventDefault() não funcionaria para bloquear o pinch-zoom da
 * página). Um dedo continua rolando nativamente; com dois dedos o gesto é
 * interceptado e vira zoom interno.
 */

const MIN_ZOOM = 0.5
const MAX_ZOOM = 6
const STEP = 1.25

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))
}

interface PinchState {
  dist: number
  zoom: number
  scrollLeft: number
  scrollTop: number
  midX: number
  midY: number
}

export interface ViewerZoom {
  zoom: number
  zoomIn: () => void
  zoomOut: () => void
  resetZoom: () => void
  scrollRef: (el: HTMLDivElement | null) => void
}

export function useViewerZoom(): ViewerZoom {
  const [zoom, setZoomState] = useState(1)
  const zoomRef = useRef(1)
  const pinchRef = useRef<PinchState | null>(null)
  const tapRef = useRef<{ time: number; x: number; y: number } | null>(null)

  const setZoom = useCallback((z: number) => {
    const c = clampZoom(z)
    zoomRef.current = c
    setZoomState(c)
  }, [])

  const zoomIn = useCallback(() => setZoom(zoomRef.current * STEP), [setZoom])
  const zoomOut = useCallback(() => setZoom(zoomRef.current / STEP), [setZoom])
  const resetZoom = useCallback(() => setZoom(1), [setZoom])

  const scrollRef = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return

      const pinchDist = (t: TouchList) =>
        Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)

      const onTouchStart = (e: TouchEvent) => {
        if (e.touches.length === 2) {
          const rect = el.getBoundingClientRect()
          pinchRef.current = {
            dist: pinchDist(e.touches),
            zoom: zoomRef.current,
            scrollLeft: el.scrollLeft,
            scrollTop: el.scrollTop,
            midX: (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left,
            midY: (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top,
          }
        } else if (e.touches.length === 1) {
          // Duplo toque: alterna entre zoom ajustado e 100%.
          const now = Date.now()
          const t = e.touches[0]
          const last = tapRef.current
          if (
            last &&
            now - last.time < 300 &&
            Math.hypot(t.clientX - last.x, t.clientY - last.y) < 24
          ) {
            setZoom(zoomRef.current > 1.2 ? 1 : 2.5)
            tapRef.current = null
          } else {
            tapRef.current = { time: now, x: t.clientX, y: t.clientY }
          }
        }
      }

      const onTouchMove = (e: TouchEvent) => {
        const pinch = pinchRef.current
        if (e.touches.length !== 2 || !pinch) return
        // Bloqueia o pinch-zoom nativo da página durante o gesto interno.
        e.preventDefault()
        const rect = el.getBoundingClientRect()
        const nd = pinchDist(e.touches)
        const nz = clampZoom(pinch.zoom * (nd / (pinch.dist || 1)))
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top
        // Mantém o ponto de conteúdo sob o início da pinça fixo sob os dedos.
        const cx = (pinch.scrollLeft + pinch.midX) / pinch.zoom
        const cy = (pinch.scrollTop + pinch.midY) / pinch.zoom
        zoomRef.current = nz
        setZoomState(nz)
        el.scrollLeft = Math.max(0, cx * nz - midX)
        el.scrollTop = Math.max(0, cy * nz - midY)
      }

      const onTouchEnd = (e: TouchEvent) => {
        if (e.touches.length < 2) pinchRef.current = null
      }

      el.addEventListener('touchstart', onTouchStart, { passive: false })
      el.addEventListener('touchmove', onTouchMove, { passive: false })
      el.addEventListener('touchend', onTouchEnd)
      el.addEventListener('touchcancel', onTouchEnd)
      return () => {
        el.removeEventListener('touchstart', onTouchStart)
        el.removeEventListener('touchmove', onTouchMove)
        el.removeEventListener('touchend', onTouchEnd)
        el.removeEventListener('touchcancel', onTouchEnd)
      }
    },
    [setZoom],
  )

  return { zoom, zoomIn, zoomOut, resetZoom, scrollRef }
}
