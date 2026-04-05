import { useState, useRef, useEffect } from 'react'
import { streamAI, getBacktestHistory, type BacktestSummary } from '../lib/api'

type Mode = 'free_chat' | 'backtest_critic' | 'factor_interpreter' | 'portfolio_advisor'

interface Message {
  role: 'user' | 'assistant'
  content: string
  timestamp: string
}

function Spinner() {
  return (
    <svg className="animate-spin w-3 h-3 text-t-teal" fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
    </svg>
  )
}

const MODE_INFO: Record<Mode, { label: string; placeholder: string; color: string }> = {
  free_chat: {
    label: 'Free Chat',
    placeholder: 'Ask anything about quant finance, strategy design, risk management…',
    color: 'text-t-teal',
  },
  backtest_critic: {
    label: 'Backtest Critic',
    placeholder: 'Describe a strategy or paste metrics to get a critical analysis…',
    color: 'text-t-amber',
  },
  factor_interpreter: {
    label: 'Factor Interpreter',
    placeholder: 'Ask about factor exposures, alpha interpretation, style analysis…',
    color: 'text-t-blue',
  },
  portfolio_advisor: {
    label: 'Portfolio Advisor',
    placeholder: 'Ask about portfolio construction, risk/return tradeoffs, concentration…',
    color: 'text-t-green',
  },
}

const STARTER_PROMPTS: Record<Mode, string[]> = {
  free_chat: [
    'What is the difference between Sharpe and Sortino ratio?',
    'Explain Fama-French 3-factor model simply.',
    'When does momentum factor outperform?',
    'What are the main risks in a covered call strategy?',
  ],
  backtest_critic: [
    'My SMA crossover on AAPL shows Sharpe 0.8. Is this good?',
    'Win rate is 45% but my strategy is profitable. Explain why.',
    'What market conditions hurt momentum strategies?',
    'My max drawdown is -35%. Is this acceptable for a long-only fund?',
  ],
  factor_interpreter: [
    'My HML beta is -0.6. What does this mean for portfolio style?',
    'Alpha of 3% but t-stat is 1.2. Is this meaningful?',
    'High SMB loading vs low HML — what type of stocks am I holding?',
    'What does a negative momentum beta imply for performance in trending markets?',
  ],
  portfolio_advisor: [
    'Should I reduce position size when one asset hits 35% allocation?',
    'What is the difference between max Sharpe and min variance portfolios?',
    'How does the efficient frontier change in a high-correlation environment?',
    'Is a Sharpe of 0.9 on the optimised portfolio actually achievable out-of-sample?',
  ],
}

