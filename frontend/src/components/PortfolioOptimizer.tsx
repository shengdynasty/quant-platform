import { useState } from 'react'
import {
  ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend
} from 'recharts'
import { optimizePortfolio, streamAI, type PortfolioResult } from '../lib/api'

function Spinner() {
  return (
    <svg className="animate-spin w-4 h-4 text-t-teal" fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
    </svg>
  )
}

const PALETTE = ['#00d4aa', '#f59e0b', '#3b82f6', '#8b5cf6', '#ef4444', '#10b981', '#06b6d4', '#f97316']

function StatBlock({ label, ret, vol, sharpe }: { label: string; ret: number; vol: number; sharpe: number }) {
  return (
    <div className="card">
      <div className="section-title mb-2">{label}</div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div>
          <div className="text-xs text-t-muted mb-0.5">Ann. Return</div>
          <div className={`font-mono text-sm font-bold ${ret > 0 ? 'text-t-green' : 'text-t-red'}`}>
            {(ret * 100).toFixed(2)}%
          </div>
        </div>
        <div>
          <div className="text-xs text-t-muted mb-0.5">Volatility</div>
          <div className="font-mono text-sm font-bold text-t-amber">{(vol * 100).toFixed(2)}%</div>
        </div>
        <div>
          <div className="text-xs text-t-muted mb-0.5">Sharpe</div>
          <div className={`font-mono text-sm font-bold ${sharpe > 1 ? 'text-t-green' : sharpe > 0 ? 'text-t-teal' : 'text-t-red'}`}>
            {sharpe.toFixed(3)}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function PortfolioOptimizer() {
  const [tickers, setTickers] = useState<string[]>(['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'SPY'])
  const [tickerInput, setTickerInput] = useState('')
  const [startDate, setStartDate] = useState('2019-01-01')
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10))
  const [rfr, setRfr] = useState(0.05)
  const [maxWeight, setMaxWeight] = useState(0.4)
  const [minWeight, setMinWeight] = useState(0.0)
  const [view, setView] = useState<'max_sharpe' | 'min_var' | 'equal'>('max_sharpe')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<PortfolioResult | null>(null)
  const [aiText, setAiText] = useState('')
  const [aiLoading, setAiLoading] = useState(false)

  const addTicker = () => {
    const t = tickerInput.trim().toUpperCase()
    if (t && !tickers.includes(t) && tickers.length < 12) setTickers(prev => [...prev, t])
    setTickerInput('')
  }

  const handleOptimize = async () => {
    setLoading(true)
    setError(null)
    setResult(null)
    setAiText('')
    try {
      const res = await optimizePortfolio({
        tickers, start_date: startDate, end_date: endDate,
        risk_free_rate: rfr, max_weight: maxWeight, min_weight: minWeight,
      })
      setResult(res)

      setAiLoading(true)
      await streamAI(
        {
          mode: 'portfolio_advisor',
          message: 'Analyse this optimised portfolio.',
          context: {
            max_sharpe_weights: res.max_sharpe_weights,
            max_sharpe_stats: res.max_sharpe_stats,
          },
        },
        (chunk) => setAiText(prev => prev + chunk),
        () => setAiLoading(false),
      )
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  const activeWeights = result
    ? view === 'max_sharpe' ? result.max_sharpe_weights
      : view === 'min_var' ? result.min_var_weights
      : result.equal_weights
    : []

  const activeStats = result
    ? view === 'max_sharpe' ? result.max_sharpe_stats
      : view === 'min_var' ? result.min_var_stats
      : result.equal_stats
    : null

  // Build frontier scatter data — separate optimal point
  const frontierData = result?.efficient_frontier || []
  const msStats = result?.max_sharpe_stats
  const mvStats = result?.min_var_stats

  return (
    <div className="space-y-5 animate-slide-up">
      <h1 className="text-t-text text-xl font-semibold">Portfolio Optimizer</h1>
      <p className="text-t-muted text-sm -mt-3">Modern Portfolio Theory — efficient frontier, max Sharpe, min variance</p>

      <div className="grid grid-cols-[300px_1fr] gap-5">
        {/* Config */}
        <div className="panel p-4 space-y-4 h-fit">
          <div className="section-title">UNIVERSE</div>

          <div className="flex gap-2">
            <input
              className="input"
              placeholder="NVDA"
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
          <div className="text-xs text-t-muted font-mono">{tickers.length} assets · max 12</div>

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

          <div className="space-y-3">
            <div className="section-title">CONSTRAINTS</div>
            <div>
              <div className="flex justify-between mb-1">
                <label className="label mb-0">Risk-Free Rate</label>
                <span className="text-t-teal text-xs font-mono">{(rfr * 100).toFixed(1)}%</span>
              </div>
              <input type="range" min={0} max={10} step={0.1} value={rfr * 100}
                onChange={e => setRfr(parseFloat(e.target.value) / 100)}
                className="w-full accent-[#00d4aa]" />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <label className="label mb-0">Max Weight</label>
                <span className="text-t-teal text-xs font-mono">{(maxWeight * 100).toFixed(0)}%</span>
              </div>
              <input type="range" min={10} max={100} step={5} value={maxWeight * 100}
                onChange={e => setMaxWeight(parseFloat(e.target.value) / 100)}
                className="w-full accent-[#00d4aa]" />
            </div>
            <div>
              <div className="flex justify-between mb-1">
                <label className="label mb-0">Min Weight</label>
                <span className="text-t-teal text-xs font-mono">{(minWeight * 100).toFixed(0)}%</span>
              </div>
              <input type="range" min={0} max={20} step={1} value={minWeight * 100}
                onChange={e => setMinWeight(parseFloat(e.target.value) / 100)}
                className="w-full accent-[#00d4aa]" />
            </div>
          </div>

          <button
            className="btn-primary w-full flex items-center justify-center gap-2"
            onClick={handleOptimize}
            disabled={loading || tickers.length < 2}
          >
            {loading ? <><Spinner /> Optimizing…</> : '▶ Optimize Portfolio'}
          </button>

          {error && (
            <div className="bg-t-red bg-opacity-10 border border-t-red border-opacity-30 rounded p-3 text-t-red text-xs font-mono">
              {error}
            </div>
          )}
        </div>

        {/* Results */}
        <div className="space-y-4">
          {!result && !loading && (
            <div className="panel p-12 text-center text-t-muted">
              <div className="text-4xl mb-3 opacity-30">🎯</div>
              <p className="text-sm">Add assets and click Optimize to compute the efficient frontier.</p>
            </div>
          )}

          {loading && (
            <div className="panel p-12 text-center">
              <Spinner />
              <p className="text-t-muted text-sm mt-3">Computing efficient frontier via scipy.optimize…</p>
            </div>
          )}

          {result && (
            <>
              {/* Portfolio selector */}
              <div className="flex gap-2">
                {[
                  { key: 'max_sharpe', label: 'Max Sharpe' },
                  { key: 'min_var', label: 'Min Variance' },
                  { key: 'equal', label: 'Equal Weight' },
                ].map(({ key, label }) => (
                  <button
                    key={key}
                    onClick={() => setView(key as any)}
                    className={`px-4 py-2 rounded text-sm font-semibold transition-all ${
                      view === key ? 'bg-t-teal text-t-bg' : 'bg-t-card text-t-muted border border-t-border hover:text-t-text'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Stats */}
              <div className="grid grid-cols-3 gap-3">
                <StatBlock label="MAX SHARPE" ret={result.max_sharpe_stats.annual_return}
                  vol={result.max_sharpe_stats.annual_volatility} sharpe={result.max_sharpe_stats.sharpe_ratio} />
                <StatBlock label="MIN VARIANCE" ret={result.min_var_stats.annual_return}
                  vol={result.min_var_stats.annual_volatility} sharpe={result.min_var_stats.sharpe_ratio} />
                <StatBlock label="EQUAL WEIGHT" ret={result.equal_stats.annual_return}
                  vol={result.equal_stats.annual_volatility} sharpe={result.equal_stats.sharpe_ratio} />
              </div>

              <div className="grid grid-cols-2 gap-4">
                {/* Efficient frontier */}
                <div className="panel p-4">
                  <div className="section-title mb-3">EFFICIENT FRONTIER</div>
                  <ResponsiveContainer width="100%" height={260}>
                    <ScatterChart margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1a2744" />
                      <XAxis dataKey="volatility" name="Volatility" type="number" domain={['auto', 'auto']}
                        tick={{ fontSize: 10, fill: '#6b7fa8', fontFamily: 'JetBrains Mono' }}
                        tickFormatter={v => `${(v * 100).toFixed(0)}%`} />
                      <YAxis dataKey="ret" name="Return" type="number" domain={['auto', 'auto']}
                        tick={{ fontSize: 10, fill: '#6b7fa8', fontFamily: 'JetBrains Mono' }}
                        tickFormatter={v => `${(v * 100).toFixed(0)}%`} />
                      <Tooltip
                        contentStyle={{ background: '#070f24', border: '1px solid #1a2744', borderRadius: 6, fontSize: 11 }}
                        formatter={(v: number, name: string) => [`${(v * 100).toFixed(2)}%`, name]}
                        cursor={{ strokeDasharray: '3 3' }}
                      />
                      <Scatter data={frontierData} fill="#3b82f6" fillOpacity={0.4} r={2} name="Portfolio" />
                      {/* Max Sharpe star */}
                      {msStats && (
                        <Scatter
                          data={[{ volatility: msStats.annual_volatility, ret: msStats.annual_return }]}
                          fill="#f59e0b" r={8} name="Max Sharpe" shape="star"
                        />
                      )}
                      {/* Min Var star */}
                      {mvStats && (
                        <Scatter
                          data={[{ volatility: mvStats.annual_volatility, ret: mvStats.annual_return }]}
                          fill="#00d4aa" r={7} name="Min Variance" shape="star"
                        />
                      )}
                    </ScatterChart>
                  </ResponsiveContainer>
                  <div className="flex gap-4 mt-2 justify-center text-xs font-mono text-t-muted">
                    <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-t-amber inline-block" />Max Sharpe</span>
                    <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-t-teal inline-block" />Min Variance</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />Simulated</span>
                  </div>
                </div>

                {/* Weights pie chart */}
                <div className="panel p-4">
                  <div className="section-title mb-3">
                    WEIGHTS — {view === 'max_sharpe' ? 'MAX SHARPE' : view === 'min_var' ? 'MIN VARIANCE' : 'EQUAL WEIGHT'}
                  </div>
                  <ResponsiveContainer width="100%" height={180}>
                    <PieChart>
                      <Pie
                        data={activeWeights.filter(w => w.weight > 0.001)}
                        dataKey="weight"
                        nameKey="ticker"
                        cx="50%"
                        cy="50%"
                        outerRadius={75}
                        strokeWidth={1}
                        stroke="#070f24"
                      >
                        {activeWeights.map((_, i) => (
                          <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ background: '#070f24', border: '1px solid #1a2744', borderRadius: 6, fontSize: 11 }}
                        formatter={(v: number) => [`${(v * 100).toFixed(2)}%`, 'Weight']}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  {/* Weight table */}
                  <div className="space-y-1 mt-2">
                    {activeWeights.sort((a, b) => b.weight - a.weight).map((w, i) => (
                      <div key={w.ticker} className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: PALETTE[i % PALETTE.length] }} />
                        <span className="text-xs font-mono text-t-teal w-16">{w.ticker}</span>
                        <div className="flex-1 bg-t-bg rounded-full h-1.5">
                          <div className="h-1.5 rounded-full" style={{ width: `${w.weight * 100}%`, background: PALETTE[i % PALETTE.length] }} />
                        </div>
                        <span className="text-xs font-mono text-t-text w-12 text-right">{(w.weight * 100).toFixed(1)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* AI advisor */}
              <div className="panel p-4">
                <div className="flex items-center gap-2 mb-3">
                  <div className="section-title">AI PORTFOLIO ADVISOR</div>
                  {aiLoading && <Spinner />}
                </div>
                {aiText ? (
                  <div className="text-t-text text-sm leading-relaxed whitespace-pre-wrap font-mono bg-t-bg rounded p-3 max-h-56 overflow-y-auto">
                    {aiText}
                    {aiLoading && <span className="animate-pulse text-t-teal">▌</span>}
                  </div>
                ) : aiLoading ? (
                  <div className="text-t-muted text-sm font-mono">Ollama is thinking…</div>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
