import { useState } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine, Cell
} from 'recharts'
import { analyzeFactors, streamAI, type FactorAnalysis, type Holding } from '../lib/api'

function Spinner() {
  return (
    <svg className="animate-spin w-4 h-4 text-t-teal" fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
    </svg>
  )
}

const FACTOR_COLORS: Record<string, string> = {
  'Mkt-RF': '#3b82f6',
  SMB: '#10b981',
  HML: '#f59e0b',
  UMD: '#8b5cf6',
}

const FACTOR_LABELS: Record<string, string> = {
  'Mkt-RF': 'Market Risk',
  SMB: 'Small-Cap (SMB)',
  HML: 'Value (HML)',
  UMD: 'Momentum (UMD)',
}

export default function FactorExplorer() {
  const [holdings, setHoldings] = useState<Holding[]>([{ ticker: 'AAPL', weight: 0.5 }, { ticker: 'MSFT', weight: 0.5 }])
  const [tickerInput, setTickerInput] = useState('')
  const [weightInput, setWeightInput] = useState('0.5')
  const [startDate, setStartDate] = useState('2019-01-01')
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10))

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<FactorAnalysis | null>(null)
  const [aiText, setAiText] = useState('')
  const [aiLoading, setAiLoading] = useState(false)

  const addHolding = () => {
    const t = tickerInput.trim().toUpperCase()
    const w = parseFloat(weightInput) || 0
    if (!t || w <= 0) return
    setHoldings(prev => {
      const existing = prev.find(h => h.ticker === t)
      if (existing) return prev.map(h => h.ticker === t ? { ...h, weight: w } : h)
      return [...prev, { ticker: t, weight: w }]
    })
    setTickerInput('')
  }

  const totalWeight = holdings.reduce((s, h) => s + h.weight, 0)

  const handleAnalyze = async () => {
    if (holdings.length === 0) return
    setLoading(true)
    setError(null)
    setResult(null)
    setAiText('')

    try {
      const res = await analyzeFactors(holdings, startDate, endDate)
      setResult(res)

      setAiLoading(true)
      await streamAI(
        {
          mode: 'factor_interpreter',
          message: 'Provide a thorough interpretation of these factor loadings.',
          context: res,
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

  const chartData = result?.loadings.map(l => ({
    factor: FACTOR_LABELS[l.factor] || l.factor,
    beta: l.beta,
    key: l.factor,
  })) || []

  const sigStar = (p: number) => p < 0.01 ? '***' : p < 0.05 ? '**' : p < 0.1 ? '*' : ''

  return (
    <div className="space-y-5 animate-slide-up">
      <h1 className="text-t-text text-xl font-semibold">Factor Model Explorer</h1>
      <p className="text-t-muted text-sm -mt-3">
        Fama-French 4-factor regression (Mkt-RF, SMB, HML + Momentum) on your portfolio
      </p>

      <div className="grid grid-cols-[340px_1fr] gap-5">
        {/* Config */}
        <div className="panel p-4 space-y-4 h-fit">
          <div className="section-title">PORTFOLIO HOLDINGS</div>

          <div className="space-y-2">
            {holdings.map((h, i) => (
              <div key={i} className="flex items-center gap-2 bg-t-bg rounded p-2">
                <span className="tag flex-1 text-center">{h.ticker}</span>
                <input
                  type="number"
                  className="input w-20 text-right"
                  value={h.weight}
                  step={0.05}
                  min={0.01}
                  max={1}
                  onChange={e => setHoldings(prev => prev.map((x, j) =>
                    j === i ? { ...x, weight: parseFloat(e.target.value) || 0 } : x
                  ))}
                />
                <button
                  onClick={() => setHoldings(prev => prev.filter((_, j) => j !== i))}
                  className="text-t-muted hover:text-t-red transition-colors text-sm"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div className={`text-xs font-mono ${Math.abs(totalWeight - 1) > 0.01 ? 'text-t-amber' : 'text-t-green'}`}>
            Total weight: {totalWeight.toFixed(2)} {Math.abs(totalWeight - 1) > 0.01 ? '(weights normalised automatically)' : '✓'}
          </div>

          <div className="flex gap-2">
            <input
              className="input flex-1"
              placeholder="GOOGL"
              value={tickerInput}
              onChange={e => setTickerInput(e.target.value.toUpperCase())}
              onKeyDown={e => e.key === 'Enter' && addHolding()}
            />
            <input
              type="number"
              className="input w-20"
              placeholder="0.3"
              value={weightInput}
              step={0.05}
              onChange={e => setWeightInput(e.target.value)}
            />
            <button className="btn-secondary px-3" onClick={addHolding}>+</button>
          </div>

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

          <button
            className="btn-primary w-full flex items-center justify-center gap-2"
            onClick={handleAnalyze}
            disabled={loading || holdings.length === 0}
          >
            {loading ? <><Spinner /> Analyzing…</> : '▶ Run Factor Analysis'}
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
              <div className="text-4xl mb-3 opacity-30">🔬</div>
              <p className="text-sm">Add holdings and run factor analysis to see results.</p>
            </div>
          )}

          {loading && (
            <div className="panel p-12 text-center">
              <Spinner />
              <p className="text-t-muted text-sm mt-3">Running OLS regression against Fama-French factors…</p>
            </div>
          )}

          {result && (
            <>
              {/* Alpha & fit */}
              <div className="grid grid-cols-4 gap-3">
                {[
                  {
                    label: 'Alpha (Ann.)',
                    value: `${(result.alpha_annualized * 100).toFixed(2)}%`,
                    color: result.alpha_annualized > 0 ? 'text-t-green' : 'text-t-red',
                  },
                  {
                    label: 'Alpha t-stat',
                    value: result.alpha_tstat.toFixed(3),
                    color: Math.abs(result.alpha_tstat) > 2 ? 'text-t-amber' : 'text-t-muted',
                  },
                  {
                    label: 'Alpha p-value',
                    value: result.alpha_pvalue.toFixed(3),
                    color: result.alpha_pvalue < 0.05 ? 'text-t-green' : 'text-t-muted',
                  },
                  {
                    label: 'R²',
                    value: result.r_squared.toFixed(3),
                    color: result.r_squared > 0.8 ? 'text-t-teal' : 'text-t-amber',
                  },
                ].map(({ label, value, color }) => (
                  <div key={label} className="card">
                    <div className="metric-label">{label}</div>
                    <div className={`text-xl font-mono font-bold ${color}`}>{value}</div>
                  </div>
                ))}
              </div>

              {/* Factor loadings bar chart */}
              <div className="panel p-4">
                <div className="section-title mb-3">FACTOR LOADINGS (BETA)</div>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1a2744" />
                    <XAxis dataKey="factor" tick={{ fontSize: 10, fill: '#6b7fa8', fontFamily: 'JetBrains Mono' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#6b7fa8', fontFamily: 'JetBrains Mono' }} />
                    <Tooltip
                      contentStyle={{ background: '#070f24', border: '1px solid #1a2744', borderRadius: 6, fontSize: 11 }}
                      formatter={(v: number) => [v.toFixed(4), 'Beta']}
                    />
                    <ReferenceLine y={0} stroke="#6b7fa8" strokeDasharray="3 3" />
                    <Bar dataKey="beta" radius={[3, 3, 0, 0]}>
                      {chartData.map((entry, i) => (
                        <Cell key={i} fill={FACTOR_COLORS[entry.key] || '#00d4aa'} fillOpacity={0.85} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Detailed table */}
              <div className="panel overflow-hidden">
                <div className="px-4 py-2 border-b border-t-border">
                  <span className="section-title">FACTOR DETAILS</span>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-t-muted text-xs uppercase tracking-wider border-b border-t-border">
                      <th className="text-left px-4 py-2">Factor</th>
                      <th className="text-right px-4 py-2">Beta</th>
                      <th className="text-right px-4 py-2">t-stat</th>
                      <th className="text-right px-4 py-2">p-value</th>
                      <th className="text-right px-4 py-2">Sig</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.loadings.map(l => (
                      <tr key={l.factor} className="table-row">
                        <td className="px-4 py-2.5">
                          <span className="font-mono text-xs font-semibold" style={{ color: FACTOR_COLORS[l.factor] || '#00d4aa' }}>
                            {l.factor}
                          </span>
                          <span className="text-t-muted text-xs ml-2">{FACTOR_LABELS[l.factor]}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold">
                          <span className={l.beta > 0 ? 'text-t-green' : 'text-t-red'}>{l.beta.toFixed(4)}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs">
                          <span className={Math.abs(l.tstat) > 2 ? 'text-t-amber' : 'text-t-muted'}>{l.tstat.toFixed(3)}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs">
                          <span className={l.pvalue < 0.05 ? 'text-t-green' : 'text-t-muted'}>{l.pvalue.toFixed(3)}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs text-t-amber">
                          {sigStar(l.pvalue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="px-4 py-2 border-t border-t-border text-xs text-t-muted font-mono">
                  * p&lt;0.1  ** p&lt;0.05  *** p&lt;0.01  |  Adj R² = {result.adj_r_squared.toFixed(3)}
                </div>
              </div>

              {/* AI Interpretation */}
              <div className="panel p-4">
                <div className="flex items-center gap-2 mb-3">
                  <div className="section-title">AI FACTOR INTERPRETATION</div>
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
                  <div className="text-t-muted text-sm">{result.interpretation}</div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
