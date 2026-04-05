import React from 'react'

type Page = 'dashboard' | 'backtester' | 'factors' | 'options' | 'portfolio' | 'ai' | 'notebook'

interface Props {
  active: Page
  onChange: (p: Page) => void
}

interface NavItem {
  id: Page
  label: string
  icon: React.ReactNode
  shortcut: string
}

const items: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    shortcut: '1',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-5 h-5">
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </svg>
    ),
  },
  {
    id: 'backtester',
    label: 'Backtester',
    shortcut: '2',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-5 h-5">
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
      </svg>
    ),
  },
  {
    id: 'factors',
    label: 'Factor Explorer',
    shortcut: '3',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-5 h-5">
        <line x1="18" y1="20" x2="18" y2="10" />
        <line x1="12" y1="20" x2="12" y2="4" />
        <line x1="6" y1="20" x2="6" y2="14" />
      </svg>
    ),
  },
  {
    id: 'options',
    label: 'Options',
    shortcut: '4',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-5 h-5">
        <circle cx="12" cy="12" r="10" />
        <line x1="2" y1="12" x2="22" y2="12" />
        <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
      </svg>
    ),
  },
  {
    id: 'portfolio',
    label: 'Portfolio Optimizer',
    shortcut: '5',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-5 h-5">
        <path d="M21.21 15.89A10 10 0 118 2.83" />
        <path d="M22 12A10 10 0 0012 2v10z" />
      </svg>
    ),
  },
  {
    id: 'ai',
    label: 'AI Analyst',
    shortcut: '6',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-5 h-5">
        <path d="M12 2a2 2 0 012 2v2a2 2 0 01-2 2 2 2 0 01-2-2V4a2 2 0 012-2z" />
        <path d="M5 8a7 7 0 0114 0" />
        <rect x="2" y="9" width="20" height="11" rx="2" />
        <line x1="8" y1="14" x2="8" y2="14" strokeWidth={2} strokeLinecap="round" />
        <line x1="12" y1="14" x2="12" y2="14" strokeWidth={2} strokeLinecap="round" />
        <line x1="16" y1="14" x2="16" y2="14" strokeWidth={2} strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'notebook',
    label: 'Research Notebook',
    shortcut: '7',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="w-5 h-5">
        <path d="M4 19.5A2.5 2.5 0 016.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
        <line x1="8" y1="7" x2="16" y2="7" />
        <line x1="8" y1="11" x2="16" y2="11" />
        <line x1="8" y1="15" x2="12" y2="15" />
      </svg>
    ),
  },
]

export default function Sidebar({ active, onChange }: Props) {
  return (
    <nav className="w-[220px] min-w-[220px] bg-t-panel border-r border-t-border flex flex-col h-full">
      {/* Logo */}
      <div className="px-4 py-5 border-b border-t-border">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded bg-t-teal bg-opacity-20 border border-t-teal border-opacity-30 flex items-center justify-center">
            <span className="text-t-teal text-xs font-mono font-bold">Q</span>
          </div>
          <div>
            <div className="text-t-text text-sm font-semibold tracking-wide">QUANT</div>
            <div className="text-t-muted text-xs font-mono">RESEARCH PLATFORM</div>
          </div>
        </div>
      </div>

      {/* Nav items */}
      <div className="flex-1 py-3 overflow-y-auto">
        {items.map((item) => {
          const isActive = active === item.id
          return (
            <button
              key={item.id}
              onClick={() => onChange(item.id)}
              className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-all duration-150 group relative
                ${isActive
                  ? 'text-t-teal bg-t-teal bg-opacity-10 border-r-2 border-t-teal'
                  : 'text-t-muted hover:text-t-text hover:bg-t-hover'
                }`}
            >
              {isActive && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-6 bg-t-teal rounded-r" />
              )}
              <span className={isActive ? 'text-t-teal' : 'text-t-muted group-hover:text-t-text transition-colors'}>
                {item.icon}
              </span>
              <span className="text-sm font-medium flex-1">{item.label}</span>
              <span className={`text-xs font-mono px-1.5 py-0.5 rounded border
                ${isActive ? 'border-t-teal text-t-teal border-opacity-40' : 'border-t-border text-t-muted'}`}>
                {item.shortcut}
              </span>
            </button>
          )
        })}
      </div>

      {/* Status */}
      <div className="px-4 py-3 border-t border-t-border">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-t-green animate-pulse-slow" />
          <span className="text-xs text-t-muted font-mono">LOCAL MODE</span>
        </div>
        <div className="text-xs text-t-muted font-mono mt-1 opacity-60">
          FastAPI :8000 · Ollama :11434
        </div>
      </div>
    </nav>
  )
}
