/**
 * FileTypeBadge — the file's own type, rendered as an icon plus the
 * extension.
 *
 * Titles are document names and deliberately carry no extension, so the
 * type has to be visible somewhere or two documents called "Budget" are
 * indistinguishable. The icon gives the family at a glance; the small
 * uppercase text gives the exact format.
 */

import {
  File as FileGeneric,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Presentation,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'

const WORD = new Set(['doc', 'docx', 'docm', 'dot', 'dotx', 'dotm'])
const EXCEL = new Set(['xls', 'xlsx', 'xlsm', 'xlsb', 'xlt', 'xltx', 'xltm', 'csv', 'ods'])
const SLIDES = new Set(['ppt', 'pptx', 'pptm', 'pot', 'potx', 'potm', 'pps', 'ppsx', 'ppsm', 'odp'])
const IMAGE = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'tif', 'tiff'])
const AUDIO = new Set(['mp3', 'wav', 'ogg', 'm4a', 'flac'])
const VIDEO = new Set(['mp4', 'webm', 'mov', 'avi', 'mkv'])
const ARCHIVE = new Set(['zip', 'rar', '7z', 'tar', 'gz'])
const CODE = new Set(['xml', 'json', 'html', 'css', 'js', 'ts'])

interface Family {
  Icon: LucideIcon
  /** Tailwind text colour for the icon. */
  className: string
}

const FAMILIES: Array<{ extensions: Set<string>; family: Family }> = [
  { extensions: EXCEL, family: { Icon: FileSpreadsheet, className: 'text-green-600' } },
  { extensions: SLIDES, family: { Icon: Presentation, className: 'text-orange-500' } },
  { extensions: WORD, family: { Icon: FileText, className: 'text-blue-600' } },
  { extensions: IMAGE, family: { Icon: FileImage, className: 'text-purple-500' } },
  { extensions: AUDIO, family: { Icon: FileAudio, className: 'text-pink-500' } },
  { extensions: VIDEO, family: { Icon: FileVideo, className: 'text-rose-500' } },
  { extensions: ARCHIVE, family: { Icon: FileArchive, className: 'text-amber-600' } },
  { extensions: CODE, family: { Icon: FileCode, className: 'text-slate-500' } },
]

const PDF: Family = { Icon: FileText, className: 'text-red-500' }
const UNKNOWN: Family = { Icon: FileGeneric, className: 'text-muted-foreground' }

function familyFor(extension: string): Family {
  if (extension === 'pdf') return PDF
  const match = FAMILIES.find((entry) => entry.extensions.has(extension))
  return match ? match.family : UNKNOWN
}

interface Props {
  /** Extension without the dot; empty renders the generic file icon. */
  extension?: string
  /** Icon size in pixels. */
  size?: number
  /** Show the extension beside the icon. */
  showLabel?: boolean
  className?: string
}

export function FileTypeBadge({
  extension = '', size = 16, showLabel = false, className,
}: Props) {
  const ext = extension.toLowerCase()
  const { Icon, className: colour } = familyFor(ext)

  return (
    <span
      className={cn('inline-flex items-center gap-1', className)}
      title={ext ? `.${ext} file` : 'File'}
    >
      <Icon size={size} className={cn('shrink-0', colour)} aria-hidden />
      {showLabel && ext && (
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {ext}
        </span>
      )}
    </span>
  )
}
