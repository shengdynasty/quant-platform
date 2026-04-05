import json
import httpx
from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from models.schemas import AIRequest

router = APIRouter(prefix="/ai", tags=["ai"])

OLLAMA_URL = "http://localhost:11434/api/generate"
MODEL = "llama3.2"

SYSTEM_PROMPT = """You are a quantitative analyst assistant with deep expertise in factor models, portfolio theory, options pricing, and algorithmic trading. You give precise, technically accurate analysis. You cite specific numbers from the data provided. You are direct and do not hedge excessively. When you identify weaknesses, you explain why they matter quantitatively."""


def _build_prompt(req: AIRequest) -> str:
    ctx = req.context or {}

    if req.mode == "backtest_critic":
        m = ctx.get("metrics", {})
        return f"""Analyze this backtest result as a quantitative analyst:

Strategy: {ctx.get('strategy_name', 'Unknown')}
Tickers: {', '.join(ctx.get('tickers', []))}
Period: {ctx.get('start_date', '')} to {ctx.get('end_date', '')}

Performance vs SPY Benchmark:
- Strategy CAGR: {m.get('cagr', 0)*100:.2f}% | Benchmark CAGR: {m.get('benchmark_cagr', 0)*100:.2f}%
- Sharpe Ratio: {m.get('sharpe_ratio', 0):.3f} | Benchmark Sharpe: {m.get('benchmark_sharpe', 0):.3f}
- Sortino Ratio: {m.get('sortino_ratio', 0):.3f}
- Max Drawdown: {m.get('max_drawdown', 0)*100:.2f}% (on {m.get('max_drawdown_date', 'N/A')})
- Win Rate: {m.get('win_rate', 0)*100:.1f}% | Avg Win: {m.get('avg_win', 0)*100:.2f}% | Avg Loss: {m.get('avg_loss', 0)*100:.2f}%
- Total Trades: {m.get('total_trades', 0)}
- Annual Volatility: {m.get('annual_volatility', 0)*100:.2f}%

User message: {req.message}

Provide a critical analysis: compare performance to benchmark, identify specific weaknesses with quantitative justification, explain what market conditions would hurt this strategy, and suggest concrete parameter improvements."""

    elif req.mode == "factor_interpreter":
        loadings = ctx.get("loadings", [])
        loadings_str = "\n".join([
            f"  {l['factor']}: beta={l['beta']:.3f}, t={l['tstat']:.2f}, p={l['pvalue']:.3f}"
            for l in loadings
        ])
        return f"""Interpret these Fama-French 4-factor regression results:

Alpha (annualised): {ctx.get('alpha_annualized', 0)*100:.2f}% (t={ctx.get('alpha_tstat', 0):.2f}, p={ctx.get('alpha_pvalue', 0):.3f})
R-squared: {ctx.get('r_squared', 0):.3f}
Factor Loadings:
{loadings_str}

User message: {req.message}

Explain in precise quantitative terms: Is the alpha statistically meaningful? What style exposures dominate? In what market environments will this portfolio outperform/underperform? What risks are not captured by these factors?"""

    elif req.mode == "portfolio_advisor":
        ms = ctx.get("max_sharpe_weights", [])
        ms_stats = ctx.get("max_sharpe_stats", {})
        weights_str = "\n".join([f"  {w['ticker']}: {w['weight']*100:.1f}%" for w in ms])
        return f"""Advise on this optimised portfolio:

Max-Sharpe Portfolio Weights:
{weights_str}

Expected Annual Return: {ms_stats.get('annual_return', 0)*100:.2f}%
Expected Annual Volatility: {ms_stats.get('annual_volatility', 0)*100:.2f}%
Expected Sharpe Ratio: {ms_stats.get('sharpe_ratio', 0):.3f}

User message: {req.message}

Analyse: the risk/return tradeoff, concentration risk, whether these weights seem reasonable given likely correlations, and what type of investor (by risk tolerance and horizon) this portfolio suits."""

    else:  # free_chat
        context_str = ""
        if ctx:
            context_str = f"\n\nSession context:\n{json.dumps(ctx, indent=2)[:2000]}"
        return f"{req.message}{context_str}"


@router.post("/analyze")
async def analyze(req: AIRequest):
    prompt = _build_prompt(req)

    async def generate():
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(120.0)) as client:
                async with client.stream(
                    "POST",
                    OLLAMA_URL,
                    json={"model": MODEL, "prompt": prompt, "system": SYSTEM_PROMPT, "stream": True},
                ) as response:
                    if response.status_code != 200:
                        msg = f"Ollama returned HTTP {response.status_code}. Is Ollama running?"
                        yield f"data: {json.dumps({'content': msg})}\n\n"
                        yield "data: [DONE]\n\n"
                        return

                    async for line in response.aiter_lines():
                        if not line:
                            continue
                        try:
                            chunk = json.loads(line)
                            if not chunk.get("done", False) and "response" in chunk:
                                yield f"data: {json.dumps({'content': chunk['response']})}\n\n"
                        except json.JSONDecodeError:
                            pass

                    yield "data: [DONE]\n\n"

        except httpx.ConnectError:
            msg = "Cannot connect to Ollama at localhost:11434. Start Ollama and ensure llama3.2 is pulled (`ollama pull llama3.2`)."
            yield f"data: {json.dumps({'content': msg})}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'content': f'Error: {str(e)}'})}\n\n"
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
