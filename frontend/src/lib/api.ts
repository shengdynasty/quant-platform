const BASE = 'http://localhost:8000'

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options?.headers },
    ...options,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    throw new Error(err.detail || `HTTP ${res.status}`)
  }
  return res.json()
}

// ── Data ──────────────────────────────────────────────────────────────────────

export const getPriceData = (ticker: string, start: string, end: string) =>
  request<{ ticker: string; data: PriceBar[] }>(`/data/price?ticker=${encodeURIComponent(ticker)}&start=${start}&end=${end}`)

export const getMacroData = (series: string, start = '2015-01-01') =>
  request<{ series: string; data: MacroPoint[] }>(`/data/macro?series=${series}&start=${start}`)

export const getCachedTickers = () =>
  request<{ tickers: string[]; count: number }>('/data/tickers')

export const getMacroSnapshot = () =>
  request<Record<string, { date: string; value: number; label: string } | null>>('/data/macro/snapshot')

// ── Backtest ──────────────────────────────────────────────────────────────────

export interface BacktestConfig {
  tickers: string[]
  start_date: string
  end_date: string
  strategy_type: 'sma_crossover' | 'rsi_mean_reversion' | 'momentum'
  parameters: Record<string, number | string>
  initial_capital: number
  position_size: number
  slippage_bps: number
  commission_per_trade: number
}

export const runBacktest = (config: BacktestConfig) =>
  request<BacktestResult>('/backtest/run', { method: 'POST', body: JSON.stringify(config) })

export const getBacktestHistory = (limit = 20) =>
  request<BacktestSummary[]>(`/backtest/history?limit=${limit}`)

export const getBacktestRun = (id: number) =>
  request<any>(`/backtest/${id}`)

// ── Factors ───────────────────────────────────────────────────────────────────

export interface Holding { ticker: string; weight: number }
export const analyzeFactors = (holdings: Holding[], start_date = '2019-01-01', end_date?: string) =>
  request<FactorAnalysis>('/factors/analyze', {
    method: 'POST',
    body: JSON.stringify({ holdings, start_date, end_date }),
  })

export const getFactorData = () =>
  request<{ data: any[] }>('/factors/data')

export const refreshFactors = () =>
  request<{ message: string }>('/factors/refresh', { method: 'POST' })

// ── Options ───────────────────────────────────────────────────────────────────

export interface OptionsPriceReq {
  spot: number; strike: number; days_to_expiry: number
  risk_free_rate: number; implied_vol: number; option_type: string
}
export const priceOption = (req: OptionsPriceReq) =>
  request<{ price: number; greeks: Greeks }>('/options/price', { method: 'POST', body: JSON.stringify(req) })

export interface PayoffReq {
  strategy: string; spot: number; strike: number; days_to_expiry: number
  risk_free_rate: number; implied_vol: number
  strike2?: number; strike3?: number; strike4?: number; premium_paid?: number
}
export const getPayoff = (req: PayoffReq) =>
  request<{ strategy: string; points: PayoffPoint[] }>('/options/payoff', { method: 'POST', body: JSON.stringify(req) })

// ── Portfolio ─────────────────────────────────────────────────────────────────

export interface PortfolioOptReq {
  tickers: string[]
  start_date: string
  end_date?: string
  risk_free_rate: number
  max_weight: number
  min_weight: number
}
export const optimizePortfolio = (req: PortfolioOptReq) =>
  request<PortfolioResult>('/portfolio/optimize', { method: 'POST', body: JSON.stringify(req) })

// ── AI Analyst ────────────────────────────────────────────────────────────────

export interface AIReq {
  mode: 'backtest_critic' | 'factor_interpreter' | 'portfolio_advisor' | 'free_chat'
  message: string
  context?: Record<string, any>
}

export async function streamAI(
  req: AIReq,
  onChunk: (text: string) => void,
  onDone: () => void,
  signal?: AbortSignal,
) {
  const res = await fetch(`${BASE}/ai/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
    signal,
  })
  if (!res.body) { onDone(); return }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (line.startsWith('data: ')) {
        const payload = line.slice(6)
        if (payload === '[DONE]') { onDone(); return }
        try { onChunk(JSON.parse(payload).content) } catch { /* skip */ }
      }
    }
  }
  onDone()
}

// ── Notebook ──────────────────────────────────────────────────────────────────

export interface NoteCreate {
  title: string; body: string; tags: string
  linked_analysis_id?: number; linked_analysis_type?: string
}

export const createNote = (note: NoteCreate) =>
  request<Note>('/notebook/note', { method: 'POST', body: JSON.stringify(note) })

export const listNotes = (tag?: string, search?: string) => {
  const params = new URLSearchParams()
  if (tag) params.set('tag', tag)
  if (search) params.set('search', search)
  return request<Note[]>(`/notebook/notes?${params}`)
}

export const updateNote = (id: number, note: NoteCreate) =>
  request<Note>(`/notebook/note/${id}`, { method: 'PUT', body: JSON.stringify(note) })

export const deleteNote = (id: number) =>
  request<{ deleted: number }>(`/notebook/note/${id}`, { method: 'DELETE' })

export const getReportUrl = (backtestId: number) =>
  `${BASE}/notebook/report/${backtestId}`

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PriceBar { date: string; open: number; high: number; low: number; close: number; volume: number }
export interface MacroPoint { date: string; value: number }
export interface EquityPoint { date: string; value: number; benchmark: number }
export interface DrawdownPoint { date: string; drawdown: number }
export interface BacktestMetrics {
  cagr: number; sharpe_ratio: number; sortino_ratio: number
  max_drawdown: number; max_drawdown_date: string
  win_rate: number; avg_win: number; avg_loss: number
  total_trades: number; total_return: number; annual_volatility: number
  benchmark_cagr: number; benchmark_sharpe: number
}
export interface BacktestResult {
  run_id: number; strategy_name: string; tickers: string[]
  start_date: string; end_date: string
  equity_curve: EquityPoint[]; drawdown_curve: DrawdownPoint[]
  metrics: BacktestMetrics; trades: any[]
}
export interface BacktestSummary {
  id: number; timestamp: string; strategy_name: string
  tickers: string; sharpe_ratio: number; cagr: number; max_drawdown: number
}
export interface FactorLoading { factor: string; beta: number; tstat: number; pvalue: number }
export interface FactorAnalysis {
  alpha_annualized: number; alpha_tstat: number; alpha_pvalue: number
  r_squared: number; adj_r_squared: number
  loadings: FactorLoading[]; interpretation: string
}
export interface Greeks { delta: number; gamma: number; theta: number; vega: number; rho: number }
export interface PayoffPoint { spot: number; payoff: number }
export interface WeightEntry { ticker: string; weight: number }
export interface PortfolioStats { annual_return: number; annual_volatility: number; sharpe_ratio: number }
export interface FrontierPoint { volatility: number; ret: number; sharpe: number }
export interface PortfolioResult {
  max_sharpe_weights: WeightEntry[]; min_var_weights: WeightEntry[]; equal_weights: WeightEntry[]
  max_sharpe_stats: PortfolioStats; min_var_stats: PortfolioStats; equal_stats: PortfolioStats
  efficient_frontier: FrontierPoint[]
}
export interface Note {
  id: number; title: string; body: string; tags: string
  timestamp: string; linked_analysis_id?: number; linked_analysis_type?: string
}
