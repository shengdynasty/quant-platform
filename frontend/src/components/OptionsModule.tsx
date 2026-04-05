import { useState, useEffect, useCallback } from 'react'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine
} from 'recharts'
import { priceOption, getPayoff, type Greeks, type PayoffPoint } from '../lib/api'

const STRATEGIES = [
  { value: 'long_call', label: 'Long Call' },
  { value: 'long_put', label: 'Long Put' },
  { value: 'covered_call', label: 'Covered Call' },
  { value: 'protective_put', label: 'Protective Put' },
  { value: 'straddle', label: 'Straddle' },
  { value: 'strangle', label: 'Strangle' },
  { value: 'iron_condor', label: 'Iron Condor' },
]

function GreekCard({ name, value, desc }: { name: string; value: number; desc: string }) {
  const color = value > 0 ? 'text-t-green' : value < 0 ? 'text-t-red' : 'text-t-muted'
  return (
    <div className="card">
      <div className="metric-label">{name}</div>
      <div className={`text-xl font-mono font-bold ${color}`}>{value.toFixed(4)}</div>
      <div className="text-xs text-t-muted mt-1">{desc}</div>
    </div>
  )
}

function Slider({ label, value, min, max, step, unit = '', onChange }: {
  label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void
}) {
  return (
    <div>
      <div className="flex justify-between mb-1">
        <label className="label mb-0">{label}</label>
        <span className="text-t-teal text-xs font-mono">{value.toFixed(step < 1 ? 2 : 0)}{unit}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        className="w-full accent-[#00d4aa] cursor-pointer"
      />
    </div>
  )
}

