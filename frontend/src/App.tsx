import { useCallback, useEffect, useState } from 'react';
import { api, formatDateShort } from './api';
import { CopilotTab } from './components/CopilotTab';
import { MarketsTab } from './components/MarketsTab';
import { OverviewTab } from './components/OverviewTab';
import { PipelineTab } from './components/PipelineTab';
import { SentimentTab } from './components/SentimentTab';
import type { HealthResponse, PipelineState, PortfolioResponse, StockItem } from './types';

type TabId = 'overview' | 'markets' | 'sentiment' | 'copilot' | 'pipeline';

const NAV_ITEMS: { id: TabId; code: string; label: string }[] = [
  { id: 'overview', code: '01', label: 'OVERVIEW' },
  { id: 'markets', code: '02', label: 'EQUITIES' },
  { id: 'sentiment', code: '03', label: 'SENTIMENT' },
  { id: 'copilot', code: '04', label: 'COPILOT AND RAG' },
  { id: 'pipeline', code: '05', label: 'AGENTS AND PIPELINE' },
];

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioResponse | null>(null);
  const [pipeline, setPipeline] = useState<PipelineState>({
    status: 'idle',
    workflow: null,
    step: null,
    progress: 0,
    logs: [],
    started_at: null,
    finished_at: null,
    error: null,
  });
  const [selectedStock, setSelectedStock] = useState<StockItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [h, p] = await Promise.all([api.getHealth(), api.getPortfolio()]);
      setHealth(h);
      setPortfolio(p);
      setPipeline(h.pipeline);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to FastAPI backend');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (pipeline.status !== 'running') return;
    const timer = window.setInterval(async () => {
      try {
        const st = await api.getPipelineStatus();
        setPipeline(st);
        if (st.status !== 'running') {
          window.clearInterval(timer);
          loadData();
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [pipeline.status, loadData]);

  const handleStartPipeline = async (workflow: string, region?: string) => {
    await api.runPipeline(workflow, region);
    const st = await api.getPipelineStatus();
    setPipeline(st);
  };

  const handleSelectStockFromOverview = (stock: StockItem) => {
    setSelectedStock(stock);
    setActiveTab('markets');
  };

  const agentCount = health ? Object.values(health.agents).filter(Boolean).length : 0;

  return (
    <div className="min-h-screen bg-[#F3F1EC] text-[#0E0E0E] flex flex-col">
      {/* Top Architectural Masthead */}
      <header className="border-b border-[#0E0E0E] bg-[#F3F1EC] sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 lg:px-8">
          <div className="py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-[#C9C6BE]">
            <div className="flex items-baseline gap-4 flex-wrap">
              <h1 className="text-xl lg:text-2xl font-bold tracking-tight uppercase">
                MULTIAGENT FPA
              </h1>
              <span className="text-[11px] font-mono-num uppercase text-[#5C5A54]">
                ASIAN TECH PORTFOLIO SYSTEM
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono-num uppercase">
              <span className="border border-[#0E0E0E] px-2.5 py-1 bg-[#EAE7E0]">
                AGENTS {health ? `${agentCount}/6` : 'WAIT'}
              </span>
              <span className="border border-[#0E0E0E] px-2.5 py-1 bg-[#EAE7E0]">
                FAISS {health?.files.vector_store.vectors ?? 0}
              </span>
              <span
                className={`border px-2.5 py-1 ${
                  health?.env.gemini_configured
                    ? 'border-[#0F7B3F] text-[#0F7B3F]'
                    : 'border-[#D12C1A] text-[#D12C1A]'
                }`}
              >
                GEMINI {health?.env.gemini_configured ? 'READY' : 'MISSING'}
              </span>
              {pipeline.status === 'running' && (
                <span className="bg-[#0E0E0E] text-[#F3F1EC] px-2.5 py-1">
                  RUNNING {pipeline.progress}%
                </span>
              )}
              <button
                onClick={loadData}
                className="brutalist-btn px-3 py-1 cursor-pointer uppercase"
              >
                SYNC
              </button>
            </div>
          </div>

          {/* Horizontal Tab Strip */}
          <div className="flex items-stretch justify-between flex-wrap gap-2 py-2.5">
            <nav className="flex items-center flex-wrap border-l border-t border-[#0E0E0E]">
              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setActiveTab(item.id)}
                    className={`px-3.5 py-2 text-xs font-mono-num uppercase border-r border-b border-[#0E0E0E] cursor-pointer transition ${
                      active
                        ? 'bg-[#0E0E0E] text-[#F3F1EC] font-semibold'
                        : 'bg-[#F3F1EC] text-[#0E0E0E] hover:bg-[#EAE7E0]'
                    }`}
                  >
                    {item.code} {item.label}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center text-[11px] font-mono-num uppercase text-[#5C5A54]">
              SNAPSHOT {formatDateShort(portfolio?.timestamps.market)} /{' '}
              {portfolio?.stocks.length ?? 0} EQUITIES
            </div>
          </div>

          {/* Live Asian Exchange Session Bar */}
          {health?.sessions && health.sessions.length > 0 && (
            <div className="py-2 border-t border-[#C9C6BE] flex items-center gap-2 overflow-x-auto text-[10px] font-mono-num uppercase">
              <span className="text-[#5C5A54] shrink-0 font-semibold">SESSIONS</span>
              {health.sessions.map((s) => (
                <span
                  key={s.code}
                  className={`px-2 py-0.5 border shrink-0 flex items-center gap-1.5 ${
                    s.status === 'OPEN'
                      ? 'border-[#0F7B3F] bg-[#0F7B3F] text-[#F3F1EC]'
                      : s.status === 'LUNCH'
                      ? 'border-[#0E0E0E] bg-[#EAE7E0] text-[#0E0E0E]'
                      : 'border-[#C9C6BE] text-[#5C5A54]'
                  }`}
                >
                  <span className="font-bold">{s.code}</span>
                  <span>{s.local_time}</span>
                  <span>{s.status}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* Main Grid Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 lg:px-8 pb-10">
        {loading ? (
          <div className="border border-t-0 border-[#0E0E0E] p-12 text-center text-xs font-mono-num uppercase">
            CONNECTING TO MULTIAGENT_FPA BACKEND...
          </div>
        ) : error ? (
          <div className="border border-t-0 border-[#D12C1A] p-6 text-xs font-mono-num uppercase text-[#D12C1A] space-y-2">
            <div className="font-bold">BACKEND CONNECTION ERROR</div>
            <div>{error}</div>
          </div>
        ) : (
          <div className="border-b border-[#0E0E0E]">
            {activeTab === 'overview' && portfolio && (
              <OverviewTab
                portfolio={portfolio}
                onSelectStock={handleSelectStockFromOverview}
                onNavigateTab={setActiveTab}
              />
            )}
            {activeTab === 'markets' && portfolio && (
              <MarketsTab
                stocks={portfolio.stocks}
                selectedStock={selectedStock}
                onSelectStock={setSelectedStock}
                onHoldingsChanged={loadData}
              />
            )}
            {activeTab === 'sentiment' && portfolio && (
              <SentimentTab portfolio={portfolio} />
            )}
            {activeTab === 'copilot' && health && (
              <CopilotTab
                geminiConfigured={health.env.gemini_configured}
                vectorReady={health.files.vector_store.ready}
                vectorCount={health.files.vector_store.vectors}
                onOpenSettings={() => setActiveTab('pipeline')}
              />
            )}
            {activeTab === 'pipeline' && health && (
              <PipelineTab
                health={health}
                pipeline={pipeline}
                onStartPipeline={handleStartPipeline}
                onRefreshHealth={loadData}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
