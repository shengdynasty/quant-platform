import { useState, useCallback } from 'react'
import {
  LineChart, Line, AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, ReferenceLine
} from 'recharts'
import { runBacktest, streamAI, type BacktestResult, type BacktestConfig } from '../lib/api'

const STRATEGY_PARAMS: Record<string, { label: string; key: string; default: number; min: number; max: number; step: number }[]> = {
  sma_crossover: [
    { label: 'Short Window (days)', key: 'short_window', default: 20, min: 5, max: 100, step: 1 },
    { label: 'Long Window (days)', key: 'long_window', default: 50, min: 20, max: 300, step: 1 },
  ],
  rsi_mean_reversion: [
    { label: 'RSI Period', key: 'period', default: 14, min: 5, max: 30, step: 1 },
    { label: 'Oversold Threshold', key: 'oversold', default: 30, min: 10, max: 45, step: 1 },
    { label: 'Overbought Threshold', key: 'overbought', default: 70, min: 55, max: 90, step: 1 },
  ],
  momentum: [
    { label: 'Lookback (days)', key: 'lookback_days', default: 63, min: 20, max: 252, step: 1 },
    { label: 'Top N% to Buy', key: 'top_n_pct', default: 0.3, min: 0.1, max: 0.5, step: 0.05 },
  ],
}

function Spinner() {
  return (
    <svg className="animate-spin w-4 h-4 text-t-teal" fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
    </svg>
  )
}

function MetricRow({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="flex justify-between py-2 border-b border-t-border last:border-0">
      <span className="text-t-muted text-xs uppercase tracking-wide">{label}</span>
      <span className={`font-mono text-sm font-semibold ${color || 'text-t-text'}`}>{value}</span>
    </div>
  )
}

const pct = (n: number) => `${(n * 100).toFixed(2)}%`
const f4 = (n: number) => n.toFixed(4)
const f2 = (n: number) => n.toFixed(2)

