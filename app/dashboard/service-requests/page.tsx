'use client'

import { useEffect, useState } from 'react'
import {
  createServiceRequest,
  fetchServiceRequestThread,
  fetchServiceRequests,
  sendServiceRequestMessage,
  type ServiceRequest,
  type ServiceRequestThread,
} from '@/lib/api'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Plus,
  MapPin,
  CalendarDays,
  Building,
  MessageSquare,
  Paperclip,
  Loader2,
  X,
  RefreshCw,
  Clock,
  CheckCircle2,
} from 'lucide-react'
import { formatDate, formatDateTime } from '@/lib/utils'

const DIRECTORATES: Record<string, string[]> = {
  'Technical Services': [
    'Electrical', 'Water Supply', 'Sanitation and Sewerage',
    'Roads and Stormwater',
  ],
  'Environmental & Waste Management': [
    'Waste Management', 'Environmental Management & Compliance',
    'Parks, Cemeteries & Open Space Management', 'Other',
  ],
  'Community Services': [
    'Disaster and Emergency Management', 'Law Enforcement', 'Traffic Management',
    'Arts and Culture', 'Cemeteries', 'Community Facilities', 'Libraries',
    'Parks and Public Open Spaces', 'Social and Community Development',
    'Sports and Recreation',
  ],
  'Corporate Services': ['Youth Development and Training', 'Human Resources'],
  'Finance': ['Revenue Protection'],
  'Development Planning': [
    'Land Use', 'Spatial Planning', 'Local Economic Development', 'Tourism',
    'Town Planning',
  ],
}

const STATUS_LABELS: Record<string, string> = {
  submitted: 'Submitted',
  assigned: 'Assigned',
  in_progress: 'In progress',
  pending_information: 'Pending information',
  completed: 'Completed',
  closed: 'Closed',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
}

function statusVariant(status: string): 'default' | 'secondary' | 'outline' | 'destructive' {
  if (status === 'completed' || status === 'closed') return 'default'
  if (status === 'cancelled' || status === 'rejected') return 'destructive'
  if (status === 'in_progress' || status === 'assigned') return 'secondary'
  return 'outline'
}

