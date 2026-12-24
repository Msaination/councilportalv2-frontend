/**
 * API client for the Emalahleni Council Portal.
 *
 * Handles:
 * - JWT auth (djangorestframework-simplejwt) for API-first / SaaS usage
 * - Session cookie auth for browser-based flows
 * - CSRF token management for session auth
 * - Base URL from NEXT_PUBLIC_API_URL env var
 */

const CONFIGURED_API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

/** Resolve loopback configuration for users opening ECOP from another device. */
export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') {
    return CONFIGURED_API_URL.replace(/\/+$/, '')
  }

  try {
    const apiUrl = new URL(CONFIGURED_API_URL, window.location.origin)
    const loopbackHosts = new Set(['localhost', '127.0.0.1', '::1'])

    if (loopbackHosts.has(apiUrl.hostname)) {
      const browserIsLocal = loopbackHosts.has(window.location.hostname)
      const frontendUsesDefaultDevPort = window.location.port === '3000'

      if (!browserIsLocal) {
        apiUrl.hostname = window.location.hostname
        apiUrl.protocol = window.location.protocol
      }

      apiUrl.port = process.env.NEXT_PUBLIC_API_PORT ||
        (frontendUsesDefaultDevPort ? '8000' : '8098')
    }

    return `${apiUrl.origin}${apiUrl.pathname}`.replace(/\/+$/, '')
  } catch {
    return CONFIGURED_API_URL.replace(/\/+$/, '')
  }
}

// ─── Token storage ──────────────────────────────────────────

function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('access_token')
}

function setTokens(access: string, refresh: string | null) {
  if (typeof window === 'undefined') return
  localStorage.setItem('access_token', access)
  if (refresh) localStorage.setItem('refresh_token', refresh)
}

function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('refresh_token')
}

/** Remembered admin session while impersonating, so the bar can restore it. */
const ADMIN_SESSION_KEY = 'impersonation_admin'

export interface AdminSession {
  access: string
  refresh: string
}

export function getAdminSession(): AdminSession | null {
  if (typeof window === 'undefined') return null
  const raw = localStorage.getItem(ADMIN_SESSION_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as AdminSession
  } catch {
    return null
  }
}

/** Superadmin support tool: reactivate as another user without their password.
 *  The admin's own tokens are parked so "Return to admin" needs no login. */
export async function impersonateUser(userId: number): Promise<{ username: string }> {
  const resp = await apiFetch<{
    user: { id: number; username: string }
    access: string
    refresh: string
    admin_access: string
    admin_refresh: string
  }>(`/api/auth/impersonate/${userId}/`, { method: 'POST' })
  localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify({
    access: resp.admin_access,
    refresh: resp.admin_refresh,
  }))
  setTokens(resp.access, resp.refresh)
  return resp.user
}

/** Drop the impersonated session and become the admin again. */
export function returnToAdmin(): boolean {
  const admin = getAdminSession()
  if (!admin) return false
  setTokens(admin.access, admin.refresh)
  localStorage.removeItem(ADMIN_SESSION_KEY)
  return true
}

/** Forget any parked admin session (used on logout). */
export function clearAdminSession() {
  if (typeof window !== 'undefined') localStorage.removeItem(ADMIN_SESSION_KEY)
}

function clearTokens() {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('access_token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem(ADMIN_SESSION_KEY)
  }
}

/** Store JWTs handed over by the OIDC (Authentik) login handoff route. */
export function storeTokens(access: string, refresh: string): void {
  setTokens(access, refresh)
}

// ─── Auth helpers ───────────────────────────────────────────

/** Exchange credentials for JWT tokens. */
export async function loginJwt(
  username: string,
  password: string,
): Promise<boolean> {
  const resp = await fetch(`${getApiBaseUrl()}/api/auth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  if (!resp.ok) return false
  const data = await resp.json()
  setTokens(data.access, data.refresh)
  return true
}

/** Refresh the access token using the refresh token. */
async function refreshAccessToken(): Promise<string | null> {
  const refresh = getRefreshToken()
  if (!refresh) return null
  const resp = await fetch(`${getApiBaseUrl()}/api/auth/token/refresh/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh }),
  })
  if (!resp.ok) {
    clearTokens()
    return null
  }
  const data = await resp.json()
  setTokens(data.access, data.refresh || refresh)
  return data.access
}

export async function logoutJwt(): Promise<void> {
  clearTokens()
}

/** Features the login screen needs before the user is authenticated. */
export interface AuthConfig {
  sso_enabled: boolean
  sso_login_url: string | null
}

/**
 * Fetch public auth capabilities (whether Council SSO is configured).
 * Unauthenticated by design — the login page has no token yet. Returns a
 * conservative default if the backend is unreachable, so a network blip can
 * never hide the password form.
 */
export async function fetchAuthConfig(): Promise<AuthConfig> {
  try {
    const resp = await fetch(`${getApiBaseUrl()}/api/auth/config/`, {
      headers: { Accept: 'application/json' },
    })
    if (!resp.ok) throw new Error(`API: ${resp.status}`)
    const data = await resp.json()
    return {
      sso_enabled: Boolean(data.sso_enabled),
      sso_login_url: data.sso_login_url ?? null,
    }
  } catch {
    return { sso_enabled: false, sso_login_url: null }
  }
}

