import { useState, useEffect } from 'react'
import { listNotes, createNote, updateNote, deleteNote, getBacktestHistory, getReportUrl, type Note, type BacktestSummary } from '../lib/api'

function Spinner() {
  return (
    <svg className="animate-spin w-4 h-4 text-t-teal" fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
    </svg>
  )
}

function renderMarkdown(md: string): string {
  return md
    .replace(/^### (.+)$/gm, '<h3 class="text-t-amber text-sm font-semibold mt-3 mb-1">$1</h3>')
    .replace(/^## (.+)$/gm, '<h2 class="text-t-teal text-base font-semibold mt-4 mb-1">$1</h2>')
    .replace(/^# (.+)$/gm, '<h1 class="text-t-text text-lg font-bold mt-4 mb-2">$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong class="text-t-text font-semibold">$1</strong>')
    .replace(/\*(.+?)\*/g, '<em class="text-t-muted italic">$1</em>')
    .replace(/`(.+?)`/g, '<code class="bg-t-bg text-t-teal font-mono text-xs px-1 py-0.5 rounded">$1</code>')
    .replace(/^- (.+)$/gm, '<li class="text-t-text text-sm ml-4 list-disc">$1</li>')
    .replace(/^(\d+)\. (.+)$/gm, '<li class="text-t-text text-sm ml-4 list-decimal">$2</li>')
    .replace(/\n\n/g, '<br/><br/>')
    .replace(/\n/g, '<br/>')
}

const EMPTY_NOTE = { title: '', body: '', tags: '', linked_analysis_id: undefined as number | undefined, linked_analysis_type: undefined as string | undefined }

export default function ResearchNotebook() {
  const [notes, setNotes] = useState<Note[]>([])
  const [history, setHistory] = useState<BacktestSummary[]>([])
  const [selected, setSelected] = useState<Note | null>(null)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState(EMPTY_NOTE)
  const [search, setSearch] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [view, setView] = useState<'edit' | 'preview'>('edit')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [reportLoading, setReportLoading] = useState(false)

  useEffect(() => {
    loadNotes()
    getBacktestHistory(20).then(setHistory).catch(() => {})
  }, [])

  const loadNotes = async () => {
    setLoading(true)
    try {
      const data = await listNotes()
      setNotes(data)
    } catch { /* ignore */ }
    setLoading(false)
  }

  const filtered = notes.filter(n => {
    const matchSearch = !search || n.title.toLowerCase().includes(search.toLowerCase()) || n.body.toLowerCase().includes(search.toLowerCase())
    const matchTag = !tagFilter || n.tags.toLowerCase().includes(tagFilter.toLowerCase())
    return matchSearch && matchTag
  })

  const allTags = Array.from(new Set(
    notes.flatMap(n => n.tags.split(',').map(t => t.trim()).filter(Boolean))
  ))

  const startNew = () => {
    setSelected(null)
    setForm(EMPTY_NOTE)
    setEditing(true)
    setView('edit')
  }

  const selectNote = (note: Note) => {
    setSelected(note)
    setForm({
      title: note.title,
      body: note.body,
      tags: note.tags,
      linked_analysis_id: note.linked_analysis_id ?? undefined,
      linked_analysis_type: note.linked_analysis_type ?? undefined,
    })
    setEditing(false)
    setView('preview')
  }

  const saveNote = async () => {
    if (!form.title.trim()) return
    setSaving(true)
    try {
      const payload = {
        title: form.title,
        body: form.body,
        tags: form.tags,
        linked_analysis_id: form.linked_analysis_id,
        linked_analysis_type: form.linked_analysis_id ? 'backtest' : undefined,
      }
      if (selected) {
        const updated = await updateNote(selected.id, payload)
        setNotes(prev => prev.map(n => n.id === updated.id ? updated : n))
        setSelected(updated)
      } else {
        const created = await createNote(payload)
        setNotes(prev => [created, ...prev])
        setSelected(created)
      }
      setEditing(false)
      setView('preview')
    } catch { /* ignore */ }
    setSaving(false)
  }

  const removeNote = async (id: number) => {
    if (!confirm('Delete this note?')) return
    try {
      await deleteNote(id)
      setNotes(prev => prev.filter(n => n.id !== id))
      if (selected?.id === id) { setSelected(null); setEditing(false) }
    } catch { /* ignore */ }
  }

  const downloadReport = async (runId: number) => {
    setReportLoading(true)
    try {
      const url = getReportUrl(runId)
      const a = document.createElement('a')
      a.href = url
      a.download = `backtest_report_${runId}.pdf`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    } catch { /* ignore */ }
    setReportLoading(false)
  }

  return (
    <div className="flex h-[calc(100vh-140px)] gap-4 animate-slide-up">
      {/* ── Left: note list ───────────────────────────────────────────── */}
      <div className="w-72 flex-shrink-0 flex flex-col gap-3">
        {/* Search & new */}
        <div className="flex gap-2">
          <input
            className="input flex-1"
            placeholder="Search notes…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <button className="btn-primary px-3" onClick={startNew}>+</button>
        </div>

        {/* Tag filter */}
        {allTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setTagFilter('')}
              className={`text-xs px-2 py-0.5 rounded-full border transition-colors ${!tagFilter ? 'border-t-teal text-t-teal' : 'border-t-border text-t-muted hover:text-t-text'}`}
            >
              all
            </button>
            {allTags.map(tag => (
              <button
                key={tag}
                onClick={() => setTagFilter(tag === tagFilter ? '' : tag)}
                className={`text-xs px-2 py-0.5 rounded-full border transition-colors ${tagFilter === tag ? 'border-t-teal text-t-teal' : 'border-t-border text-t-muted hover:text-t-text'}`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}

        {/* Note list */}
        <div className="flex-1 overflow-y-auto panel">
          {loading && <div className="p-4 text-center"><Spinner /></div>}
          {!loading && filtered.length === 0 && (
            <div className="p-6 text-center text-t-muted text-sm">
              {notes.length === 0 ? 'No notes yet. Click + to create one.' : 'No notes match your search.'}
            </div>
          )}
          {filtered.map(note => (
            <div
              key={note.id}
              onClick={() => selectNote(note)}
              className={`px-4 py-3 border-b border-t-border cursor-pointer transition-colors group
                ${selected?.id === note.id ? 'bg-t-teal bg-opacity-10' : 'hover:bg-t-hover'}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className={`text-sm font-medium truncate ${selected?.id === note.id ? 'text-t-teal' : 'text-t-text'}`}>
                    {note.title}
                  </div>
                  <div className="text-xs text-t-muted mt-0.5 line-clamp-2 leading-relaxed">
                    {note.body.replace(/[#*`]/g, '').slice(0, 80)}
                  </div>
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="text-xs font-mono text-t-muted">{note.timestamp.slice(0, 10)}</span>
                    {note.linked_analysis_id && (
                      <span className="text-xs font-mono text-t-blue">run #{note.linked_analysis_id}</span>
                    )}
                  </div>
                  {note.tags && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {note.tags.split(',').map(t => t.trim()).filter(Boolean).map(tag => (
                        <span key={tag} className="text-xs px-1.5 py-0 rounded-full border border-t-border text-t-muted font-mono">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  onClick={e => { e.stopPropagation(); removeNote(note.id) }}
                  className="text-t-muted hover:text-t-red transition-colors opacity-0 group-hover:opacity-100 text-sm flex-shrink-0"
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Right: editor / viewer ────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0 panel overflow-hidden">
        {!selected && !editing ? (
          <div className="flex-1 flex flex-col items-center justify-center text-t-muted">
            <div className="text-5xl mb-4 opacity-20">📓</div>
            <p className="text-sm">Select a note or create a new one.</p>
          </div>
        ) : (
          <>
            {/* Toolbar */}
            <div className="flex items-center gap-3 px-4 py-2.5 border-b border-t-border flex-shrink-0">
              {editing ? (
                <>
                  <button className="btn-primary flex items-center gap-1.5" onClick={saveNote} disabled={saving}>
                    {saving ? <Spinner /> : null}
                    {saving ? 'Saving…' : 'Save'}
                  </button>
                  <button className="btn-secondary" onClick={() => {
                    if (selected) { setEditing(false); setView('preview') }
                    else { setSelected(null); setEditing(false) }
                  }}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <button className="btn-secondary" onClick={() => setEditing(true)}>Edit</button>
                  {selected && (
                    <button
                      onClick={() => removeNote(selected.id)}
                      className="text-xs text-t-muted hover:text-t-red transition-colors font-mono"
                    >
                      Delete
                    </button>
                  )}
                </>
              )}

              <div className="flex-1" />

              {!editing && (
                <div className="flex gap-1">
                  {(['edit', 'preview'] as const).map(v => (
                    <button
                      key={v}
                      onClick={() => setView(v)}
                      className={`px-3 py-1 rounded text-xs font-mono transition-all
                        ${view === v ? 'bg-t-teal text-t-bg' : 'text-t-muted hover:text-t-text'}`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {editing ? (
              /* Edit form */
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div>
                  <label className="label">Title</label>
                  <input
                    className="input text-base font-semibold"
                    placeholder="Note title…"
                    value={form.title}
                    onChange={e => setForm(prev => ({ ...prev, title: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="label">Tags (comma-separated)</label>
                  <input
                    className="input"
                    placeholder="strategy, backtest, research"
                    value={form.tags}
                    onChange={e => setForm(prev => ({ ...prev, tags: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="label">Link to Backtest Run (optional)</label>
                  <select
                    className="input"
                    value={form.linked_analysis_id ?? ''}
                    onChange={e => setForm(prev => ({
                      ...prev,
                      linked_analysis_id: e.target.value ? parseInt(e.target.value) : undefined,
                    }))}
                  >
                    <option value="">— none —</option>
                    {history.map(h => (
                      <option key={h.id} value={h.id}>
                        #{h.id} · {h.strategy_name} · {h.tickers} · Sharpe {(h.sharpe_ratio || 0).toFixed(3)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex-1">
                  <div className="flex justify-between items-center mb-1">
                    <label className="label">Body (Markdown supported)</label>
                    <span className="text-xs text-t-muted font-mono">{form.body.length} chars</span>
                  </div>
                  <textarea
                    className="input font-mono text-sm leading-relaxed"
                    placeholder="Write your research notes here. **Bold**, *italic*, `code`, # Headers, - bullet lists all supported."
                    value={form.body}
                    rows={20}
                    onChange={e => setForm(prev => ({ ...prev, body: e.target.value }))}
                    style={{ resize: 'vertical', minHeight: '320px' }}
                  />
                </div>
              </div>
            ) : view === 'edit' ? (
              /* Raw markdown view */
              <div className="flex-1 overflow-y-auto p-4">
                <pre className="text-t-text text-sm font-mono leading-relaxed whitespace-pre-wrap">{selected?.body}</pre>
              </div>
            ) : (
              /* Preview */
              <div className="flex-1 overflow-y-auto p-5">
                <h1 className="text-t-text text-xl font-bold mb-1">{selected?.title}</h1>
                <div className="flex items-center gap-4 mb-4">
                  <span className="text-xs font-mono text-t-muted">{selected?.timestamp.slice(0, 10)}</span>
                  {selected?.linked_analysis_id && (
                    <span className="text-xs font-mono text-t-blue">→ backtest run #{selected.linked_analysis_id}</span>
                  )}
                  {selected?.tags && (
                    <div className="flex gap-1">
                      {selected.tags.split(',').map(t => t.trim()).filter(Boolean).map(tag => (
                        <span key={tag} className="tag">{tag}</span>
                      ))}
                    </div>
                  )}
                </div>
                <div
                  className="prose prose-sm text-t-text"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(selected?.body || '') }}
                />
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Report generator panel ─────────────────────────────────────── */}
      <div className="w-64 flex-shrink-0 flex flex-col gap-3">
        <div className="panel p-4">
          <div className="section-title mb-3">PDF REPORT GENERATOR</div>
          <p className="text-t-muted text-xs mb-4 leading-relaxed">
            Generate a PDF report for any backtest run including strategy params, performance metrics, and linked research notes.
          </p>
          <div className="space-y-2">
            {history.length === 0 ? (
              <p className="text-t-muted text-xs">No backtest runs yet.</p>
            ) : (
              history.map(run => (
                <div key={run.id} className="flex items-center gap-2 bg-t-bg rounded p-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-mono text-t-teal truncate">#{run.id} {run.strategy_name}</div>
                    <div className="text-xs text-t-muted font-mono truncate">{run.tickers}</div>
                    <div className="text-xs text-t-muted font-mono">
                      Sharpe: <span className={(run.sharpe_ratio || 0) > 1 ? 'text-t-green' : 'text-t-amber'}>
                        {(run.sharpe_ratio || 0).toFixed(3)}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => downloadReport(run.id)}
                    disabled={reportLoading}
                    className="flex-shrink-0 p-1.5 rounded border border-t-border text-t-muted hover:border-t-teal hover:text-t-teal transition-colors"
                    title="Download PDF report"
                  >
                    {reportLoading ? (
                      <svg className="animate-spin w-3 h-3" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-3 h-3">
                        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                      </svg>
                    )}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Notes count */}
        <div className="panel p-3">
          <div className="section-title mb-2">NOTEBOOK STATS</div>
          <div className="space-y-1.5 text-xs font-mono">
            <div className="flex justify-between">
              <span className="text-t-muted">Total notes</span>
              <span className="text-t-teal">{notes.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-t-muted">Linked to backtests</span>
              <span className="text-t-text">{notes.filter(n => n.linked_analysis_id).length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-t-muted">Unique tags</span>
              <span className="text-t-text">{allTags.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-t-muted">Backtest runs</span>
              <span className="text-t-text">{history.length}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
