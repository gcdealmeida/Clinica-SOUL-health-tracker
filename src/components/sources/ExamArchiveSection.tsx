import { useCallback, useEffect, useRef, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Camera,
  FileText,
  FilePlus2,
  FolderOpen,
  Link2,
  Loader2,
  MoreVertical,
  Plus,
  Trash2,
  Eye,
  ExternalLink,
  ClipboardPaste,
  Paperclip,
  TriangleAlert,
} from 'lucide-react'
import {
  examArchiveService,
  fileKindOf,
  archiveFileName,
  EXAM_ARCHIVE_ACCEPT,
  type ExamArchiveEntry,
  type ExamFileKind,
} from '@/services/examArchive'
import { ExamViewer } from '@/components/sources/ExamViewer'

/**
 * Passo 1 do novo fluxo de exames — módulo "Exames" da ficha do paciente
 * (página Fontes, /sources):
 *  - "Adicionar exame": arquivo (PDF/foto/imagem/Word), foto pela câmera do
 *    celular, link para download e descrição em texto;
 *  - o arquivo original é IMUTÁVEL — o card não oferece substituir/editar;
 *    só excluir (com confirmação). Nova versão = novo registro;
 *  - metadados no card: nome do arquivo, tipo, data de envio, quem enviou;
 *  - Visualizar abre o arquivo dentro do app; Baixar/Compartilhar entrega o
 *    arquivo (Web Share API quando disponível, fallback download direto).
 */