/** In-flight auth check, shared so several components mounting together do
 *  not each spend a round trip on /api/auth/me/. */
let authCheckInFlight: Promise<User | null> | null = null

export function checkJwtAuth(): Promise<User | null> {
  if (!authCheckInFlight) {
    authCheckInFlight = fetchCurrentUser().finally(() => {
      authCheckInFlight = null
    })
  }
  return authCheckInFlight
}

async function fetchCurrentUser(): Promise<User | null> {
  const token = getAccessToken()
  if (!token) return null
  try {
    return await apiFetch<User>('/api/auth/me/')
  } catch {
    const newToken = await refreshAccessToken()
    if (!newToken) return null
    return await apiFetch<User>('/api/auth/me/')
  }
}

/** Generic DRF paginated response. */
interface PaginatedResponse<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

function isPaginated(data: unknown): data is PaginatedResponse<unknown> {
  return typeof data === 'object' && data !== null &&
    'results' in data && Array.isArray((data as PaginatedResponse<unknown>).results)
}

/** Fetch with JWT auth header. Returns parsed JSON (unwraps DRF pagination
 *  unless `unwrapPaginated` is false — needed for custom envelopes that also
 *  carry a `results` array, e.g. /api/complaints/). */
async function apiFetch<T>(
  path: string,
  opts: RequestInit = {},
  { unwrapPaginated = true }: { unwrapPaginated?: boolean } = {},
): Promise<T> {
  let token = getAccessToken()
  if (!token) throw new Error('Not authenticated')

  const isFormData = typeof FormData !== 'undefined' && opts.body instanceof FormData
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    Authorization: `Bearer ${token}`,
    ...(opts.headers as Record<string, string> || {}),
  }

  const resp = await fetch(`${getApiBaseUrl()}${path}`, { ...opts, headers })

  // Retry with refreshed token on 401
  if (resp.status === 401 && !(opts.headers as Record<string, string>)?.['x-retry']) {
    const newToken = await refreshAccessToken()
    if (newToken) {
      token = newToken
      const retryResp = await fetch(`${getApiBaseUrl()}${path}`, {
        ...opts,
        headers: { ...headers, Authorization: `Bearer ${newToken}` },
      })
      if (!retryResp.ok) {
        throw new Error(`API: ${retryResp.status}`)
      }
      const text = await retryResp.text()
      const json = text ? JSON.parse(text) : {}
      return (unwrapPaginated && isPaginated(json) ? json.results : json) as T
    }
  }

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}))
    // Django REST Framework reports `detail`; this app reports `error`,
    // and validation failures arrive as a list of `errors`.
    const message = err.detail || err.error || err.errors?.join(' ') || ''
    throw new Error(`API: ${resp.status}${message ? ` ${message}` : ''}`)
  }

  const text = await resp.text()
  if (!text) return {} as T
  const json = JSON.parse(text)
  return (unwrapPaginated && isPaginated(json) ? json.results : json) as T
}

// ─── Typed API functions ─────────────────────────────────────

export interface CategoryCrumb {
  id: number
  title: string
  slug: string
  /** False when the folder is closed to the caller: show it, don't link it. */
  can_view: boolean
}

export interface Category {
  id: number
  title: string
  slug: string
  description: string
  is_published: boolean
  ordering: number
  children: Category[]
  file_count: number
  total_file_count: number
  can_view: boolean
  /** Folder is rendered as a photo album, not a list of file cards. */
  is_gallery: boolean
  /** Tile image: the chosen cover photo, else the first image in the folder. */
  cover_url: string | null
  /** Id of the chosen cover photo, or null when none was set. */
  cover_file_id: number | null
  /** Sealed meeting archive: members open it once the meeting ends. */
  is_archive?: boolean
  /** When the folder was sealed, or null while still being staged. */
  archived_at?: string | null
  /** Retention date — the archive is reviewed for purging after this. */
  retain_until?: string | null
  /** Sealed and past `retain_until`: an admin may purge it. */
  retention_expired?: boolean
  /** Enclosing folders, outermost first. Detail responses only. */
  breadcrumbs?: CategoryCrumb[]
}

export interface StoredFile {
  id: number
  title: string
  slug: string
  description: string
  /** Short line under the photo in a gallery; empty for ordinary files. */
  caption: string
  storage: 'local' | 'external'
  local_file: string
  external_url: string
  filesize: number
  mime_type: string
  is_published: boolean
  download_count: number
  created: string
  modified: string
  preview_kind: 'pdf' | 'image' | 'audio' | 'video' | 'download'
  /** Lower-case extension without the dot; titles carry no extension. */
  extension: string
  can_download: boolean
  rating_avg: number | null
  rating_count: number
  comment_count: number
  category?: { id: number; title: string; slug: string }
}

export interface Comment {
  id: number
  user: User
  text: string
  is_approved: boolean
  created: string
}

export interface Rating {
  id: number
  user: User
  value: number
}