export default function AIAnalyst() {
  const [mode, setMode] = useState<Mode>('free_chat')
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [history, setHistory] = useState<BacktestSummary[]>([])
  const [contextId, setContextId] = useState<number | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    getBacktestHistory(5).then(setHistory).catch(() => {})
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const send = async (text?: string) => {
    const msg = (text || input).trim()
    if (!msg || streaming) return

    setInput('')
    const ts = new Date().toLocaleTimeString()
    setMessages(prev => [...prev, { role: 'user', content: msg, timestamp: ts }])

    // Build context
    let context: Record<string, any> = {}
    if (contextId) {
      const run = history.find(h => h.id === contextId)
      if (run) context = { strategy_name: run.strategy_name, tickers: run.tickers, metrics: {} }
    }

    const assistantIdx = messages.length + 1
    setMessages(prev => [...prev, { role: 'assistant', content: '', timestamp: new Date().toLocaleTimeString() }])
    setStreaming(true)

    abortRef.current = new AbortController()
    let accumulated = ''

    try {
      await streamAI(
        { mode, message: msg, context: Object.keys(context).length ? context : undefined },
        (chunk) => {
          accumulated += chunk
          setMessages(prev => {
            const updated = [...prev]
            updated[updated.length - 1] = {
              ...updated[updated.length - 1],
              content: accumulated,
            }
            return updated
          })
        },
        () => setStreaming(false),
        abortRef.current.signal,
      )
    } catch {
      setMessages(prev => {
        const updated = [...prev]
        if (updated[updated.length - 1].content === '') {
          updated[updated.length - 1].content = 'Request cancelled.'
        }
        return updated
      })
      setStreaming(false)
    }
  }

  const stopStream = () => {
    abortRef.current?.abort()
    setStreaming(false)
  }

  const clearChat = () => {
    if (!streaming) setMessages([])
  }

  const modeColor = MODE_INFO[mode].color

  return (
    <div className="flex flex-col h-[calc(100vh-140px)] animate-slide-up">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-t-text text-xl font-semibold">AI Analyst</h1>
          <p className="text-t-muted text-sm">Powered by Ollama llama3.2 — runs entirely locally</p>
        </div>
        <button onClick={clearChat} disabled={streaming}
          className="text-xs text-t-muted hover:text-t-red transition-colors font-mono disabled:opacity-40">
          Clear chat
        </button>
      </div>

      <div className="flex gap-4 flex-1 min-h-0">
        {/* Sidebar */}
        <div className="w-56 space-y-4 flex-shrink-0">
          {/* Mode */}
          <div className="panel p-3 space-y-1">
            <div className="section-title mb-2">ANALYST MODE</div>
            {(Object.entries(MODE_INFO) as [Mode, typeof MODE_INFO[Mode]][]).map(([key, info]) => (
              <button
                key={key}
                onClick={() => setMode(key)}
                className={`w-full text-left px-3 py-2 rounded text-sm transition-all
                  ${mode === key ? `bg-t-teal bg-opacity-10 ${info.color} font-semibold` : 'text-t-muted hover:text-t-text hover:bg-t-hover'}`}
              >
                {info.label}
              </button>
            ))}
          </div>

          {/* Backtest context selector */}
          {history.length > 0 && (
            <div className="panel p-3">
              <div className="section-title mb-2">INJECT CONTEXT</div>
              <div className="space-y-1">
                <button
                  onClick={() => setContextId(null)}
                  className={`w-full text-left px-2 py-1.5 rounded text-xs transition-all ${!contextId ? 'text-t-teal bg-t-teal bg-opacity-10' : 'text-t-muted hover:text-t-text'}`}
                >
                  No context
                </button>
                {history.map(h => (
                  <button
                    key={h.id}
                    onClick={() => setContextId(h.id)}
                    className={`w-full text-left px-2 py-1.5 rounded text-xs transition-all font-mono
                      ${contextId === h.id ? 'text-t-teal bg-t-teal bg-opacity-10' : 'text-t-muted hover:text-t-text'}`}
                  >
                    #{h.id} {h.strategy_name.slice(0, 12)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Starter prompts */}
          <div className="panel p-3">
            <div className="section-title mb-2">QUICK PROMPTS</div>
            <div className="space-y-1.5">
              {STARTER_PROMPTS[mode].map(p => (
                <button
                  key={p}
                  onClick={() => send(p)}
                  disabled={streaming}
                  className="w-full text-left text-xs text-t-muted hover:text-t-text transition-colors py-1 leading-tight disabled:opacity-40"
                >
                  → {p}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Chat area */}
        <div className="flex-1 flex flex-col min-w-0 panel overflow-hidden">
          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 && (
              <div className="text-center text-t-muted py-16">
                <div className="text-5xl mb-4 opacity-20">🤖</div>
                <p className="text-sm">Start a conversation with your local AI analyst.</p>
                <p className="text-xs mt-2 font-mono">Mode: <span className={modeColor}>{MODE_INFO[mode].label}</span></p>
              </div>
            )}

            {messages.map((msg, i) => (
              <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.role === 'assistant' && (
                  <div className="w-7 h-7 rounded bg-t-teal bg-opacity-20 border border-t-teal border-opacity-30 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <span className="text-t-teal text-xs">Q</span>
                  </div>
                )}
                <div className={`max-w-[80%] rounded-lg px-4 py-3 text-sm leading-relaxed
                  ${msg.role === 'user'
                    ? 'bg-t-teal bg-opacity-15 text-t-text border border-t-teal border-opacity-20'
                    : 'bg-t-card text-t-text border border-t-border'
                  }`}
                >
                  <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed">{msg.content}
                    {msg.role === 'assistant' && streaming && i === messages.length - 1 && (
                      <span className="animate-pulse text-t-teal">▌</span>
                    )}
                  </pre>
                  <div className="text-t-muted text-xs mt-2 font-mono opacity-50">{msg.timestamp}</div>
                </div>
                {msg.role === 'user' && (
                  <div className="w-7 h-7 rounded bg-t-border flex items-center justify-center flex-shrink-0 mt-0.5">
                    <span className="text-t-muted text-xs">U</span>
                  </div>
                )}
              </div>
            ))}
            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div className="border-t border-t-border p-3">
            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <textarea
                  ref={textareaRef}
                  className="input resize-none min-h-[44px] max-h-32"
                  placeholder={MODE_INFO[mode].placeholder}
                  value={input}
                  rows={1}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      send()
                    }
                  }}
                  disabled={streaming}
                />
              </div>
              {streaming ? (
                <button onClick={stopStream} className="btn-secondary px-4 py-2.5 border-t-red text-t-red hover:border-t-red">
                  ◼ Stop
                </button>
              ) : (
                <button
                  onClick={() => send()}
                  disabled={!input.trim()}
                  className="btn-primary px-4 py-2.5"
                >
                  Send
                </button>
              )}
            </div>
            <div className="flex items-center justify-between mt-1.5 px-0.5">
              <span className="text-xs text-t-muted font-mono">
                Mode: <span className={modeColor}>{MODE_INFO[mode].label}</span>
                {contextId ? ` · Context: run #${contextId}` : ''}
              </span>
              <span className="text-xs text-t-muted font-mono">Enter to send · Shift+Enter for newline</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