export default function OptionsModule() {
  const [spot, setSpot] = useState(100)
  const [strike, setStrike] = useState(100)
  const [dte, setDte] = useState(30)
  const [rfr, setRfr] = useState(0.05)
  const [iv, setIv] = useState(0.25)
  const [optType, setOptType] = useState<'call' | 'put'>('call')
  const [strategy, setStrategy] = useState('long_call')

  const [price, setPrice] = useState<number | null>(null)
  const [greeks, setGreeks] = useState<Greeks | null>(null)
  const [payoff, setPayoff] = useState<PayoffPoint[]>([])
  const [payoffLoading, setPayoffLoading] = useState(false)

  // Recalculate price & greeks live
  useEffect(() => {
    priceOption({ spot, strike, days_to_expiry: dte, risk_free_rate: rfr, implied_vol: iv, option_type: optType })
      .then(r => { setPrice(r.price); setGreeks(r.greeks) })
      .catch(() => {})
  }, [spot, strike, dte, rfr, iv, optType])

  const fetchPayoff = useCallback(async () => {
    setPayoffLoading(true)
    try {
      const res = await getPayoff({ strategy, spot, strike, days_to_expiry: dte, risk_free_rate: rfr, implied_vol: iv })
      setPayoff(res.points)
    } catch { /* ignore */ }
    finally { setPayoffLoading(false) }
  }, [strategy, spot, strike, dte, rfr, iv])

  useEffect(() => { fetchPayoff() }, [fetchPayoff])

  const breakEvens = payoff.filter((_, i) => {
    if (i === 0) return false
    return Math.sign(payoff[i - 1].payoff) !== Math.sign(payoff[i].payoff)
  }).map(p => p.spot)

  return (
    <div className="space-y-5 animate-slide-up">
      <h1 className="text-t-text text-xl font-semibold">Options Pricing & Analysis</h1>

      <div className="grid grid-cols-[320px_1fr] gap-5">
        {/* Controls */}
        <div className="space-y-4">
          <div className="panel p-4 space-y-4">
            <div className="section-title">BLACK-SCHOLES INPUTS</div>

            <div className="flex gap-2">
              <button
                className={`flex-1 py-2 rounded text-sm font-semibold transition-all ${optType === 'call' ? 'bg-t-teal text-t-bg' : 'bg-t-bg text-t-muted border border-t-border hover:text-t-text'}`}
                onClick={() => setOptType('call')}
              >
                CALL
              </button>
              <button
                className={`flex-1 py-2 rounded text-sm font-semibold transition-all ${optType === 'put' ? 'bg-t-red text-white' : 'bg-t-bg text-t-muted border border-t-border hover:text-t-text'}`}
                onClick={() => setOptType('put')}
              >
                PUT
              </button>
            </div>

            <Slider label="Spot Price ($)" value={spot} min={10} max={500} step={1} onChange={setSpot} />
            <Slider label="Strike Price ($)" value={strike} min={10} max={500} step={1} onChange={setStrike} />
            <Slider label="Days to Expiry" value={dte} min={1} max={730} step={1} unit="d" onChange={setDte} />
            <Slider label="Risk-Free Rate" value={rfr * 100} min={0} max={10} step={0.1} unit="%" onChange={v => setRfr(v / 100)} />
            <Slider label="Implied Volatility" value={iv * 100} min={1} max={150} step={1} unit="%" onChange={v => setIv(v / 100)} />
          </div>

          {/* Option price */}
          {price !== null && (
            <div className="card">
              <div className="metric-label">Option Price</div>
              <div className="text-3xl font-mono font-bold text-t-teal">${price.toFixed(4)}</div>
              <div className="text-xs text-t-muted font-mono mt-1">
                Intrinsic: ${Math.max(optType === 'call' ? spot - strike : strike - spot, 0).toFixed(4)}
                &nbsp;· Time Value: ${Math.max(price - Math.max(optType === 'call' ? spot - strike : strike - spot, 0), 0).toFixed(4)}
              </div>
            </div>
          )}

          {/* Strategy selector */}
          <div className="panel p-4 space-y-3">
            <div className="section-title">PAYOFF STRATEGY</div>
            <select className="input" value={strategy} onChange={e => setStrategy(e.target.value)}>
              {STRATEGIES.map(s => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
            {breakEvens.length > 0 && (
              <div className="text-xs font-mono text-t-amber">
                Break-even: {breakEvens.map(b => `$${b.toFixed(2)}`).join(', ')}
              </div>
            )}
          </div>
        </div>

        {/* Results */}
        <div className="space-y-4">
          {/* Greeks */}
          {greeks && (
            <div className="grid grid-cols-5 gap-3">
              <GreekCard name="Delta" value={greeks.delta} desc="Price sensitivity / $1 move" />
              <GreekCard name="Gamma" value={greeks.gamma} desc="Delta change / $1 move" />
              <GreekCard name="Theta" value={greeks.theta} desc="Daily time decay ($)" />
              <GreekCard name="Vega" value={greeks.vega} desc="Value / 1% IV change" />
              <GreekCard name="Rho" value={greeks.rho} desc="Value / 1% rate change" />
            </div>
          )}

          {/* Payoff diagram */}
          <div className="panel p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="section-title">P&L AT EXPIRY — {STRATEGIES.find(s => s.value === strategy)?.label.toUpperCase()}</div>
              {payoffLoading && (
                <svg className="animate-spin w-3 h-3 text-t-teal" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                </svg>
              )}
            </div>
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={payoff} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1a2744" />
                <XAxis dataKey="spot" tick={{ fontSize: 10, fill: '#6b7fa8', fontFamily: 'JetBrains Mono' }}
                  tickFormatter={v => `$${v}`} />
                <YAxis tick={{ fontSize: 10, fill: '#6b7fa8', fontFamily: 'JetBrains Mono' }}
                  tickFormatter={v => `$${v.toFixed(1)}`} />
                <Tooltip
                  contentStyle={{ background: '#070f24', border: '1px solid #1a2744', borderRadius: 6, fontSize: 11 }}
                  formatter={(v: number) => [`$${v.toFixed(4)}`, 'P&L']}
                  labelFormatter={v => `Spot: $${v}`}
                />
                <ReferenceLine y={0} stroke="#6b7fa8" strokeDasharray="4 2" />
                <ReferenceLine x={spot} stroke="#f59e0b" strokeDasharray="3 3" label={{ value: 'Current', position: 'top', fill: '#f59e0b', fontSize: 10 }} />
                <ReferenceLine x={strike} stroke="#6b7fa8" strokeDasharray="2 2" label={{ value: 'Strike', position: 'insideTopRight', fill: '#6b7fa8', fontSize: 10 }} />
                <Line
                  type="monotone"
                  dataKey="payoff"
                  stroke="#00d4aa"
                  dot={false}
                  strokeWidth={2.5}
                  name="P&L"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Greeks explanation table */}
          <div className="panel p-4">
            <div className="section-title mb-3">GREEKS SUMMARY</div>
            <div className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm font-mono">
              {greeks && [
                ['Delta interpretation', `A $1 rise in spot changes option value by ${greeks.delta > 0 ? '+' : ''}$${greeks.delta.toFixed(4)}`],
                ['Gamma', `Delta changes by ${greeks.gamma > 0 ? '+' : ''}${greeks.gamma.toFixed(6)} per $1 spot move`],
                ['Theta (daily)', `Option loses $${Math.abs(greeks.theta).toFixed(4)} of value per day`],
                ['Vega', `A 1% rise in IV changes value by ${greeks.vega > 0 ? '+' : ''}$${greeks.vega.toFixed(4)}`],
                ['Rho', `A 1% rate rise changes value by ${greeks.rho > 0 ? '+' : ''}$${greeks.rho.toFixed(4)}`],
                ['Moneyness', spot > strike ? (optType === 'call' ? 'In-the-money (call)' : 'Out-of-the-money (put)') : spot < strike ? (optType === 'call' ? 'Out-of-the-money (call)' : 'In-the-money (put)') : 'At-the-money'],
              ].map(([k, v]) => (
                <div key={k} className="flex flex-col gap-0.5">
                  <span className="text-t-muted text-xs">{k}</span>
                  <span className="text-t-text text-xs">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