export interface User {
  id: number
  username: string
  first_name: string
  last_name: string
  email: string
  groups: string[]
  is_staff: boolean
  is_superuser: boolean
  avatar: string
  capabilities: Capabilities
  features: PortalFeatures
  /** Which deployment answered: lets the UI warn on training/staging. */
  environment: PortalEnvironment
  active_team: ActiveTeam | null
  must_change_password: boolean
}

export interface PortalEnvironment {
  name: string
  is_production: boolean
  training_mode: boolean
}

export interface Capabilities {
  view_teams: boolean
  manage_teams: boolean
  share_files: boolean
  comment_on_files: boolean
  rate_files: boolean
  edit_employee_numbers: boolean
  manage_access: boolean
  manage_content: boolean
  view_meetings: boolean
  manage_meetings: boolean
  archive_meetings: boolean
  view_platform_stats: boolean
  /** Staff and committee owners may open the Document Management health
   *  panel; owners see a report scoped to their own committees. */
  view_document_health: boolean
  view_complaints: boolean
  escalate_complaints: boolean
  use_service_requests: boolean
  switch_wards: boolean
}

export type CapabilityKey = keyof Capabilities

/** Switchable modules returned by /api/auth/me. A false value means either
 *  the module is off for this deployment or the user is not entitled. */
export type PortalFeature =
  | 'resources'
  | 'committees'
  | 'profiles'
  | 'content_management'
  | 'sharing'
  | 'comments'
  | 'ratings'
  | 'calendar'
  | 'archive'
  | 'complaints'
  | 'service_requests'
  | 'analytics'
  | 'document_health'
  | 'access_admin'

export type PortalFeatures = Record<PortalFeature, boolean>

export interface ActiveTeam {
  id: number
  name: string
  slug: string
}

/** True for the platform superadmin — the only role allowed to create
 *  users, resources, and committees. */
export function isAdmin(user: User | null): boolean {
  return Boolean(user?.capabilities.manage_access)
}

/** True when the user may upload/remove content. */
export function canManageContent(user: User | null): boolean {
  return Boolean(user?.capabilities.manage_content)
}

export interface UploadLog {
  id: number
  file: string
  user: User
  action: 'created' | 'replaced'
  uploaded_at: string
}

export interface DownloadLog {
  id: number
  file: string
  user: User | null
  ip_address: string | null
  downloaded_at: string
}

export interface UserActivity {
  id: number
  username: string
  first_name: string
  last_name: string
  is_superuser: boolean
  representation: Representation
  ward: number | null
  date_joined: string
  last_login: string | null
  download_count: number
  upload_count: number
}

export interface ActivityEvent {
  id: string
  type: 'download' | 'upload'
  user_id: number | null
  username: string
  file: string
  at: string
}

export interface UserActivityReport {
  users: UserActivity[]
  timeline: ActivityEvent[]
}

export interface StatsSummary {
  total_downloads: number
  total_uploads: number
  top_files: { id: number; title: string; download_count: number }[]
}

/** Document Management health. Documents are the core of ECoP, so this
 *  intentionally carries no complaint/CMS figures. */
export interface DocumentHealth {
  generated_at: string
  /** `all` for staff, `committee` for a committee owner. */
  scope: 'all' | 'committee'
  totals: {
    documents: number
    categories: number
    meetings: number
    upcoming_meetings: number
    storage_bytes: number
  }
  health: {
    /** null for a committee-scoped viewer: the figure is portal-wide. */
    unfiled_documents: number | null
    empty_categories: number
    meetings_without_records: number
    never_downloaded: number
    duplicate_category_groups: number
  }
  duplicate_categories: {
    key: string
    team: number | null
    parent: number | null
    members: { id: number; title: string; slug: string; documents: number }[]
  }[]
  meetings_missing_records: {
    id: number
    title: string
    starts_at: string
    team: string | null
  }[]
  recent_uploads: {
    id: number
    file_id: number
    file_title: string
    action: string
    username: string | null
    uploaded_at: string
  }[]
  coverage: {
    team_id: number
    team_name: string
    team_slug: string
    documents: number
    categories: number
    meetings: number
  }[]
  unassigned: { documents: number; categories: number } | null
  /** Earliest recorded download, or null when DownloadLog has never been
   *  written — lets the UI distinguish "no downloads" from "no history". */
  download_history_since: string | null
}

// ─── Content type resolution ───────────────────────────────

export interface ContentTypeMap {
  storedfile: number
  category: number
}

export async function fetchContentTypes(): Promise<ContentTypeMap> {
  return apiFetch<ContentTypeMap>('/api/files/content-types/')
}

// ─── Category endpoints ─────────────────────────────────────

/**
 * Root resource categories.
 *
 * Defaults to only the ones the caller may open. Pass `includeLocked` to
 * receive every published root with `can_view` set, for surfaces that show
 * denied committees as locked instead of hiding them.
 */
export async function fetchRootCategories(
  { includeLocked = false }: { includeLocked?: boolean } = {},
): Promise<Category[]> {
  const query = includeLocked ? '?include_locked=1' : ''
  return apiFetch<Category[]>(`/api/categories/${query}`)
}

export async function fetchCategory(slug: string): Promise<Category & {
  files: StoredFile[]
}> {
  return apiFetch<Category & { files: StoredFile[] }>(`/api/categories/${slug}/`)
}

