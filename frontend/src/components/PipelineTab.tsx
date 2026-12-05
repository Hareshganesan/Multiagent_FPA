import { useState } from 'react';
import { api, formatDateShort } from '../api';
import type { HealthResponse, PipelineState } from '../types';

interface PipelineTabProps {
  health: HealthResponse;
  pipeline: PipelineState;
  onStartPipeline: (workflow: string, region?: string) => Promise<void>;
  onRefreshHealth: () => Promise<void>;
}

const AGENT_CARDS = [
  {
    index: '01',
    key: 'api_agent',
    name: 'API AGENT',
    role: 'Yahoo Finance live prices, market caps and earnings',
    file: 'agents/api_agent.py',
  },
  {
    index: '02',
    key: 'scraping_agent',
    name: 'SCRAPING AGENT',
    role: 'Google News RSS and Firecrawl or BS4 sentiment scoring',
    file: 'agents/scraping_agent.py',
  },
  {
    index: '03',
    key: 'retriever_agent',
    name: 'RETRIEVER AGENT',
    role: 'MiniLM embeddings and FAISS vector store for RAG',
    file: 'agents/retriever_agent.py',
  },
  {
    index: '04',
    key: 'analysis_agent',
    name: 'ANALYSIS AGENT',
    role: 'Allocation, VaR 95/99, Sharpe and earnings surprises',
    file: 'agents/analysis_agent.py',
  },
  {
    index: '05',
    key: 'language_agent',
    name: 'LANGUAGE AGENT',
    role: 'Gemini LLM synthesis, morning briefs and response cache',
    file: 'agents/language_agent.py',
  },
  {
    index: '06',
    key: 'voice_agent',
    name: 'VOICE AGENT',
    role: 'Speech recognition and gTTS audio synthesis',
    file: 'agents/voice_agent.py',
  },
];