const FILE_KIND_LABEL: Record<ExamFileKind, string> = {
  pdf: 'PDF',
  image: 'Imagem',
  word: 'Word',
  other: 'Arquivo',
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

function kindIcon(kind: ExamFileKind) {
  if (kind === 'image') return <Camera className="h-2.5 w-2.5" />
  if (kind === 'pdf' || kind === 'word') return <FileText className="h-2.5 w-2.5" />
  return <Paperclip className="h-2.5 w-2.5" />
}

type SourceMode = 'file' | 'camera' | 'link'

export default function ExamArchiveSection() {
  const [exams, setExams] = useState<ExamArchiveEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // ------- formulário "Adicionar exame" -------
  const [formOpen, setFormOpen] = useState(false)
  const [mode, setMode] = useState<SourceMode>('file')
  const [title, setTitle] = useState('')
  const [examType, setExamType] = useState('')
  const [date, setDate] = useState('')
  const [description, setDescription] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)

  // ------- visualizador / exclusão -------
  const [viewing, setViewing] = useState<ExamArchiveEntry | null>(null)
  const [viewerOpen, setViewerOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<ExamArchiveEntry | null>(null)
  const [deleting, setDeleting] = useState(false)

  const refresh = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const list = await examArchiveService.list()
      setExams(list)
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as Error).message)
          : 'Não foi possível carregar seus exames. Verifique a conexão e tente novamente.'
      setLoadError(msg)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const resetForm = () => {
    setMode('file')
    setTitle('')
    setExamType('')
    setDate('')
    setDescription('')
    setSourceUrl('')
    setSelectedFile(null)
    setFormError(null)
  }

  const openForm = () => {
    resetForm()
    setFormOpen(true)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, fromCamera: boolean) => {
    const f = e.target.files?.[0] || null
    if (f) {
      setSelectedFile(f)
      setMode(fromCamera ? 'camera' : 'file')
      if (!title.trim()) {
        setTitle(f.name.replace(/\.[^.]+$/, ''))
      }
      // Sugere o tipo pela extensão/MIME quando o usuário ainda não preencheu.
      const kind = fileKindOf({ title: f.name, file: f.name, file_type: f.type })
      setExamType((prev) => (prev.trim() === '' ? FILE_KIND_LABEL[kind] : prev))
    }
    // Permite reenviar o mesmo arquivo depois (limpa o valor do input).
    e.target.value = ''
  }

  const handleSubmit = async () => {
    setFormError(null)
    if (mode === 'link') {
      if (!sourceUrl.trim()) {
        setFormError('Informe o link para download do exame.')
        return
      }
      if (!isValidHttpUrl(sourceUrl.trim())) {
        setFormError('O link informado não é uma URL válida (comece com http:// ou https://).')
        return
      }
    } else if (!selectedFile) {
      setFormError('Escolha um arquivo ou tire uma foto do exame.')
      return
    }
    setSubmitting(true)
    try {
      await examArchiveService.create({
        title: title.trim() || (selectedFile ? selectedFile.name : 'Exame via link'),
        type: examType.trim() || undefined,
        date: date || undefined,
        file: mode === 'link' ? null : selectedFile,
        sourceUrl: mode === 'link' ? sourceUrl.trim() : undefined,
        description: description.trim() || undefined,
      })
      setFormOpen(false)
      resetForm()
      await refresh()
    } catch (err: unknown) {
      let msg = 'Não foi possível salvar o exame. Tente novamente.'
      if (err && typeof err === 'object') {
        const anyErr = err as { message?: string; response?: { message?: string } }
        if (anyErr.response?.message) msg = anyErr.response.message
        else if (anyErr.message) msg = anyErr.message
      }
      setFormError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!pendingDelete) return
    setDeleting(true)
    try {
      await examArchiveService.remove(pendingDelete.id)
      setPendingDelete(null)
      await refresh()
    } catch {
      setPendingDelete(null)
      setLoadError('Não foi possível excluir o exame. Tente novamente.')
    } finally {
      setDeleting(false)
    }
  }

  const openViewer = (exam: ExamArchiveEntry) => {
    setViewing(exam)
    setViewerOpen(true)
  }

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text) setSourceUrl(text.trim())
    } catch {
      /* permissão negada — o campo continua editável à mão */
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <CardTitle className="text-base flex items-center gap-2 font-display">
              <FolderOpen className="h-4 w-4 text-primary" />
              Exames
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Guarde o arquivo original do exame (PDF, foto, imagem, Word), um link para download ou
              uma descrição. O arquivo guardado nunca é editado nem substituído — só pode ser
              excluído.
            </p>
          </div>
          <Button size="sm" onClick={openForm} className="h-8 text-xs gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            Adicionar exame
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            Carregando exames…
          </div>
        ) : loadError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 flex items-start gap-2">
            <TriangleAlert className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
            <div className="flex-1">
              <p className="text-sm text-destructive">{loadError}</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 h-7 text-xs"
                onClick={() => void refresh()}
              >
                Tentar novamente
              </Button>
            </div>
          </div>
        ) : exams.length === 0 ? (
          <div className="rounded-xl border border-dashed p-6 text-center">
            <FilePlus2 className="h-8 w-8 mx-auto text-muted-foreground/50" />
            <p className="mt-2 text-sm font-medium">Nenhum exame guardado ainda</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Use "Adicionar exame" para enviar um PDF, tirar uma foto, colar um link ou escrever a
              descrição do exame.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {exams.map((exam) => {
              const kind = fileKindOf(exam)
              const fileName = archiveFileName(exam)
              return (
                <div key={exam.id} className="rounded-xl border bg-card p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate font-display">{exam.title}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {exam.type || 'Sem tipo'}
                        {exam.date ? ` • ${exam.date}` : ''}
                      </p>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Ações do exame ${exam.title}`}
                          className="h-7 w-7 p-0"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => openViewer(exam)}>
                          <Eye className="h-3.5 w-3.5" />
                          Visualizar
                        </DropdownMenuItem>
                        {exam.source_url ? (
                          <DropdownMenuItem
                            onSelect={() =>
                              window.open(exam.source_url, '_blank', 'noopener,noreferrer')
                            }
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Abrir link
                          </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onSelect={() => setPendingDelete(exam)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Excluir
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {exam.description ? (
                    <p className="text-xs text-foreground/80 leading-relaxed whitespace-pre-wrap line-clamp-3">
                      {exam.description}
                    </p>
                  ) : null}

                  {/* Metadados: nome do arquivo, tipo, tamanho e link */}
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="outline" className="text-[10px] gap-1 bg-background/70">
                      {kindIcon(kind)}
                      {FILE_KIND_LABEL[kind]}
                      {fileName ? ` • ${fileName}` : ''}
                      {formatBytes(exam.file_size) ? ` • ${formatBytes(exam.file_size)}` : ''}
                    </Badge>
                    {exam.source_url ? (
                      <Badge variant="outline" className="text-[10px] gap-1 bg-background/70">
                        <Link2 className="h-2.5 w-2.5" />
                        Link
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Enviado em {formatDateTime(exam.created)} por{' '}
                    <span className="font-medium">{exam.uploaded_by_name || 'você'}</span>
                  </p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs gap-1"
                      onClick={() => openViewer(exam)}
                    >
                      <Eye className="h-3 w-3" />
                      Visualizar
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs gap-1"
                      onClick={() => setPendingDelete(exam)}
                    >
                      <Trash2 className="h-3 w-3" />
                      Excluir
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>

      {/* ---------- Diálogo: Adicionar exame ---------- */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-lg">Adicionar exame</DialogTitle>
            <DialogDescription className="text-xs">
              Envie o arquivo original (PDF, foto, imagem ou Word), tire uma foto pela câmera, ou
              guarde um link para download. Você pode escrever uma descrição.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* Origem: arquivo / câmera / link */}
            <div className="grid grid-cols-3 gap-2">
              <Button
                type="button"
                variant={mode === 'file' ? 'default' : 'outline'}
                size="sm"
                className="h-9 text-xs gap-1.5"
                onClick={() => {
                  setMode('file')
                  fileInputRef.current?.click()
                }}
              >
                <Paperclip className="h-3.5 w-3.5" />
                Arquivo
              </Button>
              <Button
                type="button"
                variant={mode === 'camera' ? 'default' : 'outline'}
                size="sm"
                className="h-9 text-xs gap-1.5"
                onClick={() => {
                  setMode('camera')
                  cameraInputRef.current?.click()
                }}
              >
                <Camera className="h-3.5 w-3.5" />
                Câmera
              </Button>
              <Button
                type="button"
                variant={mode === 'link' ? 'default' : 'outline'}
                size="sm"
                className="h-9 text-xs gap-1.5"
                onClick={() => setMode('link')}
              >
                <Link2 className="h-3.5 w-3.5" />
                Link
              </Button>
            </div>

            {/* inputs escondidos: arquivo do dispositivo e câmera do celular */}
            <input
              ref={fileInputRef}
              type="file"
              accept={EXAM_ARCHIVE_ACCEPT}
              className="hidden"
              onChange={(e) => handleFileChange(e, false)}
              aria-label="Escolher arquivo do exame (PDF, foto, imagem ou Word)"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFileChange(e, true)}
              aria-label="Tirar foto do exame com a câmera"
            />

            {mode === 'link' ? (
              <div className="space-y-1.5">
                <Label htmlFor="exam-source-url" className="text-xs">
                  Link para download
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="exam-source-url"
                    type="url"
                    inputMode="url"
                    placeholder="https://…"
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    className="h-9 text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 w-9 p-0 shrink-0"
                    aria-label="Colar link da área de transferência"
                    onClick={pasteFromClipboard}
                  >
                    <ClipboardPaste className="h-4 w-4" />
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Guarde aqui um link para o médico baixar o exame depois.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border bg-muted/30 p-3 text-xs">
                {selectedFile ? (
                  <p className="truncate">
                    <span className="font-medium">{selectedFile.name}</span>{' '}
                    <span className="text-muted-foreground">
                      ({formatBytes(selectedFile.size)})
                    </span>
                  </p>
                ) : (
                  <p className="text-muted-foreground">
                    {mode === 'camera'
                      ? 'Nenhuma foto tirada ainda — toque em "Câmera" para abrir a câmera do celular.'
                      : 'Nenhum arquivo escolhido ainda — toque em "Arquivo" para escolher do dispositivo.'}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="exam-title" className="text-xs">
                  Nome do exame
                </Label>
                <Input
                  id="exam-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Hemograma completo"
                  className="h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exam-type" className="text-xs">
                  Tipo
                </Label>
                <Input
                  id="exam-type"
                  value={examType}
                  onChange={(e) => setExamType(e.target.value)}
                  placeholder="Ex.: Sangue"
                  className="h-9 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exam-date" className="text-xs">
                Data do exame
              </Label>
              <Input
                id="exam-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="h-9 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="exam-description" className="text-xs">
                Descrição (opcional)
              </Label>
              <Textarea
                id="exam-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Exames solicitados, observações, o que o médico pediu…"
                rows={3}
                className="text-sm resize-none"
              />
            </div>

            {formError ? (
              <p className="text-xs text-destructive" role="alert">
                {formError}
              </p>
            ) : null}

            <p className="text-[11px] text-muted-foreground">
              O arquivo original é guardado e não pode ser editado nem substituído depois — para
              corrigir, exclua o exame e envie de novo.
            </p>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => setFormOpen(false)}
            >
              Cancelar
            </Button>
            <Button size="sm" className="h-8 text-xs" onClick={handleSubmit} disabled={submitting}>
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              Salvar exame
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---------- Confirmação de exclusão ---------- */}
      <AlertDialog open={!!pendingDelete} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">Excluir exame?</AlertDialogTitle>
            <AlertDialogDescription>
              O exame "{pendingDelete?.title}" e o arquivo original serão apagados definitivamente.
              Esta ação não pode ser desfeita — para corrigir algo, você precisará enviar o arquivo
              de novo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault()
                void handleDelete()
              }}
            >
              {deleting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              Excluir definitivamente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ---------- Visualizador dentro do app ---------- */}
      <ExamViewer exam={viewing} open={viewerOpen} onOpenChange={setViewerOpen} />
    </Card>
  )
}
