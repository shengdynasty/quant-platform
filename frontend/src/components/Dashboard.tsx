import { useEffect, useState } from 'react'
import { getCachedTickers, getMacroSnapshot, getBacktestHistory, type BacktestSummary } from '../lib/api'

type Page = 'dashboard' | 'backtester' | 'factors' | 'options' | 'portfolio' | 'ai' | 'notebook'

interface Props { onNavigate: (p: Page) => void }

function MetricCard({ label, value, sub, color = 'teal' }: { label: string; value: string; sub?: string; color?: string }) {
  const c = color === 'amber' ? 'text-t-amber' : color === 'red' ? 'text-t-red' : color === 'green' ? 'text-t-green' : 'text-t-teal'
  return (
    <div className="card">
      <div className="metric-label">{label}</div>
      <div className={`text-2xl font-mono font-bold ${c}`}>{value}</div>
      {sub && <div className="text-xs text-t-muted font-mono mt-1">{sub}</div>}
    </div>
  )
}

export default function Dashboard({ onNavigate }: Props) {
  const [tickers, setTickers] = useState<string[]>([])
  const [macro, setMacro] = useState<Record<string, any>>({})
  const [history, setHistory] = useState<BacktestSummary[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      getCachedTickers().then(r => setTickers(r.tickers)).catch(() => {}),
      getMacroSnapshot().then(setMacro).catch(() => {}),
      getBacktestHistory(10).then(setHistory).catch(() => {}),
    ]).finally(() => setLoading(false))
  }, [])

  const bestRun = history.reduce<BacktestSummary | null>((best, r) =>
    !best || (r.sharpe_ratio || 0) > (best.sharpe_ratio || 0) ? r : best, null)

  const fedRate = macro?.FEDFUNDS?.value
  const cpi = macro?.CPIAUCSL?.value
  const unrate = macro?.UNRATE?.value

  const pct = (n?: number) => n != null ? `${n.toFixed(2)}%` : '—'
  const fmt = (n?: number) => n != null ? n.toFixed(4) : '—'

  const modules = [
    { id: 'backtester' as Page, label: 'Backtester', desc: 'SMA · RSI · Momentum', icon: '📈' },
    { id: 'factors' as Page, label: 'Factor Explorer', desc: 'Fama-French 4-Factor', icon: '🔬' },
    { id: 'options' as Page, label: 'Options Pricing', desc: 'Black-Scholes · Greeks', icon: '⚡' },
    { id: 'portfolio' as Page, label: 'Portfolio Optimizer', desc: 'Efficient Frontier · MPT', icon: '🎯' },
    { id: 'ai' as Page, label: 'AI Analyst', desc: 'Ollama llama3.2', icon: '🤖' },
    { id: 'notebook' as Page, label: 'Research Notebook', desc: 'Notes · PDF Reports', icon: '📓' },
  ]

  return (
    <div className="space-y-6 animate-slide-up">
      {/* Header */}
      <div>
        <h1 className="text-t-text text-xl font-semibold">Research Dashboard</h1>
        <p className="text-t-muted text-sm mt-1">Local quantitative research environment — all computation runs on your machine</p>
      </div>

      {/* Macro snapshot */}
      <section>
        <div className="section-title mb-3">MACRO SNAPSHOT</div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <MetricCard label="Fed Funds Rate" value={fedRate != null ? `${fedRate.toFixed(2)}%` : '—'}
            sub={macro?.FEDFUNDS?.date} color="amber" />
          <MetricCard label="CPI (Urban)" value={cpi != null ? cpi.toFixed(1) : '—'}
            sub={macro?.CPIAUCSL?.date} color="teal" />
          <MetricCard label="Unemployment" value={unrate != null ? `${unrate.toFixed(1)}%` : '—'}
            sub={macro?.UNRATE?.date} color={unrate > 5 ? 'red' : 'green'} />
          <MetricCard label="Cached Tickers" value={String(tickers.length)} sub="in local DB" color="teal" />
        </div>
      </section>

      {/* Backtest summary */}
      <section>
        <div className="section-title mb-3">BACKTEST ACTIVITY</div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
          <MetricCard label="Total Backtests" value={String(history.length)} sub="all time" />
          <MetricCard label="Best Sharpe" value={bestRun ? fmt(bestRun.sharpe_ratio) : '—'}
            sub={bestRun ? bestRun.strategy_name : 'no runs yet'} color="green" />
          <MetricCard label="Best CAGR" value={bestRun ? pct((bestRun.cagr || 0) * 100) : '—'}
            sub={bestRun ? bestRun.tickers : ''} color="amber" />
        </div>

        {history.length > 0 ? (
          <div className="panel overflow-hidden">
            <div className="px-4 py-2 border-b border-t-border flex items-center justify-between">
              <span className="section-title">RECENT RUNS</span>
              <button onClick={() => onNavigate('backtester')} className="text-xs text-t-teal hover:underline font-mono">
                New backtest →
              </button>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-t-muted text-xs uppercase tracking-wider border-b border-t-border">
                  <th className="text-left px-4 py-2">Strategy</th>
                  <th className="text-left px-4 py-2">Tickers</th>
                  <th className="text-right px-4 py-2">Sharpe</th>
                  <th className="text-right px-4 py-2">CAGR</th>
                  <th className="text-right px-4 py-2">Max DD</th>
                  <th className="text-right px-4 py-2">Date</th>
                </tr>
              </thead>
              <tbody>
                {history.slice(0, 8).map((run) => (
                  <tr key={run.id} className="table-row">
                    <td className="px-4 py-2.5 font-mono text-t-teal text-xs">
                      {run.strategy_name.replace('_', ' ').toUpperCase()}
                    </td>
                    <td className="px-4 py-2.5 text-t-muted text-xs font-mono">{run.tickers}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold
                      text-t-text">
                      <span className={(run.sharpe_ratio || 0) > 1 ? 'text-t-green' : (run.sharpe_ratio || 0) > 0 ? 'text-t-amber' : 'text-t-red'}>
                        {fmt(run.sharpe_ratio)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs">
                      <span className={(run.cagr || 0) > 0 ? 'text-t-green' : 'text-t-red'}>
                        {pct((run.cagr || 0) * 100)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-t-red">
                      {pct((run.max_drawdown || 0) * 100)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-t-muted">
                      {run.timestamp.slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="panel p-8 text-center">
            <p className="text-t-muted text-sm">No backtests yet. Head to the Backtester to run your first strategy.</p>
            <button onClick={() => onNavigate('backtester')} className="btn-primary mt-3">
              Go to Backtester
            </button>
          </div>
        )}
      </section>

      {/* Module grid */}
      <section>
        <div className="section-title mb-3">RESEARCH MODULES</div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {modules.map(m => (
            <button
              key={m.id}
              onClick={() => onNavigate(m.id)}
              className="card text-left hover:border-t-teal hover:border-opacity-40 transition-all group"
            >
              <div className="text-2xl mb-2">{m.icon}</div>
              <div className="text-t-text font-medium text-sm group-hover:text-t-teal transition-colors">{m.label}</div>
              <div className="text-t-muted text-xs mt-1 font-mono">{m.desc}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Cached tickers */}
      {tickers.length > 0 && (
        <section>
          <div className="section-title mb-3">CACHED TICKERS ({tickers.length})</div>
          <div className="flex flex-wrap gap-2">
            {tickers.map(t => (
              <span key={t} className="tag">{t}</span>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