export default function Backtester() {
  const [tickers, setTickers] = useState<string[]>(['AAPL'])
  const [tickerInput, setTickerInput] = useState('')
  const [startDate, setStartDate] = useState('2020-01-01')
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10))
  const [strategy, setStrategy] = useState<'sma_crossover' | 'rsi_mean_reversion' | 'momentum'>('sma_crossover')
  const [params, setParams] = useState<Record<string, number>>({
    short_window: 20, long_window: 50,
    period: 14, oversold: 30, overbought: 70,
    lookback_days: 63, top_n_pct: 0.3,
  })
  const [capital, setCapital] = useState(100000)
  const [posSize, setPosSize] = useState(0.95)
  const [slippage, setSlippage] = useState(5)
  const [commission, setCommission] = useState(1)

  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<BacktestResult | null>(null)
  const [aiText, setAiText] = useState('')
  const [aiLoading, setAiLoading] = useState(false)

  const addTicker = () => {
    const t = tickerInput.trim().toUpperCase()
    if (t && !tickers.includes(t)) setTickers(prev => [...prev, t])
    setTickerInput('')
  }

  const handleRun = async () => {
    setRunning(true)
    setError(null)
    setResult(null)
    setAiText('')

    const config: BacktestConfig = {
      tickers,
      start_date: startDate,
      end_date: endDate,
      strategy_type: strategy,
      parameters: params,
      initial_capital: capital,
      position_size: posSize,
      slippage_bps: slippage,
      commission_per_trade: commission,
    }

    try {
      const res = await runBacktest(config)
      setResult(res)

      // Auto-run AI backtest critic
      setAiLoading(true)
      setAiText('')
      await streamAI(
        {
          mode: 'backtest_critic',
          message: 'Provide a thorough critical analysis of this backtest.',
          context: {
            strategy_name: res.strategy_name,
            tickers: res.tickers,
            start_date: res.start_date,
            end_date: res.end_date,
            metrics: res.metrics,
          },
        },
        (chunk) => setAiText(prev => prev + chunk),
        () => setAiLoading(false),
      )
    } catch (e: any) {
      setError(e.message)
    } finally {
      setRunning(false)
    }
  }

  const chartData = result?.equity_curve.filter((_, i) => i % Math.max(1, Math.floor(result.equity_curve.length / 250)) === 0) || []
  const ddData = result?.drawdown_curve.filter((_, i) => i % Math.max(1, Math.floor((result?.drawdown_curve.length || 1) / 250)) === 0) || []
  const m = result?.metrics

  return (
    <div className="space-y-5 animate-slide-up">
      <h1 className="text-t-text text-xl font-semibold">Strategy Backtester</h1>

      <div className="grid grid-cols-[380px_1fr] gap-5">
        {/* ── Config panel ─────────────────────────────────────────────── */}
        <div className="space-y-4">
          <div className="panel p-4 space-y-4">
            <div className="section-title">STRATEGY CONFIG</div>

            {/* Strategy type */}
            <div>
              <label className="label">Strategy Type</label>
              <select
                className="input"
                value={strategy}
                onChange={e => setStrategy(e.target.value as any)}
              >
                <option value="sma_crossover">SMA Crossover</option>
                <option value="rsi_mean_reversion">RSI Mean Reversion</option>
                <option value="momentum">Momentum</option>
              </select>
            </div>

            {/* Tickers */}
            <div>
              <label className="label">Tickers</label>
              <div className="flex gap-2 mb-2">
                <input
                  className="input"
                  placeholder="AAPL"
                  value={tickerInput}
                  onChange={e => setTickerInput(e.target.value.toUpperCase())}
                  onKeyDown={e => e.key === 'Enter' && addTicker()}
                />
                <button className="btn-secondary px-3" onClick={addTicker}>+</button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {tickers.map(t => (
                  <button
                    key={t}
                    onClick={() => setTickers(prev => prev.filter(x => x !== t))}
                    className="tag hover:bg-t-red hover:bg-opacity-20 hover:text-t-red transition-colors"
                  >
                    {t} ×
                  </button>
                ))}
              </div>
            </div>

            {/* Dates */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Start Date</label>
                <input type="date" className="input" value={startDate} onChange={e => setStartDate(e.target.value)} />
              </div>
              <div>
                <label className="label">End Date</label>
                <input type="date" className="input" value={endDate} onChange={e => setEndDate(e.target.value)} />
              </div>
            </div>

            {/* Strategy params */}
            <div className="space-y-3">
              <div className="section-title">PARAMETERS</div>
              {STRATEGY_PARAMS[strategy].map(p => (
                <div key={p.key}>
                  <div className="flex justify-between mb-1">
                    <label className="label mb-0">{p.label}</label>
                    <span className="text-t-teal text-xs font-mono">{params[p.key]}</span>
                  </div>
                  <input
                    type="range"
                    min={p.min} max={p.max} step={p.step}
                    value={params[p.key] ?? p.default}
                    onChange={e => setParams(prev => ({ ...prev, [p.key]: parseFloat(e.target.value) }))}
                    className="w-full accent-[#00d4aa] cursor-pointer"
                  />
                </div>
              ))}
            </div>

            {/* Execution */}
            <div className="space-y-3">
              <div className="section-title">EXECUTION</div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Capital ($)</label>
                  <input type="number" className="input" value={capital}
                    onChange={e => setCapital(parseFloat(e.target.value))} />
                </div>
                <div>
                  <label className="label">Position Size</label>
                  <input type="number" className="input" value={posSize} step={0.05} min={0.1} max={1}
                    onChange={e => setPosSize(parseFloat(e.target.value))} />
                </div>
                <div>
                  <label className="label">Slippage (bps)</label>
                  <input type="number" className="input" value={slippage}
                    onChange={e => setSlippage(parseFloat(e.target.value))} />
                </div>
                <div>
                  <label className="label">Commission ($)</label>
                  <input type="number" className="input" value={commission}
                    onChange={e => setCommission(parseFloat(e.target.value))} />
                </div>
              </div>
            </div>

            <button
              className="btn-primary w-full flex items-center justify-center gap-2"
              onClick={handleRun}
              disabled={running || tickers.length === 0}
            >
              {running ? <><Spinner /> Running backtest…</> : '▶ Run Backtest'}
            </button>

            {error && (
              <div className="bg-t-red bg-opacity-10 border border-t-red border-opacity-30 rounded p-3 text-t-red text-xs font-mono">
                {error}
              </div>
            )}
          </div>
        </div>

        {/* ── Results panel ─────────────────────────────────────────────── */}
        <div className="space-y-4">
          {!result && !running && (
            <div className="panel p-12 text-center text-t-muted">
              <div className="text-4xl mb-3 opacity-30">📈</div>
              <p className="text-sm">Configure a strategy and click Run Backtest to see results.</p>
            </div>
          )}

          {running && (
            <div className="panel p-12 text-center">
              <Spinner />
              <p className="text-t-muted text-sm mt-3">Running backtest & fetching data…</p>
            </div>
          )}

          {result && m && (
            <>
              {/* Metrics grid */}
              <div className="grid grid-cols-4 gap-3">
                {[
                  { label: 'Sharpe Ratio', value: f4(m.sharpe_ratio), color: m.sharpe_ratio > 1 ? 'text-t-green' : m.sharpe_ratio > 0 ? 'text-t-amber' : 'text-t-red' },
                  { label: 'CAGR', value: pct(m.cagr), color: m.cagr > 0 ? 'text-t-green' : 'text-t-red' },
                  { label: 'Max Drawdown', value: pct(m.max_drawdown), color: 'text-t-red' },
                  { label: 'Sortino', value: f4(m.sortino_ratio), color: m.sortino_ratio > 1 ? 'text-t-green' : 'text-t-amber' },
                  { label: 'Win Rate', value: pct(m.win_rate), color: m.win_rate > 0.5 ? 'text-t-green' : 'text-t-amber' },
                  { label: 'Avg Win', value: pct(m.avg_win), color: 'text-t-green' },
                  { label: 'Avg Loss', value: pct(m.avg_loss), color: 'text-t-red' },
                  { label: 'Total Trades', value: String(m.total_trades), color: 'text-t-text' },
                ].map(({ label, value, color }) => (
                  <div key={label} className="card">
                    <div className="metric-label">{label}</div>
                    <div className={`text-xl font-mono font-bold ${color}`}>{value}</div>
                  </div>
                ))}
              </div>

              {/* Benchmark comparison */}
              <div className="panel p-3 flex gap-8 items-center">
                <span className="section-title">VS. SPY BENCHMARK</span>
                <div className="flex gap-6">
                  <span className="text-xs font-mono">
                    Strategy CAGR: <span className={m.cagr > 0 ? 'text-t-green' : 'text-t-red'}>{pct(m.cagr)}</span>
                    {' '}| Sharpe: <span className="text-t-teal">{f4(m.sharpe_ratio)}</span>
                  </span>
                  <span className="text-t-border">|</span>
                  <span className="text-xs font-mono">
                    SPY CAGR: <span className="text-t-amber">{pct(m.benchmark_cagr)}</span>
                    {' '}| Sharpe: <span className="text-t-amber">{f4(m.benchmark_sharpe)}</span>
                  </span>
                </div>
              </div>

              {/* Equity curve */}
              <div className="panel p-4">
                <div className="section-title mb-3">EQUITY CURVE</div>
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1a2744" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#6b7fa8', fontFamily: 'JetBrains Mono' }}
                      tickFormatter={v => v.slice(0, 7)} interval="preserveStartEnd" />
                    <YAxis tick={{ fontSize: 10, fill: '#6b7fa8', fontFamily: 'JetBrains Mono' }}
                      tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} />
                    <Tooltip
                      contentStyle={{ background: '#070f24', border: '1px solid #1a2744', borderRadius: 6, fontSize: 11 }}
                      labelStyle={{ color: '#6b7fa8' }}
                      formatter={(v: number, name: string) => [`$${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`, name === 'value' ? 'Strategy' : 'SPY B&H']}
                    />
                    <Legend formatter={v => v === 'value' ? 'Strategy' : 'SPY Buy & Hold'} wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="value" stroke="#00d4aa" dot={false} strokeWidth={2} name="value" />
                    <Line type="monotone" dataKey="benchmark" stroke="#f59e0b" dot={false} strokeWidth={1.5} strokeDasharray="5 3" name="benchmark" />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* Drawdown chart */}
              <div className="panel p-4">
                <div className="section-title mb-3">DRAWDOWN</div>
                <ResponsiveContainer width="100%" height={140}>
                  <AreaChart data={ddData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1a2744" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#6b7fa8', fontFamily: 'JetBrains Mono' }}
                      tickFormatter={v => v.slice(0, 7)} interval="preserveStartEnd" />
                    <YAxis tick={{ fontSize: 10, fill: '#6b7fa8', fontFamily: 'JetBrains Mono' }}
                      tickFormatter={v => `${v.toFixed(0)}%`} />
                    <Tooltip
                      contentStyle={{ background: '#070f24', border: '1px solid #1a2744', borderRadius: 6, fontSize: 11 }}
                      formatter={(v: number) => [`${v.toFixed(2)}%`, 'Drawdown']}
                    />
                    <ReferenceLine y={0} stroke="#1a2744" />
                    <Area type="monotone" dataKey="drawdown" stroke="#ef4444" fill="#ef4444" fillOpacity={0.2} dot={false} strokeWidth={1.5} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              {/* AI Analyst panel */}
              <div className="panel p-4">
                <div className="flex items-center gap-2 mb-3">
                  <div className="section-title">AI BACKTEST CRITIC</div>
                  {aiLoading && <Spinner />}
                </div>
                {aiText ? (
                  <div className="text-t-text text-sm leading-relaxed whitespace-pre-wrap font-mono bg-t-bg rounded p-3 max-h-64 overflow-y-auto">
                    {aiText}
                    {aiLoading && <span className="animate-pulse text-t-teal">▌</span>}
                  </div>
                ) : aiLoading ? (
                  <div className="text-t-muted text-sm font-mono">Ollama is thinking…</div>
                ) : (
                  <div className="text-t-muted text-sm">AI analysis will appear here after the backtest completes.</div>
                )}
              </div>

              {/* Run ID info */}
              <div className="text-xs text-t-muted font-mono">
                Run ID: #{result.run_id} · {result.start_date} → {result.end_date} · {result.trades.length} trades total
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
