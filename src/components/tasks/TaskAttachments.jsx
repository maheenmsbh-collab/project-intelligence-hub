import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, FileImage, FileText, Paperclip, Upload } from 'lucide-react'
import { getTaskAttachmentDownloadUrl, listTaskAttachments, uploadTaskAttachment } from '../../services/attachments'
import { Button, Panel } from '../common/UI'

const allowedTypes = new Map([
  ['.pdf', 'application/pdf'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
])
const maxFileSize = 5 * 1024 * 1024

function formatFileSize(size) {
  return size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function formatUploadDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Uploaded recently' : `Uploaded ${date.toLocaleDateString()}`
}

export default function TaskAttachments({ projectId, taskId, onCountChange }) {
  const inputRef = useRef(null)
  const [attachments, setAttachments] = useState([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refreshAttachments = useCallback(async (forceRefresh = false) => {
    setLoading(true)
    try {
      const nextAttachments = await listTaskAttachments(projectId, taskId, { forceRefresh })
      setAttachments(nextAttachments)
      onCountChange?.(projectId, taskId, nextAttachments.length)
      setError('')
    } finally {
      setLoading(false)
    }
  }, [onCountChange, projectId, taskId])

  useEffect(() => {
    refreshAttachments().catch((requestError) => setError(requestError.message))
  }, [refreshAttachments])

  async function handleUpload(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
    if (allowedTypes.get(extension) !== file.type) {
      setError('Choose a PDF, PNG, JPG, or JPEG file with a matching file type.')
      setNotice('')
      return
    }
    if (file.size === 0 || file.size > maxFileSize) {
      setError('File size must be greater than zero and no more than 5 MB.')
      setNotice('')
      return
    }

    setError('')
    setNotice('')
    setUploading(true)
    setProgress(0)
    try {
      await uploadTaskAttachment({ projectId, taskId, file, onProgress: setProgress })
      await refreshAttachments(true)
      setNotice(`${file.name} uploaded successfully.`)
    } catch (requestError) {
      setError(requestError.message || 'The file could not be uploaded. Please try again.')
    } finally {
      setUploading(false)
    }
  }

  async function openAttachment(attachment) {
    const popup = window.open('about:blank', '_blank')
    if (!popup) {
      setError('Allow pop-ups to open or download this attachment.')
      return
    }
    popup.opener = null
    setError('')
    try {
      const { downloadUrl } = await getTaskAttachmentDownloadUrl(projectId, taskId, attachment.id)
      popup.location.href = downloadUrl
    } catch (requestError) {
      popup.close()
      setError(requestError.message || 'The download link could not be created. Please try again.')
    }
  }

  return (
    <Panel className="p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Paperclip size={15} className="text-indigo-600" />Attachments</h3>
          <p className="mt-1 text-xs text-slate-500">PDF, PNG, and JPG/JPEG files up to 5 MB.</p>
        </div>
        <Button type="button" className="h-9 px-3 text-xs" disabled={uploading} onClick={() => inputRef.current?.click()}>
          <Upload size={14} />{uploading ? 'Uploading…' : 'Upload file'}
        </Button>
        <input ref={inputRef} type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" onChange={handleUpload} />
      </div>

      {uploading && <div className="mb-3" role="status" aria-live="polite">
        <div className="mb-1 flex justify-between text-xs text-slate-500"><span>Uploading file…</span><span>{progress}%</span></div>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${progress}%` }} /></div>
      </div>}
      {notice && <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700" role="status">{notice}</p>}
      {error && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">{error}</p>}

      {loading ? <p className="py-3 text-center text-xs text-slate-400">Loading attachments…</p>
        : attachments.length ? <ul className="divide-y divide-slate-100">
          {attachments.map((attachment) => {
            const isImage = attachment.contentType.startsWith('image/')
            const Icon = isImage ? FileImage : FileText
            return <li key={attachment.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600"><Icon size={16} /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-slate-700" title={attachment.originalFilename}>{attachment.originalFilename}</p>
                <p className="mt-0.5 text-[10px] text-slate-400">{formatFileSize(attachment.fileSize)} · {formatUploadDate(attachment.uploadedAt)}</p>
              </div>
              <button type="button" onClick={() => openAttachment(attachment)} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50" aria-label={`Open ${attachment.originalFilename}`}>
                <Download size={14} /><span className="hidden sm:inline">Open</span>
              </button>
            </li>
          })}
        </ul>
        : <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-400">No files attached to this task yet.</p>}
    </Panel>
  )
}
