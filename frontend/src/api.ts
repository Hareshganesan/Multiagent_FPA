import type {
  ChatResponse,
  DebateResult,
  HealthResponse,
  HoldingEntry,
  PipelineState,
  PortfolioResponse,
  RebalanceSimulationResult,
  SearchResultItem,
} from './types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(body || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getHealth: () => requestJson<HealthResponse>('/api/health'),
  getPortfolio: () => requestJson<PortfolioResponse>('/api/portfolio'),
  searchRag: (q: string, topK = 5) =>
    requestJson<{ query: string; count: number; results: SearchResultItem[] }>(
      `/api/search?q=${encodeURIComponent(q)}&top_k=${topK}`
    ),
  chat: (query: string, useRag = true) =>
    requestJson<ChatResponse>('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ query, use_rag: useRag }),
    }),
  generateBrief: () =>
    requestJson<ChatResponse>('/api/brief', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  textToSpeech: async (text: string): Promise<Blob> => {
    const res = await fetch('/api/voice/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) {
      throw new Error('Failed to generate TTS audio');
    }
    return res.blob();
  },
  runPipeline: (workflow: string, region?: string, symbol?: string) =>
    requestJson<{ started: boolean; workflow: string }>('/api/pipeline/run', {
      method: 'POST',
      body: JSON.stringify({ workflow, region, symbol }),
    }),
  getPipelineStatus: () => requestJson<PipelineState>('/api/pipeline/status'),
  saveEnv: (payload: {
    gemini_api_key?: string;
    firecrawl_api_key?: string;
    fmp_api_key?: string;
  }) =>
    requestJson<{ success: boolean; updated: string[]; env: HealthResponse['env'] }>(
      '/api/settings/env',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  getHoldings: () =>
    requestJson<{ holdings: Record<string, HoldingEntry> }>('/api/holdings'),
  saveHolding: (payload: HoldingEntry & { symbol: string }) =>
    requestJson<{ success: boolean; holdings: Record<string, HoldingEntry> }>(
      '/api/holdings',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  deleteHolding: (symbol: string) =>
    requestJson<{ success: boolean; holdings: Record<string, HoldingEntry> }>(
      `/api/holdings/${encodeURIComponent(symbol)}`,
      { method: 'DELETE' }
    ),
  resetHoldings: () =>
    requestJson<{ success: boolean; holdings: Record<string, HoldingEntry> }>(
      '/api/holdings/reset',
      { method: 'POST' }
    ),
  debateStock: (symbol: string) =>
    requestJson<DebateResult>(`/api/debate/${encodeURIComponent(symbol)}`, {
      method: 'POST',
    }),
  simulateRebalance: (regionWeights: Record<string, number>) =>
    requestJson<RebalanceSimulationResult>('/api/rebalance/simulate', {
      method: 'POST',
      body: JSON.stringify({ region_weights: regionWeights }),
    }),
};

export function formatCompactCurrency(value?: number | null): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e15) return `$${(value / 1e15).toFixed(2)}Q`;
  if (abs >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  return `$${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

export function formatPrice(value?: number | null): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatPercent(value?: number | null, withSign = true): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '—';
  const sign = withSign && value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export function cleanText(value?: string | null): string {
  if (!value) return '';
  return value
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatDateShort(iso?: string | null): string {
  if (!iso) return 'NONE';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d
    .toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    .toUpperCase();
}