// ─── File endpoints ─────────────────────────────────────────

export async function fetchFiles(category?: string): Promise<StoredFile[]> {
  const qs = category ? `?category=${category}` : ''
  return apiFetch<StoredFile[]>(`/api/files/${qs}`)
}

/** Search files by title/description — ACL-filtered server-side. */
export async function searchFiles(query: string): Promise<StoredFile[]> {
  const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''
  return apiFetch<StoredFile[]>(`/api/files/${qs}`)
}

export async function fetchFile(id: string | number): Promise<StoredFile> {
  return apiFetch<StoredFile>(`/api/files/${id}/`)
}

/**
 * Resolve a file download: external files return `{url}`, local files
 * stream raw bytes (not JSON) — callers should then use downloadFileBlob.
 */
export async function downloadFile(id: number): Promise<{ url?: string }> {
  const request = (token: string) => fetch(
    `${getApiBaseUrl()}/api/files/${id}/download/`,
    { headers: { Authorization: `Bearer ${token}` } },
  )

  const token = getAccessToken()
  if (!token) throw new Error('Not authenticated')

  let response = await request(token)
  if (response.status === 401) {
    const refreshed = await refreshAccessToken()
    if (!refreshed) throw new Error('Not authenticated')
    response = await request(refreshed)
  }
  if (!response.ok) {
    throw new Error(`Download failed (${response.status})`)
  }

  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    return response.json()
  }
  return {}
}

// ─── Content management (admin & staff) ─────────────────────

export interface UploadInput {
  file: File
  /** Optional file category. Omit to file it in the root Files area. */
  category?: string
  title?: string
  description?: string
}

/** Upload a file, optionally into a category. Requires admin/staff. */
export async function uploadFile(input: UploadInput): Promise<StoredFile> {
  const form = new FormData()
  form.append('file', input.file)
  if (input.category) form.append('category', input.category)
  if (input.title) form.append('title', input.title)
  if (input.description) form.append('description', input.description)
  return apiFetch<StoredFile>('/api/files/upload/', {
    method: 'POST',
    body: form,
  })
}

/**
 * Replace a file's payload in place. The id, slug, title and every existing
 * link to the file stay exactly as they were — only the bytes change.
 */
export async function replaceFile(id: number, file: File): Promise<StoredFile> {
  const form = new FormData()
  form.append('file', file)
  return apiFetch<StoredFile>(`/api/files/${id}/replace/`, {
    method: 'POST',
    body: form,
  })
}

/**
 * File selected documents into an archive folder. Titles and slugs are
 * untouched, so existing links keep working. Requires admin/staff.
 */
export async function moveFilesToArchive(
  ids: number[],
  category: string,
): Promise<{ moved: number; category: string }> {
  return apiFetch<{ moved: number; category: string }>(
    '/api/files/move-to-archive/',
    { method: 'POST', body: JSON.stringify({ ids, category }) },
  )
}

/**
 * Delete an expired archive folder and its payloads. The backend refuses
 * unless the folder is sealed and past its retention date.
 */
export async function purgeArchive(slug: string): Promise<{
  purged: boolean
  files_deleted: number
  subfolders_deleted: number
}> {
  return apiFetch(`/api/categories/${slug}/purge/`, {
    method: 'POST',
  })
}

/** Permanently delete a file. Requires admin/staff on the backend. */
export async function deleteFile(id: number): Promise<void> {
  await apiFetch(`/api/files/${id}/`, { method: 'DELETE' })
}

/** Delete several files in one request. Requires admin/staff. */
export async function deleteFiles(ids: number[]): Promise<{ deleted: number }> {
  return apiFetch<{ deleted: number }>('/api/files/bulk-delete/', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  })
}

export interface CreateCollectionInput {
  title: string
  parent?: string
  description?: string
  /** Open a manual archive folder: files are filed in by hand, then sealed. */
  isArchive?: boolean
}