export function PipelineTab({
  health,
  pipeline,
  onStartPipeline,
  onRefreshHealth,
}: PipelineTabProps) {
  const [geminiKey, setGeminiKey] = useState('');
  const [firecrawlKey, setFirecrawlKey] = useState('');
  const [savingEnv, setSavingEnv] = useState(false);
  const [envNotice, setEnvNotice] = useState<string | null>(null);

  const isRunning = pipeline.status === 'running';

  const handleSaveEnv = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEnv(true);
    setEnvNotice(null);
    try {
      const res = await api.saveEnv({
        gemini_api_key: geminiKey || undefined,
        firecrawl_api_key: firecrawlKey || undefined,
      });
      setGeminiKey('');
      setFirecrawlKey('');
      setEnvNotice(
        res.updated.length
          ? `SAVED ${res.updated.join(', ')} TO .ENV`
          : 'NO NON-EMPTY KEYS SUBMITTED'
      );
      await onRefreshHealth();
    } catch (err) {
      setEnvNotice(err instanceof Error ? err.message : 'FAILED TO SAVE .ENV');
    } finally {
      setSavingEnv(false);
    }
  };

  return (
    <div className="border-x border-[#0E0E0E]">
      {/* 6-Agent Topology */}
      <div className="p-5 lg:p-6 border-b border-[#0E0E0E] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider">
              MULTI-AGENT ARCHITECTURE (6/6 MODULES)
            </h3>
            <p className="text-[11px] font-mono-num uppercase text-[#5C5A54] mt-0.5">
              LIVE READINESS ACROSS PYTHON AGENT MODULES
            </p>
          </div>
          <div className="text-xs font-mono-num uppercase border border-[#0E0E0E] px-2.5 py-1 bg-[#EAE7E0]">
            FAISS VECTORS: {health.files.vector_store.vectors}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 border-t border-l border-[#0E0E0E]">
          {AGENT_CARDS.map((card) => {
            const ok = health.agents[card.key];
            return (
              <div
                key={card.key}
                className="p-4 border-r border-b border-[#0E0E0E] flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-xs font-mono-num">
                  <span className="font-bold">
                    {card.index} {card.name}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-semibold border ${
                      ok
                        ? 'border-[#0F7B3F] text-[#0F7B3F]'
                        : 'border-[#D12C1A] text-[#D12C1A]'
                    }`}
                  >
                    {ok ? 'READY' : 'MISSING'}
                  </span>
                </div>
                <p className="text-xs text-[#4A4842] leading-snug">{card.role}</p>
                <div className="text-[10px] font-mono-num text-[#5C5A54] pt-1">{card.file}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Pipeline Runner + Logs + API Key Config */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-7 p-5 lg:p-6 border-b lg:border-b-0 lg:border-r border-[#0E0E0E] space-y-4">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider">
              EXECUTE AGENT WORKFLOWS
            </h3>
            <p className="text-[11px] font-mono-num uppercase text-[#5C5A54] mt-0.5">
              TRIGGER LIVE MARKET DATA, SCRAPING, OR FAISS INDEXING
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 border-t border-l border-[#0E0E0E]">
            <button
              disabled={isRunning}
              onClick={() => onStartPipeline('quick_analysis')}
              className="p-4 border-r border-b border-[#0E0E0E] text-left hover:bg-[#0E0E0E] hover:text-[#F3F1EC] transition cursor-pointer disabled:opacity-45"
            >
              <div className="flex items-center justify-between text-xs font-bold font-mono-num uppercase">
                <span>QUICK ANALYSIS</span>
                <span>RUN</span>
              </div>
              <p className="text-[11px] opacity-75 mt-1">
                API Agent and Analysis Agent (~30s, no Gemini key needed)
              </p>
            </button>

            <button
              disabled={isRunning}
              onClick={() => onStartPipeline('rebuild_index')}
              className="p-4 border-r border-b border-[#0E0E0E] text-left hover:bg-[#0E0E0E] hover:text-[#F3F1EC] transition cursor-pointer disabled:opacity-45"
            >
              <div className="flex items-center justify-between text-xs font-bold font-mono-num uppercase">
                <span>REBUILD FAISS INDEX</span>
                <span>RUN</span>
              </div>
              <p className="text-[11px] opacity-75 mt-1">
                Re-chunks latest JSON outputs into vector_store (~10s)
              </p>
            </button>

            <button
              disabled={isRunning}
              onClick={() => onStartPipeline('sentiment_check', 'East Asia')}
              className="p-4 border-r border-b border-[#0E0E0E] text-left hover:bg-[#0E0E0E] hover:text-[#F3F1EC] transition cursor-pointer disabled:opacity-45"
            >
              <div className="flex items-center justify-between text-xs font-bold font-mono-num uppercase">
                <span>SENTIMENT CHECK</span>
                <span>RUN</span>
              </div>
              <p className="text-[11px] opacity-75 mt-1">
                Scrapes latest East Asia Google News RSS and articles (~1-2m)
              </p>
            </button>

            <button
              disabled={isRunning}
              onClick={() => onStartPipeline('full_pipeline')}
              className="p-4 border-r border-b border-[#0E0E0E] text-left hover:bg-[#0E0E0E] hover:text-[#F3F1EC] transition cursor-pointer disabled:opacity-45"
            >
              <div className="flex items-center justify-between text-xs font-bold font-mono-num uppercase">
                <span>FULL PIPELINE</span>
                <span>RUN</span>
              </div>
              <p className="text-[11px] opacity-75 mt-1">
                Executes API, Scraping, FAISS Index and Analysis (~5-10m)
              </p>
            </button>
          </div>

          {/* Pipeline Console */}
          <div className="border border-[#0E0E0E] bg-[#0E0E0E] text-[#F3F1EC] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] font-mono-num uppercase">
              <span>
                PIPELINE CONSOLE / {pipeline.status.toUpperCase()}
                {pipeline.step ? ` / ${pipeline.step.toUpperCase()}` : ''}
              </span>
              <span>{pipeline.progress}%</span>
            </div>
            <div className="h-1.5 w-full border border-[#5C5A54] bg-[#0E0E0E]">
              <div
                className="h-full bg-[#F3F1EC] transition-all duration-300"
                style={{ width: `${pipeline.progress}%` }}
              />
            </div>
            <div className="h-36 overflow-y-auto font-mono-num text-[11px] text-[#D7D4CC] space-y-1 pt-1">
              {pipeline.logs.length === 0 ? (
                <div className="text-[#85827A]">
                  NO PIPELINE RUN STARTED IN THIS SESSION. SELECT A WORKFLOW ABOVE.
                </div>
              ) : (
                pipeline.logs.map((line, i) => <div key={i}>{line}</div>)
              )}
            </div>
          </div>
        </div>

        {/* .env API Keys */}
        <div className="lg:col-span-5 p-5 lg:p-6 space-y-5">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider">
              ENVIRONMENT AND API KEYS
            </h3>
            <p className="text-[11px] font-mono-num uppercase text-[#5C5A54] mt-0.5">
              WRITES LOCALLY TO PROJECT .ENV FILE
            </p>
          </div>

          <div className="grid grid-cols-3 border border-[#0E0E0E] text-center text-[11px] font-mono-num uppercase">
            <div className="p-2.5 border-r border-[#0E0E0E]">
              <div className="text-[#5C5A54]">GEMINI</div>
              <div
                className={`font-bold mt-0.5 ${
                  health.env.gemini_configured ? 'text-[#0F7B3F]' : 'text-[#D12C1A]'
                }`}
              >
                {health.env.gemini_configured ? 'SET' : 'MISSING'}
              </div>
            </div>
            <div className="p-2.5 border-r border-[#0E0E0E]">
              <div className="text-[#5C5A54]">FIRECRAWL</div>
              <div className="font-bold mt-0.5 text-[#0E0E0E]">
                {health.env.firecrawl_configured ? 'SET' : 'OPTIONAL'}
              </div>
            </div>
            <div className="p-2.5">
              <div className="text-[#5C5A54]">FMP</div>
              <div className="font-bold mt-0.5 text-[#0E0E0E]">
                {health.env.fmp_configured ? 'SET' : 'OPTIONAL'}
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveEnv} className="space-y-3">
            <div>
              <label className="block text-[11px] font-mono-num uppercase text-[#5C5A54] mb-1">
                GEMINI_API_KEY
              </label>
              <input
                type="password"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder={health.env.gemini_configured ? 'CONFIGURED' : 'ENTER KEY'}
                className="w-full px-3 py-2 text-xs font-mono-num bg-[#F3F1EC] border border-[#0E0E0E] text-[#0E0E0E] focus:outline-none focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono-num uppercase text-[#5C5A54] mb-1">
                FIRECRAWL_API_KEY (OPTIONAL)
              </label>
              <input
                type="password"
                value={firecrawlKey}
                onChange={(e) => setFirecrawlKey(e.target.value)}
                placeholder="ENTER KEY"
                className="w-full px-3 py-2 text-xs font-mono-num bg-[#F3F1EC] border border-[#0E0E0E] text-[#0E0E0E] focus:outline-none focus:bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={savingEnv}
              className="brutalist-btn-solid w-full py-2.5 text-xs font-mono-num uppercase cursor-pointer disabled:opacity-50"
            >
              {savingEnv ? 'SAVING' : 'SAVE KEYS TO .ENV'}
            </button>
            {envNotice && (
              <div className="text-xs font-mono-num uppercase text-[#0E0E0E]">{envNotice}</div>
            )}
          </form>

          <div className="pt-3 border-t border-[#0E0E0E] space-y-1.5 text-[11px] font-mono-num">
            <div className="font-bold uppercase">ACTIVE DATA SNAPSHOTS</div>
            <div className="flex justify-between gap-2">
              <span className="text-[#5C5A54]">MARKET:</span>
              <span className="truncate">{health.files.market.filename || 'NONE'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#5C5A54]">SENTIMENT:</span>
              <span className="truncate">{health.files.sentiment.filename || 'NONE'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#5C5A54]">ANALYSIS:</span>
              <span className="truncate">{health.files.analysis.filename || 'NONE'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#5C5A54]">CHECKED:</span>
              <span>{formatDateShort(health.timestamp)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