function NewServiceRequestForm({ onCreated }: { onCreated: (request: ServiceRequest) => void }) {
  const [subject, setSubject] = useState('')
  const [directorate, setDirectorate] = useState(Object.keys(DIRECTORATES)[0])
  const [department, setDepartment] = useState(DIRECTORATES[Object.keys(DIRECTORATES)[0]][0])
  const [description, setDescription] = useState('')
  const [address, setAddress] = useState('')
  const [requiredDate, setRequiredDate] = useState('')
  const [attachments, setAttachments] = useState<File[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const changeDirectorate = (value: string) => {
    setDirectorate(value)
    setDepartment(DIRECTORATES[value][0])
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const created = await createServiceRequest({
        subject,
        directorate,
        department,
        description,
        service_address: address,
        required_service_date: requiredDate || null,
        attachments,
      })
      onCreated(created)
    } catch (e) {
      setError((e as Error).message.replace('API: ', ''))
    } finally {
      setSaving(false)
    }
  }

  const fieldClass = 'w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">New service request</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-3">
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div>
            <label className="mb-1 block text-sm font-medium" htmlFor="service-subject">Subject</label>
            <Input id="service-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} required disabled={saving} placeholder="e.g. Grass cutting at community hall" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="service-directorate">Directorate</label>
              <select id="service-directorate" value={directorate} onChange={(e) => changeDirectorate(e.target.value)} className={fieldClass} disabled={saving}>
                {Object.keys(DIRECTORATES).map((item) => <option key={item}>{item}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="service-department">Department</label>
              <select id="service-department" value={department} onChange={(e) => setDepartment(e.target.value)} className={fieldClass} disabled={saving}>
                {DIRECTORATES[directorate].map((item) => <option key={item}>{item}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium" htmlFor="service-description">Request details</label>
            <textarea id="service-description" value={description} onChange={(e) => setDescription(e.target.value)} rows={4} maxLength={4000} required disabled={saving} className={fieldClass} placeholder="Describe the service required, scope and urgency" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="service-address">Address or area</label>
              <Input id="service-address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={255} required disabled={saving} placeholder="Street, stand or area" />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="service-date">Date service required</label>
              <Input id="service-date" type="date" value={requiredDate} onChange={(e) => setRequiredDate(e.target.value)} disabled={saving} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium" htmlFor="service-attachments">Attachments</label>
            <input id="service-attachments" type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" disabled={saving} onChange={(e) => setAttachments(Array.from(e.target.files ?? []))} className={fieldClass} />
            <p className="mt-1 text-xs text-muted-foreground">JPEG, PNG, WebP or PDF. Maximum 10 MB per file.</p>
          </div>
          <Button type="submit" className="w-full" disabled={saving}>
            {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Plus className="mr-2 size-4" />}
            Submit service request
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

export default function ServiceRequestsPage() {
  const [requests, setRequests] = useState<ServiceRequest[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [thread, setThread] = useState<ServiceRequestThread | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadRequests = async (quiet = false) => {
    if (!quiet) setRefreshing(true)
    try {
      const data = await fetchServiceRequests()
      setRequests(data.results)
      setSelectedId((current) => current ?? data.results[0]?.id ?? null)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    let active = true
    fetchServiceRequests()
      .then((data) => {
        if (!active) return
        setRequests(data.results)
        setSelectedId((current) => current ?? data.results[0]?.id ?? null)
        setLoading(false)
      })
      .catch((e) => {
        if (active) setError((e as Error).message)
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!selectedId) return
    let active = true
    const loadThread = async () => {
      try {
        const data = await fetchServiceRequestThread(selectedId)
        if (active) setThread(data)
      } catch (e) {
        if (active) setError((e as Error).message)
      }
    }
    void loadThread()
    const timer = window.setInterval(loadThread, 20_000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [selectedId])

  const onCreated = (created: ServiceRequest) => {
    setRequests((current) => [created, ...current])
    setSelectedId(created.id)
    setShowForm(false)
  }

  const sendMessage = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!selectedId || !message.trim()) return
    setSending(true)
    try {
      await sendServiceRequestMessage(selectedId, message.trim())
      setMessage('')
      setThread(await fetchServiceRequestThread(selectedId))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Service Requests</h1>
          <p className="text-sm text-muted-foreground">Log municipal services and track progress</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" onClick={() => void loadRequests()} disabled={refreshing} aria-label="Refresh service requests">
            <RefreshCw className={`size-4 ${refreshing ? 'animate-spin' : ''}`} />
          </Button>
          <Button onClick={() => setShowForm((current) => !current)}>
            {showForm ? <X className="mr-2 size-4" /> : <Plus className="mr-2 size-4" />}
            {showForm ? 'Close' : 'New request'}
          </Button>
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {showForm && <NewServiceRequestForm onCreated={onCreated} />}

      <div className="grid gap-4 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">My requests</CardTitle></CardHeader>
          <CardContent>
            {loading ? <p className="text-sm text-muted-foreground">Loading requests...</p> : requests.length === 0 ? (
              <p className="text-sm text-muted-foreground">No service requests yet.</p>
            ) : (
              <div className="space-y-2">
                {requests.map((item) => (
                  <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} className={`w-full rounded-md border p-3 text-left ${selectedId === item.id ? 'border-primary bg-muted/50' : 'hover:bg-muted/30'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{item.subject}</p>
                        <p className="mt-1 font-mono text-xs text-muted-foreground">{item.reference_number}</p>
                      </div>
                      <Badge variant={statusVariant(item.status)}>{STATUS_LABELS[item.status] ?? item.status}</Badge>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">{item.directorate} / {item.department}</p>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {thread ? (
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">{thread.request.subject}</CardTitle>
                    <p className="mt-1 font-mono text-xs text-muted-foreground">{thread.request.reference_number}</p>
                  </div>
                  <Badge variant={statusVariant(thread.request.status)}>{STATUS_LABELS[thread.request.status] ?? thread.request.status}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">{thread.request.description}</p>
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1"><Building className="size-3" />{thread.request.directorate} / {thread.request.department}</span>
                  <span className="flex items-center gap-1"><MapPin className="size-3" />{thread.request.service_address}</span>
                  {thread.request.required_service_date && <span className="flex items-center gap-1"><CalendarDays className="size-3" />Required {formatDate(`${thread.request.required_service_date}T00:00:00`)}</span>}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Clock className="size-4" />Status timeline</CardTitle></CardHeader>
              <CardContent>
                {thread.status_history.length === 0 ? <p className="text-sm text-muted-foreground">No status updates yet.</p> : (
                  <div className="space-y-3">
                    {thread.status_history.map((item) => (
                      <div key={item.id} className="flex gap-3">
                        <CheckCircle2 className="mt-0.5 size-4 text-green-700" />
                        <div>
                          <p className="text-sm font-medium">{STATUS_LABELS[item.to_status] ?? item.to_status}</p>
                          {item.note && <p className="text-xs text-muted-foreground">{item.note}</p>}
                          <p className="text-xs text-muted-foreground">{formatDateTime(item.created_at)} {item.changed_by_name ? `- ${item.changed_by_name}` : ''}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {thread.attachments.length > 0 && (
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Paperclip className="size-4" />Attachments</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {thread.attachments.map((item) => <p key={item.id} className="text-sm">{item.file_name}</p>)}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><MessageSquare className="size-4" />Chat</CardTitle></CardHeader>
              <CardContent>
                <div className="max-h-72 space-y-3 overflow-y-auto">
                  {thread.messages.length === 0 ? <p className="text-sm text-muted-foreground">No messages yet.</p> : thread.messages.map((item) => (
                    <div key={item.id} className={`flex ${item.sender_type === 'councillor' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[85%] rounded-md px-3 py-2 ${item.sender_type === 'councillor' ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                        <p className="text-sm">{item.message}</p>
                        <p className="mt-1 text-xs opacity-80">{item.sender_name} - {formatDateTime(item.created_at)}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <form className="mt-4 flex gap-2" onSubmit={sendMessage}>
                  <Input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={4000} disabled={sending} placeholder="Message the service team..." aria-label="Service request message" />
                  <Button type="submit" disabled={sending || !message.trim()}>{sending ? <Loader2 className="size-4 animate-spin" /> : 'Send'}</Button>
                </form>
              </CardContent>
            </Card>
          </div>
        ) : (
          <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">Select a service request to view its status and chat.</CardContent></Card>
        )}
      </div>
    </div>
  )
}
