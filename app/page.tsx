'use client'

import React, { useState, useRef, useEffect } from 'react'
import { callAIAgent, AIAgentResponse } from '@/lib/aiAgent'
import { generateUUID } from '@/lib/utils'
import { FiSend, FiCalendar, FiClock, FiMapPin, FiUsers, FiChevronDown, FiChevronUp, FiLink, FiMessageSquare, FiLoader } from 'react-icons/fi'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CalendarEvent {
  title: string
  start_time: string
  end_time: string
  location: string
  attendees: string[]
  description: string
  meeting_link: string
}

interface FreeSlot {
  start: string
  end: string
}

interface CalendarResponse {
  summary: string
  events: CalendarEvent[]
  event_count: number
  free_slots: FreeSlot[]
  message: string
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
  calendarData?: CalendarResponse | null
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const AGENT_ID = '69a048c6a7eeb888f0f5717c'

const QUICK_ACTIONS = [
  { label: "Today's Events", query: "What events do I have today?" },
  { label: 'This Week', query: 'Show me my events for this week.' },
  { label: 'Free Slots', query: 'When am I free today?' },
  { label: 'Tomorrow', query: "What's on my schedule for tomorrow?" },
]

const SAMPLE_EVENTS: CalendarEvent[] = [
  {
    title: 'Team Standup',
    start_time: '2026-02-26T09:00:00',
    end_time: '2026-02-26T09:30:00',
    location: 'Conference Room A',
    attendees: ['alice@example.com', 'bob@example.com', 'carol@example.com'],
    description: 'Daily team standup to discuss progress and blockers.',
    meeting_link: 'https://meet.example.com/standup',
  },
  {
    title: 'Product Review',
    start_time: '2026-02-26T11:00:00',
    end_time: '2026-02-26T12:00:00',
    location: 'Main Hall',
    attendees: ['dave@example.com', 'eve@example.com'],
    description: 'Review the latest product iteration and gather feedback from stakeholders.',
    meeting_link: '',
  },
  {
    title: 'Lunch with Client',
    start_time: '2026-02-26T12:30:00',
    end_time: '2026-02-26T13:30:00',
    location: 'Downtown Cafe',
    attendees: ['frank@example.com'],
    description: 'Discuss partnership opportunities over lunch.',
    meeting_link: '',
  },
  {
    title: 'Sprint Planning',
    start_time: '2026-02-26T14:00:00',
    end_time: '2026-02-26T15:30:00',
    location: 'Virtual',
    attendees: ['alice@example.com', 'bob@example.com', 'carol@example.com', 'dave@example.com'],
    description: 'Plan the next sprint. Review backlog items and assign story points.',
    meeting_link: 'https://meet.example.com/sprint',
  },
]

const SAMPLE_FREE_SLOTS: FreeSlot[] = [
  { start: '2026-02-26T08:00:00', end: '2026-02-26T09:00:00' },
  { start: '2026-02-26T09:30:00', end: '2026-02-26T11:00:00' },
  { start: '2026-02-26T15:30:00', end: '2026-02-26T17:00:00' },
]

const SAMPLE_MESSAGES: ChatMessage[] = [
  {
    id: 'sample-1',
    role: 'user',
    content: "What events do I have today?",
    timestamp: new Date(),
  },
  {
    id: 'sample-2',
    role: 'assistant',
    content: "You have 4 events scheduled for today. Your day starts with a Team Standup at 9:00 AM and wraps up with Sprint Planning at 3:30 PM. You also have a few free slots available.",
    timestamp: new Date(),
    calendarData: {
      summary: '4 events today',
      events: SAMPLE_EVENTS,
      event_count: 4,
      free_slots: SAMPLE_FREE_SLOTS,
      message: "You have 4 events scheduled for today. Your day starts with a Team Standup at 9:00 AM and wraps up with Sprint Planning at 3:30 PM. You also have a few free slots available.",
    },
  },
]

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatTime(dateStr: string): string {
  if (!dateStr) return ''
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return dateStr
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return dateStr
  }
}

function formatDate(dateStr: string): string {
  if (!dateStr) return ''
  try {
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return dateStr
    return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
  } catch {
    return dateStr
  }
}

