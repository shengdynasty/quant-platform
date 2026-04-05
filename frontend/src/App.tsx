import { useState, useEffect } from 'react'
import Sidebar from './components/Sidebar'
import Dashboard from './components/Dashboard'
import Backtester from './components/Backtester'
import FactorExplorer from './components/FactorExplorer'
import OptionsModule from './components/OptionsModule'
import PortfolioOptimizer from './components/PortfolioOptimizer'
import AIAnalyst from './components/AIAnalyst'
import ResearchNotebook from './components/ResearchNotebook'

type Page = 'dashboard' | 'backtester' | 'factors' | 'options' | 'portfolio' | 'ai' | 'notebook'

export default function App() {
  const [page, setPage] = useState<Page>('dashboard')

  // Keyboard shortcuts 1–7
  useEffect(() => {
    const pages: Page[] = ['dashboard', 'backtester', 'factors', 'options', 'portfolio', 'ai', 'notebook']
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return
      const n = parseInt(e.key)
      if (n >= 1 && n <= 7) setPage(pages[n - 1])
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const renderPage = () => {
    switch (page) {
      case 'dashboard':  return <Dashboard onNavigate={setPage} />
      case 'backtester': return <Backtester />
      case 'factors':    return <FactorExplorer />
      case 'options':    return <OptionsModule />
      case 'portfolio':  return <PortfolioOptimizer />
      case 'ai':         return <AIAnalyst />
      case 'notebook':   return <ResearchNotebook />
    }
  }

  return (
    <div className="flex h-screen overflow-hidden bg-t-bg">
      <Sidebar active={page} onChange={setPage} />
      <main className="flex-1 overflow-hidden flex flex-col">
        {/* Top bar */}
        <div className="h-10 min-h-[40px] border-b border-t-border bg-t-panel flex items-center px-5 gap-4">
          <span className="text-xs font-mono text-t-muted uppercase tracking-widest">
            {page.toUpperCase().replace('_', ' ')}
          </span>
          <div className="flex-1" />
          <span className="text-xs font-mono text-t-muted">
            {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
          </span>
          <div className="w-px h-4 bg-t-border" />
          <span className="text-xs font-mono text-t-teal">QUANT v1.0</span>
        </div>
        {/* Content */}
        <div className="flex-1 overflow-auto p-5 animate-fade-in" key={page}>
          {renderPage()}
        </div>
      </main>
    </div>
  )
}