/** Create a resource category. Requires admin/staff on the backend. */
export async function createCategory(
  input: CreateCollectionInput,
): Promise<Category> {
  const body: Record<string, unknown> = { title: input.title }
  if (input.parent) body.parent = input.parent
  if (input.description) body.description = input.description
  if (input.isArchive) body.is_archive = true

  return apiFetch<Category>('/api/categories/', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

/** Seal an archive folder — starts its 12-month retention clock. */
export async function sealArchive(slug: string): Promise<Category> {
  return apiFetch<Category>(`/api/categories/${slug}/seal/`, {
    method: 'POST',
  })
}

/** Delete a resource category and its contents. Requires admin/staff on the backend. */
export async function deleteCategory(slug: string): Promise<void> {
  await apiFetch(`/api/categories/${slug}/`, { method: 'DELETE' })
}

/**
 * Set the folder's gallery flag and/or cover photo.
 *
 * Narrow on purpose: titles and ACL are edited in Django admin, where their
 * consequences are visible. This exists so a cover can be chosen while
 * looking at the photographs.
 */
export async function updateCategoryPresentation(
  slug: string,
  input: { isGallery?: boolean; coverFileId?: number | null },
): Promise<Category> {
  const body: Record<string, unknown> = {}
  if (input.isGallery !== undefined) body.is_gallery = input.isGallery
  if (input.coverFileId !== undefined) body.cover_file = input.coverFileId

  return apiFetch<Category>(`/api/categories/${slug}/`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

/** Download a local file's bytes with JWT auth (endpoint streams, not JSON). */
/** Local image served inline (no download log); used for in-card previews. */
export async function fetchInlineFileBlob(id: number): Promise<Blob> {
  let token = getAccessToken()
  if (!token) throw new Error('Not authenticated')
  let resp = await fetch(`${getApiBaseUrl()}/api/files/${id}/inline/`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (resp.status === 401) {
    const refreshed = await refreshAccessToken()
    if (refreshed) {
      token = refreshed
      resp = await fetch(`${getApiBaseUrl()}/api/files/${id}/inline/`, {
        headers: { Authorization: `Bearer ${token}` },
      })
    }
  }
  if (!resp.ok) throw new Error(`API: ${resp.status}`)
  return resp.blob()
}

export async function downloadFileBlob(id: number): Promise<Blob> {
  const request = (token: string) => fetch(
    `${getApiBaseUrl()}/api/files/${id}/download/`,
    { headers: { Authorization: `Bearer ${token}` } },
  )

  const token = getAccessToken()
  if (!token) throw new Error('Not authenticated')

  let response = await request(token)
  if (response.status === 401) {
    const refreshed = await refreshAccessToken()
    if (!refreshed) throw new Error('Not authenticated')
    response = await request(refreshed)
  }
  if (!response.ok) {
    throw new Error(`Download failed (${response.status})`)
  }
  return response.blob()
}

// ─── Comment endpoints ─────────────────────────────────────

export async function fetchComments(
  contentTypeId: number,
  objectId: number,
): Promise<Comment[]> {
  return apiFetch<Comment[]>(
    `/api/comments/?content_type=${contentTypeId}&object_id=${objectId}`,
  )
}

export async function postComment(
  contentTypeId: number,
  objectId: number,
  text: string,
): Promise<Comment> {
  return apiFetch<Comment>('/api/comments/', {
    method: 'POST',
    body: JSON.stringify({ content_type: contentTypeId, object_id: objectId, text }),
  })
}

// ─── Rating endpoints ──────────────────────────────────────

export async function postRating(
  contentTypeId: number,
  objectId: number,
  value: number,
): Promise<Rating> {
  return apiFetch<Rating>('/api/ratings/', {
    method: 'POST',
    body: JSON.stringify({ content_type: contentTypeId, object_id: objectId, value }),
  })
}

// ─── Admin stats ───────────────────────────────────────────

export async function fetchStatsSummary(): Promise<StatsSummary> {
  return apiFetch<StatsSummary>('/api/admin/stats/summary/')
}

export async function fetchDocumentHealth(): Promise<DocumentHealth> {
  return apiFetch<DocumentHealth>('/api/admin/stats/document-health/')
}

export async function fetchDownloadLogs(): Promise<DownloadLog[]> {
  return apiFetch<DownloadLog[]>('/api/admin/stats/downloads/')
}

export async function fetchUploadLogs(): Promise<UploadLog[]> {
  return apiFetch<UploadLog[]>('/api/admin/stats/uploads/')
}

/** Per-user history, optionally narrowed to one user with `userId`. */
export async function fetchUserActivity(userId?: number): Promise<UserActivityReport> {
  const query = userId == null ? '' : `?user=${userId}`
  return apiFetch<UserActivityReport>(`/api/admin/stats/user-activity/${query}`)
}

// ─── Complaints (CMS gateway, ward-filtered server-side) ────

export interface Complaint {
  id: number
  reference_number: string
  subject: string
  status: string
  priority: string | null
  ward: number | null
  area: string | null
  department: string | null
  issue_type: string | null
  description: string | null
  received_channel: string | null
  date_reported: string | null
  created_at: string
}

export interface MyComplaints {
  ward: number | null
  /** Rows returned in this page. */
  count: number
  /** Every matching row in the CMS — larger than `count` once a ward
   *  exceeds the gateway's page limit. */
  total: number
  results: Complaint[]
  team: { id: number; name: string } | null
}

/** The logged-in user's ward complaints (filtering happens in Django). */
export async function fetchMyComplaints(): Promise<MyComplaints> {
  // Keep the envelope: it carries ward/count alongside the results array.
  return apiFetch<MyComplaints>('/api/complaints/', {}, { unwrapPaginated: false })
}

export interface CreateComplaintPayload {
  title: string
  description: string
  /** Required: the Supabase columns are NOT NULL with no default. */
  category: string
  location_address: string
  issue_type?: string
  assigned_department?: string
  priority?: 'normal' | 'urgent'
  /** Optional evidence: stored in the complaint-images bucket. */
  photo?: File | null
  latitude?: number | null
  longitude?: number | null
}

/** Log a complaint against the caller's ward.

 * Multipart when a photo is attached — DRF reads the same serializer from
 * either body, and apiFetch omits Content-Type for FormData so the browser
 * can set its own boundary. */
export async function createComplaint(
  payload: CreateComplaintPayload,
): Promise<Complaint> {
  const { photo, ...rest } = payload
  if (!photo) {
    return apiFetch<Complaint>('/api/complaints/', {
      method: 'POST',
      body: JSON.stringify(rest),
    })
  }

  const form = new FormData()
  for (const [key, value] of Object.entries(rest)) {
    if (value === undefined || value === null || value === '') continue
    form.append(key, String(value))
  }
  form.append('photo', photo)
  return apiFetch<Complaint>('/api/complaints/', {
    method: 'POST',
    body: form,
  })
}

/** Escalate a complaint older than the server's escalation window. */
export async function escalateComplaint(
  complaintId: number,
  reason = '',
): Promise<Complaint> {
  return apiFetch<Complaint>(`/api/complaints/${complaintId}/escalate/`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

// ─── Shared links ──────────────────────────────────────────

export interface SharedLinkFile {
  id: number
  title: string
  description: string
  storage: 'local' | 'external'
  external_url: string
  filesize: number
  mime_type: string
  preview_kind: 'pdf' | 'image' | 'audio' | 'video' | 'download'
  extension?: string
}

export interface SharedLink {
  token: string
  file: SharedLinkFile
  created_by: User | null
  created_at: string
  expires_at: string | null
  has_password: boolean
  is_active: boolean
}

export async function createShareLink(
  fileId: number,
  options: { expiresInHours?: number | null; password?: string } = {},
): Promise<SharedLink> {
  return apiFetch<SharedLink>(`/api/files/${fileId}/share/`, {
    method: 'POST',
    body: JSON.stringify({
      expires_in_hours: options.expiresInHours,
      password: options.password ?? '',
    }),
  })
}

export async function fetchShareLinks(): Promise<SharedLink[]> {
  return apiFetch<SharedLink[]>('/api/shared-links/')
}

export async function revokeShareLink(token: string): Promise<void> {
  await apiFetch(`/api/shared-links/${token}/`, { method: 'DELETE' })
}

/** Thrown when a share link needs (or has the wrong) password. */
export class SharePasswordRequiredError extends Error {
  constructor() {
    super('Password required')
    this.name = 'SharePasswordRequiredError'
  }
}

/** Public URL of a share's payload; inline=true streams for preview. */
export function sharedDownloadUrl(
  token: string,
  password?: string,
  inline = false,
): string {
  const params = new URLSearchParams()
  if (password) params.set('password', password)
  if (inline) params.set('inline', '1')
  const qs = params.toString()
  return `${getApiBaseUrl()}/api/shared/${token}/download/${qs ? `?${qs}` : ''}`
}

/** Fetch a public share (no JWT required). */
export async function fetchSharedLink(
  token: string,
  password?: string,
): Promise<SharedLink> {
  const params = new URLSearchParams()
  if (password) params.set('password', password)
  const qs = params.toString()
  const resp = await fetch(`${getApiBaseUrl()}/api/shared/${token}/${qs ? `?${qs}` : ''}`)

  if (resp.status === 401) {
    const data = await resp.json().catch(() => ({}))
    if (data.password_required) throw new SharePasswordRequiredError()
  }
  if (!resp.ok) throw new Error('This share link is invalid or has expired.')
  return resp.json()
}

// ─── Teams (multi-tenancy) ─────────────────────────────────

export type TeamRole = 'owner' | 'admin' | 'member'

export interface TeamMember {
  user_id: number
  username: string
  last_name: string
  /** First letters of each given name, e.g. "AJJ". */
  initials: string
  /** Surname first, e.g. "Brits, A.J.J." */
  display_name: string
  party: string
  party_abbreviation: string
  capacity: string
  ward: number | null
  ward_code: string
  cell_number: string
  email: string
  /** Absolute URL of the councillor's photo, or null when none is set. */
  avatar: string | null
  role: TeamRole
  joined_at: string
}

export interface TeamSummary {
  id: number
  name: string
  slug: string
}

export interface Team {
  id: number
  name: string
  slug: string
  created_at: string
  /** Parent committee id, or null for a top-level committee. */
  parent: number | null
  /** Name of the parent committee, when there is one. */
  parent_name: string | null
  /** Direct sub-committees, one level deep. */
  children: TeamSummary[]
  role: TeamRole | null
  /** Server-computed: owner, committee admin, or platform admin. */
  can_manage: boolean
  member_count: number
  members: TeamMember[]
}

export async function fetchTeams(): Promise<Team[]> {
  return apiFetch<Team[]>('/api/teams/')
}

export async function fetchTeam(slug: string): Promise<Team> {
  return apiFetch<Team>(`/api/teams/${slug}/`)
}

export async function createTeam(
  name: string,
  parent?: number | null,
): Promise<Team> {
  return apiFetch<Team>('/api/teams/', {
    method: 'POST',
    body: JSON.stringify({ name, parent: parent ?? null }),
  })
}

export async function switchTeam(slug: string): Promise<Team> {
  return apiFetch<Team>(`/api/teams/${slug}/switch/`, { method: 'POST' })
}

export async function addTeamMember(
  slug: string,
  username: string,
): Promise<TeamMember> {
  return apiFetch<TeamMember>(`/api/teams/${slug}/members/`, {
    method: 'POST',
    body: JSON.stringify({ username }),
  })
}

export async function removeTeamMember(
  slug: string,
  userId: number,
): Promise<void> {
  await apiFetch(`/api/teams/${slug}/members/${userId}/`, {
    method: 'DELETE',
  })
}

// ─── Access control (superadmin) ───────────────────────────

/** Mirrors UserProfile.Representation; blank when no seat is recorded. */
export type Representation = '' | 'ward' | 'pr'

/** Roster grouping shown in Access Control; descriptive, not access-bearing. */
export type GroupCategory =
  | '' | 'mayor' | 'speaker' | 'whip' | 'mmc' | 'mpac'
  | 'ward_councillor' | 'pr_councillor' | 'executive_director'
  | 'manager' | 'official' | 'technical_support' | 'other'

export const GROUP_CATEGORY_LABELS: Record<GroupCategory, string> = {
  '': '—',
  mayor: 'Mayor',
  speaker: 'Speaker',
  whip: 'Chief Whip',
  mmc: 'MMC',
  mpac: 'MPAC',
  ward_councillor: 'Ward Councillor',
  pr_councillor: 'PR Councillor',
  executive_director: 'Executive Director',
  manager: 'Manager',
  official: 'Official',
  technical_support: 'Technical Support',
  other: 'Other',
}

export interface UserAccess {
  id: number
  username: string
  first_name: string
  last_name: string
  email: string
  employee_number: string | null
  cell_number: string | null
  ward: number | null
  representation: Representation
  /** Ward currently selected for CCMS/service requests (switchers only). */
  active_ward: number | null
  group_category: GroupCategory
  /** Absolute URL of the user's photo, or null when none is set. */
  avatar: string | null
  must_change_password: boolean
  is_superuser: boolean
  capabilities: Capabilities
}

export interface CreateUserPayload {
  username: string
  email?: string
  employee_number?: string
  cell_number?: string
  first_name?: string
  last_name?: string
}

export interface CreatedUserAccess extends UserAccess {
  default_password: string
}

export async function createUser(
  data: CreateUserPayload,
): Promise<CreatedUserAccess> {
  return apiFetch<CreatedUserAccess>('/api/access/users/', {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

/** `search` is matched server-side against username, name, email, employee
 *  and cell numbers. */
export async function fetchUserAccess(search = ''): Promise<UserAccess[]> {
  const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ''
  return apiFetch<UserAccess[]>(`/api/access/users/${query}`)
}

export type UserAccessChanges = Partial<Capabilities> & {
  employee_number?: string
  cell_number?: string
  ward?: number | null
  group_category?: GroupCategory
  /** Renaming is an access-manager action, not self-service. */
  username?: string
}

export async function updateUserAccess(
  userId: number,
  changes: UserAccessChanges,
): Promise<UserAccess> {
  return apiFetch<UserAccess>(`/api/access/users/${userId}/`, {
    method: 'PATCH',
    body: JSON.stringify(changes),
  })
}

// ─── Own profile ───────────────────────────────────────────

export interface Profile {
  id: number
  username: string
  email: string
  employee_number: string | null
  cell_number: string
  bio: string
  avatar: string | null
  group_category: GroupCategory
  /** True while the account is still in onboarding (forced change pending). */
  must_change_password: boolean
}

export async function fetchProfile(): Promise<Profile> {
  return apiFetch<Profile>('/api/profile/')
}

export interface ProfileUpdate {
  username?: string
  email?: string
  cell_number?: string
  bio?: string
  avatar?: File
}

export async function updateProfile(data: ProfileUpdate): Promise<Profile> {
  const form = new FormData()
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null) continue
    form.append(key, value)
  }
  return apiFetch<Profile>('/api/profile/', { method: 'PATCH', body: form })
}

/** `currentPassword` is only needed once onboarding is complete. */
export async function changePassword(
  newPassword: string,
  currentPassword?: string,
): Promise<void> {
  await apiFetch('/api/profile/password/', {
    method: 'POST',
    body: JSON.stringify({
      new_password: newPassword,
      ...(currentPassword ? { current_password: currentPassword } : {}),
    }),
  })
}

export interface WorkingWard {
  /** The ward on the profile, or null. */
  ward: number | null
  /** The ward complaints/service requests are scoped to right now. */
  active_ward: number | null
  can_switch: boolean
}

export async function fetchWorkingWard(): Promise<WorkingWard> {
  return apiFetch<WorkingWard>('/api/profile/ward/')
}

export async function setWorkingWard(ward: number | null): Promise<WorkingWard> {
  return apiFetch<WorkingWard>('/api/profile/ward/', {
    method: 'POST',
    body: JSON.stringify({ ward }),
  })
}

// ─── Calendar ──────────────────────────────────────────────

export type MeetingScope = 'mine' | 'all'

export interface Meeting {
  id: number
  title: string
  description: string
  location: string
  starts_at: string
  ends_at: string | null
  team: number | null
  team_name: string
  category: number | null
  category_title: string | null
  category_slug: string | null
  /** Resources folder holding the meeting's documents — the explicit
   *  collection, or the committee root when none is linked. */
  folder_title: string | null
  folder_slug: string | null
  /** Sealed per-meeting archive folder, when the caller may open it. */
  archive_slug: string | null
  archived_at: string | null
  archive_file_count: number
  /** True when the caller may open the meeting's collection. */
  can_open_folder: boolean
  /** Every document attached to the meeting that the caller may open. */
  /** Full file payloads, same shape as the Resources folder listing. */
  attachments: StoredFile[]
  /** First attachment — kept so existing links keep working now that a
   *  meeting can hold several documents. */
  file: number | null
  file_title: string | null
  attendees: number[]
  attendee_names: string[]
  groups: number[]
  group_names: string[]
  is_mine: boolean
  created_at: string
}

export interface MeetingPayload {
  title: string
  description?: string
  location?: string
  starts_at: string
  ends_at?: string | null
  team?: number | null
  /** File ids to attach. Each must be visible to the caller. */
  file_ids?: number[]
}

export async function fetchMeetings(
  scope: MeetingScope = 'all',
  includePast = false,
  date?: string,
): Promise<Meeting[]> {
  const params = new URLSearchParams()
  if (scope === 'mine') params.set('scope', 'mine')
  if (includePast) params.set('include_past', '1')
  if (date) params.set('date', date)
  const qs = params.toString()
  return apiFetch<Meeting[]>(`/api/meetings/${qs ? `?${qs}` : ''}`)
}

export async function fetchMeeting(id: number): Promise<Meeting> {
  return apiFetch<Meeting>(`/api/meetings/${id}/`)
}

export async function createMeeting(payload: MeetingPayload): Promise<Meeting> {
  return apiFetch<Meeting>('/api/meetings/', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function deleteMeeting(id: number): Promise<void> {
  await apiFetch(`/api/meetings/${id}/`, { method: 'DELETE' })
}

export async function updateMeeting(
  id: number,
  payload: Partial<MeetingPayload>,
): Promise<Meeting> {
  return apiFetch<Meeting>(`/api/meetings/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

// ─── Complaints replies ─────────────────────────────────────

export interface ReportReply {
  created_at: string
  body: string
  from_staff: boolean
  author_name: string
}

export async function fetchComplaintReplies(complaintId: number): Promise<ReportReply[]> {
  return await apiFetch<ReportReply[]>(`/api/complaints/${complaintId}/replies/`)
}

export async function sendComplaintReply(
  complaintId: number,
  body: string,
): Promise<unknown> {
  return await apiFetch(`/api/complaints/${complaintId}/reply/`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  })
}

// ─── Councillor service requests ───────────────────────────

export interface ServiceRequest {
  id: string
  reference_number: string
  subject: string
  directorate: string
  department: string
  description: string
  service_address: string
  required_service_date: string | null
  ward_number: string
  latitude: number | null
  longitude: number | null
  status: string
  priority: string
  created_by_name: string
  created_by_username: string
  assigned_department: string | null
  assigned_to_name: string | null
  assigned_at: string | null
  completed_at: string | null
  cancellation_reason: string | null
  rejection_reason: string | null
  completion_note: string | null
  created_at: string
  updated_at: string
}

export interface ServiceRequestMessage {
  id: string
  sender_type: 'councillor' | 'agent' | 'system'
  sender_portal_user_id: number | null
  sender_name: string
  message: string
  created_at: string
}

export interface ServiceRequestStatusHistory {
  id: string
  from_status: string | null
  to_status: string
  changed_by_name: string | null
  note: string | null
  created_at: string
}

export interface ServiceRequestAttachment {
  id: string
  file_name: string
  file_type: string | null
  file_size_bytes: number | null
  storage_path: string
  file_url: string | null
  created_at: string
}

export interface ServiceRequestThread {
  request: ServiceRequest
  messages: ServiceRequestMessage[]
  status_history: ServiceRequestStatusHistory[]
  attachments: ServiceRequestAttachment[]
}

export async function fetchServiceRequests(): Promise<{ ward: number | null; count: number; results: ServiceRequest[] }> {
  return await apiFetch('/api/service-requests/', {}, { unwrapPaginated: false })
}

export async function fetchServiceRequestThread(requestId: string): Promise<ServiceRequestThread> {
  return await apiFetch(`/api/service-requests/${requestId}/`)
}

export interface CreateServiceRequestPayload {
  subject: string
  directorate: string
  department: string
  description: string
  service_address: string
  required_service_date?: string | null
  latitude?: number | null
  longitude?: number | null
  attachments?: File[]
}

export async function createServiceRequest(payload: CreateServiceRequestPayload): Promise<ServiceRequest> {
  const { attachments, ...rest } = payload
  if (!attachments?.length) {
    return await apiFetch('/api/service-requests/', {
      method: 'POST',
      body: JSON.stringify(rest),
    })
  }
  const form = new FormData()
  for (const [key, value] of Object.entries(rest)) {
    if (value !== undefined && value !== null && value !== '') {
      form.append(key, String(value))
    }
  }
  for (const attachment of attachments) {
    form.append('attachments', attachment)
  }
  return await apiFetch('/api/service-requests/', { method: 'POST', body: form })
}

export async function sendServiceRequestMessage(requestId: string, message: string): Promise<ServiceRequestMessage> {
  return await apiFetch(`/api/service-requests/${requestId}/messages/`, {
    method: 'POST',
    body: JSON.stringify({ message }),
  })
}