function parseCalendarResponse(result: AIAgentResponse): CalendarResponse {
  if (result.success && result.response?.result) {
    const raw = result.response.result as Record<string, unknown>

    if (raw.summary !== undefined || raw.events !== undefined || raw.message !== undefined) {
      return {
        summary: String(raw.summary ?? ''),
        events: Array.isArray(raw.events) ? raw.events : [],
        event_count: typeof raw.event_count === 'number' ? raw.event_count : 0,
        free_slots: Array.isArray(raw.free_slots) ? raw.free_slots : [],
        message: String(raw.message ?? raw.summary ?? ''),
      }
    }

    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw as unknown as string)
        return {
          summary: String(parsed.summary ?? ''),
          events: Array.isArray(parsed.events) ? parsed.events : [],
          event_count: typeof parsed.event_count === 'number' ? parsed.event_count : 0,
          free_slots: Array.isArray(parsed.free_slots) ? parsed.free_slots : [],
          message: String(parsed.message ?? parsed.summary ?? ''),
        }
      } catch {
        return { summary: '', events: [], event_count: 0, free_slots: [], message: String(raw) }
      }
    }

    const msg = (raw as Record<string, unknown>).text ?? (raw as Record<string, unknown>).message ?? (raw as Record<string, unknown>).response ?? ''
    return { summary: '', events: [], event_count: 0, free_slots: [], message: String(msg) }
  }

  const errorMsg = result.error ?? result.response?.message ?? 'Failed to get response'
  return { summary: '', events: [], event_count: 0, free_slots: [], message: String(errorMsg) }
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## '))
          return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# '))
          return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* '))
          return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line))
          return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm leading-relaxed">{formatInline(line)}</p>
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i} className="font-semibold">{part}</strong> : part
  )
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function EventCard({
  event,
  index,
  expandedIndex,
  onToggle,
}: {
  event: CalendarEvent
  index: number
  expandedIndex: number | null
  onToggle: (i: number) => void
}) {
  const isExpanded = expandedIndex === index
  const attendees = Array.isArray(event?.attendees) ? event.attendees : []

  return (
    <Card className="shadow-md border border-border bg-card transition-all duration-300 hover:shadow-lg">
      <button
        type="button"
        className="w-full text-left p-4 cursor-pointer focus:outline-none"
        onClick={() => onToggle(index)}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <Badge variant="secondary" className="text-xs font-medium shrink-0">
                <FiClock className="mr-1 h-3 w-3" />
                {formatTime(event?.start_time)} - {formatTime(event?.end_time)}
              </Badge>
            </div>
            <h3 className="font-semibold text-sm text-card-foreground truncate">{event?.title ?? 'Untitled Event'}</h3>
            {event?.location && (
              <div className="flex items-center gap-1.5 mt-1.5 text-muted-foreground">
                <FiMapPin className="h-3 w-3 shrink-0" />
                <span className="text-xs truncate">{event.location}</span>
              </div>
            )}
            {attendees.length > 0 && (
              <div className="flex items-center gap-1.5 mt-1 text-muted-foreground">
                <FiUsers className="h-3 w-3 shrink-0" />
                <span className="text-xs">{attendees.length} attendee{attendees.length !== 1 ? 's' : ''}</span>
              </div>
            )}
          </div>
          <div className="text-muted-foreground mt-1">
            {isExpanded ? <FiChevronUp className="h-4 w-4" /> : <FiChevronDown className="h-4 w-4" />}
          </div>
        </div>
      </button>

      <div
        className="overflow-hidden transition-all duration-300"
        style={{ maxHeight: isExpanded ? '500px' : '0px', opacity: isExpanded ? 1 : 0 }}
      >
        <div className="px-4 pb-4 pt-0 space-y-3 border-t border-border">
          {event?.description && (
            <div className="pt-3">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Description</p>
              <p className="text-sm text-card-foreground leading-relaxed">{event.description}</p>
            </div>
          )}
          {event?.meeting_link && (
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Meeting Link</p>
              <a
                href={event.meeting_link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
              >
                <FiLink className="h-3 w-3" />
                Join Meeting
              </a>
            </div>
          )}
          {attendees.length > 0 && (
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Attendees</p>
              <div className="flex flex-wrap gap-1.5">
                {attendees.map((a, j) => (
                  <Badge key={j} variant="outline" className="text-xs font-normal">
                    {String(a)}
                  </Badge>
                ))}
              </div>
            </div>
          )}
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">Date</p>
            <p className="text-sm text-card-foreground">{formatDate(event?.start_time)}</p>
          </div>
        </div>
      </div>
    </Card>
  )
}

function FreeSlotCard({ slot }: { slot: FreeSlot }) {
  return (
    <div className="flex items-center gap-3 p-3 rounded-lg border border-dashed border-border bg-secondary/40">
      <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
        <FiClock className="h-4 w-4 text-primary" />
      </div>
      <div>
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Available</p>
        <p className="text-sm font-medium text-card-foreground">
          {formatTime(slot?.start)} - {formatTime(slot?.end)}
        </p>
      </div>
    </div>
  )
}

function SkeletonEventCards() {
  return (
    <div className="space-y-3">
      {[1, 2, 3].map((i) => (
        <Card key={i} className="p-4 space-y-3 shadow-md border border-border bg-card">
          <Skeleton className="h-5 w-24 rounded" />
          <Skeleton className="h-4 w-40 rounded" />
          <Skeleton className="h-3 w-32 rounded" />
          <Skeleton className="h-3 w-20 rounded" />
        </Card>
      ))}
    </div>
  )
}

function EmptyEventsPanel() {
  return (
    <div className="flex flex-col items-center justify-center h-full text-center px-6 py-12">
      <div className="h-20 w-20 rounded-full bg-secondary flex items-center justify-center mb-5">
        <FiCalendar className="h-10 w-10 text-muted-foreground" />
      </div>
      <h3 className="text-base font-semibold text-foreground mb-2">No events yet</h3>
      <p className="text-sm text-muted-foreground leading-relaxed max-w-[240px]">
        Ask me about your schedule or tap a quick action to get started.
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// ErrorBoundary
// ---------------------------------------------------------------------------

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function Page() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [latestCalendarData, setLatestCalendarData] = useState<CalendarResponse | null>(null)
  const [expandedEventIndex, setExpandedEventIndex] = useState<number | null>(null)
  const [sessionId] = useState(() => generateUUID())
  const [sampleDataOn, setSampleDataOn] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  const chatEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading])

  // Derive display data
  const displayMessages = sampleDataOn && messages.length === 0 ? SAMPLE_MESSAGES : messages
  const displayCalendarData =
    sampleDataOn && !latestCalendarData
      ? {
          summary: '4 events today',
          events: SAMPLE_EVENTS,
          event_count: 4,
          free_slots: SAMPLE_FREE_SLOTS,
          message: 'You have 4 events today.',
        }
      : latestCalendarData

  const displayEvents = Array.isArray(displayCalendarData?.events) ? displayCalendarData.events : []
  const displayFreeSlots = Array.isArray(displayCalendarData?.free_slots) ? displayCalendarData.free_slots : []

  // -----------------------------------------------------------------------
  // Send message
  // -----------------------------------------------------------------------
  async function handleSend(messageText?: string) {
    const text = (messageText ?? input).trim()
    if (!text || isLoading) return

    const userMsg: ChatMessage = {
      id: generateUUID(),
      role: 'user',
      content: text,
      timestamp: new Date(),
    }

    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setIsLoading(true)
    setActiveAgentId(AGENT_ID)
    setExpandedEventIndex(null)

    try {
      const result: AIAgentResponse = await callAIAgent(text, AGENT_ID, { session_id: sessionId })
      const parsed = parseCalendarResponse(result)

      const assistantMsg: ChatMessage = {
        id: generateUUID(),
        role: 'assistant',
        content: parsed.message || parsed.summary || 'Done.',
        timestamp: new Date(),
        calendarData: parsed,
      }

      setMessages((prev) => [...prev, assistantMsg])
      setLatestCalendarData(parsed)
    } catch {
      const errMsg: ChatMessage = {
        id: generateUUID(),
        role: 'assistant',
        content: 'Sorry, something went wrong. Please try again.',
        timestamp: new Date(),
      }
      setMessages((prev) => [...prev, errMsg])
    } finally {
      setIsLoading(false)
      setActiveAgentId(null)
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  function toggleExpanded(index: number) {
    setExpandedEventIndex((prev) => (prev === index ? null : index))
  }

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------
  return (
    <ErrorBoundary>
      <div className="min-h-screen h-screen flex flex-col bg-background text-foreground font-sans overflow-hidden" style={{ lineHeight: '1.65' }}>
        {/* ---- Header ---- */}
        <header className="shrink-0 flex items-center justify-between px-5 py-3 border-b border-border bg-card shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center">
              <FiCalendar className="h-4 w-4 text-primary-foreground" />
            </div>
            <h1 className="text-lg font-semibold tracking-tight text-foreground font-serif">CalendarView</h1>
          </div>

          <div className="flex items-center gap-4">
            {/* Sample Data toggle */}
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <span className="text-xs text-muted-foreground font-medium">Sample Data</span>
              <button
                type="button"
                role="switch"
                aria-checked={sampleDataOn}
                onClick={() => setSampleDataOn((p) => !p)}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 ${sampleDataOn ? 'bg-primary' : 'bg-muted'}`}
              >
                <span className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform duration-200 ${sampleDataOn ? 'translate-x-4' : 'translate-x-0.5'}`} />
              </button>
            </label>

            {/* Connection status */}
            <div className="flex items-center gap-1.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500" />
              </span>
              <span className="text-xs text-muted-foreground font-medium">Connected</span>
            </div>
          </div>
        </header>

        {/* ---- Main Content ---- */}
        <div className="flex flex-1 min-h-0">
          {/* ---- Left: Chat Panel (60%) ---- */}
          <div className="flex flex-col w-full lg:w-[60%] border-r border-border">
            {/* Chat messages */}
            <ScrollArea className="flex-1 min-h-0">
              <div className="p-4 space-y-4">
                {displayMessages.length === 0 && !isLoading && (
                  <div className="flex flex-col items-center justify-center py-20 text-center">
                    <div className="h-16 w-16 rounded-full bg-secondary flex items-center justify-center mb-4">
                      <FiMessageSquare className="h-8 w-8 text-muted-foreground" />
                    </div>
                    <h3 className="text-base font-semibold text-foreground mb-1">Welcome to CalendarView</h3>
                    <p className="text-sm text-muted-foreground max-w-[300px]">
                      Ask about your schedule, check free slots, or tap a quick action below.
                    </p>
                  </div>
                )}

                {displayMessages.map((msg) => (
                  <div key={msg.id} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    {msg.role === 'assistant' && (
                      <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                        <FiCalendar className="h-4 w-4 text-primary" />
                      </div>
                    )}
                    <div
                      className={`max-w-[75%] rounded-2xl px-4 py-3 ${msg.role === 'user' ? 'bg-primary text-primary-foreground rounded-br-md' : 'bg-secondary text-secondary-foreground rounded-bl-md shadow-sm border border-border'}`}
                    >
                      {msg.role === 'assistant' ? renderMarkdown(msg.content) : <p className="text-sm">{msg.content}</p>}
                    </div>
                  </div>
                ))}

                {isLoading && (
                  <div className="flex gap-3 justify-start">
                    <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                      <FiCalendar className="h-4 w-4 text-primary" />
                    </div>
                    <div className="bg-secondary rounded-2xl rounded-bl-md px-4 py-3 border border-border shadow-sm">
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <FiLoader className="h-4 w-4 animate-spin" />
                        <span>Checking your calendar...</span>
                      </div>
                    </div>
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>
            </ScrollArea>

            {/* Quick actions */}
            <div className="shrink-0 px-4 pt-2 pb-1">
              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                {QUICK_ACTIONS.map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    disabled={isLoading}
                    onClick={() => handleSend(action.query)}
                    className="shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium bg-secondary text-secondary-foreground border border-border hover:bg-muted transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Input bar */}
            <div className="shrink-0 p-4 border-t border-border bg-card">
              <div className="flex gap-2">
                <Input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask about your calendar..."
                  disabled={isLoading}
                  className="flex-1 bg-background border-border"
                />
                <Button
                  onClick={() => handleSend()}
                  disabled={isLoading || !input.trim()}
                  size="icon"
                  className="shrink-0"
                >
                  <FiSend className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>

          {/* ---- Right: Events Panel (40%) ---- */}
          <div className="hidden lg:flex flex-col w-[40%] bg-background">
            <div className="shrink-0 px-5 py-3 border-b border-border bg-card">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground tracking-tight">Events</h2>
                {(displayCalendarData?.event_count ?? 0) > 0 && (
                  <Badge variant="secondary" className="text-xs">
                    {displayCalendarData?.event_count ?? displayEvents.length} event{(displayCalendarData?.event_count ?? displayEvents.length) !== 1 ? 's' : ''}
                  </Badge>
                )}
              </div>
              {displayCalendarData?.summary && (
                <p className="text-xs text-muted-foreground mt-1 truncate">{displayCalendarData.summary}</p>
              )}
            </div>

            <ScrollArea className="flex-1 min-h-0">
              <div className="p-4 space-y-3">
                {isLoading && !displayCalendarData && <SkeletonEventCards />}

                {!isLoading && displayEvents.length === 0 && displayFreeSlots.length === 0 && <EmptyEventsPanel />}

                {/* Event cards */}
                {displayEvents.map((event, idx) => (
                  <EventCard
                    key={idx}
                    event={event}
                    index={idx}
                    expandedIndex={expandedEventIndex}
                    onToggle={toggleExpanded}
                  />
                ))}

                {/* Free slots */}
                {displayFreeSlots.length > 0 && (
                  <div className="mt-4">
                    <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                      Free Slots
                    </h3>
                    <div className="space-y-2">
                      {displayFreeSlots.map((slot, idx) => (
                        <FreeSlotCard key={idx} slot={slot} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>
        </div>

        {/* ---- Agent Info Footer ---- */}
        <footer className="shrink-0 px-5 py-2 border-t border-border bg-card">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <div className={`h-2 w-2 rounded-full ${activeAgentId ? 'bg-amber-500 animate-pulse' : 'bg-green-500'}`} />
                <span className="text-xs text-muted-foreground font-medium">Calendar Assistant Agent</span>
              </div>
              <span className="text-xs text-muted-foreground/60">|</span>
              <span className="text-xs text-muted-foreground/60 font-mono">{AGENT_ID.slice(0, 8)}...</span>
            </div>
            <span className="text-xs text-muted-foreground">
              {activeAgentId ? 'Processing...' : 'Ready'}
            </span>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  )
}
