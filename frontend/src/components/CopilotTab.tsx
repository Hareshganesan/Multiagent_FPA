import { useRef, useState } from 'react';
import { api } from '../api';
import type { SearchResultItem } from '../types';

interface CopilotTabProps {
  geminiConfigured: boolean;
  vectorReady: boolean;
  vectorCount: number;
  onOpenSettings: () => void;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  meta?: string;
}

const SUGGESTED_PROMPTS = [
  'Which Asian tech stocks had the strongest earnings beats?',
  'Summarize East Asia vs South Asia performance and risk.',
  'Which stocks have positive sentiment and strong revenue growth?',
  'Explain our portfolio concentration risk and VaR metrics.',
];

export function CopilotTab({
  geminiConfigured,
  vectorReady,
  vectorCount,
  onOpenSettings,
}: CopilotTabProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        'Ready to analyze your Asian tech portfolio using structured metrics, scraped news sentiment, and FAISS semantic retrieval. Submit a query or generate a morning brief.',
      meta: 'MULTI-AGENT RAG COPILOT',
    },
  ]);
  const [input, setInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [briefLoading, setBriefLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);

  const [ragQuery, setRagQuery] = useState('high earnings growth East Asia semiconductor');
  const [ragResults, setRagResults] = useState<SearchResultItem[]>([]);
  const [ragLoading, setRagLoading] = useState(false);
  const [ragError, setRagError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const sendQuery = async (text?: string) => {
    const q = (text ?? input).trim();
    if (!q || chatLoading) return;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: q }]);
    setChatLoading(true);
    try {
      const res = await api.chat(q, vectorReady);
      if (res.success && res.answer) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: res.answer!,
            meta: `${res.documents_used ?? 0} RAG DOCS${res.cached ? ' / CACHED' : ''}`,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: res.error || 'Unable to generate response.',
            meta: res.needs_api_key ? 'API KEY REQUIRED' : 'ERROR',
          },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Request failed.',
          meta: 'ERROR',
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const handleGenerateBrief = async () => {
    if (briefLoading) return;
    setBriefLoading(true);
    setMessages((prev) => [...prev, { role: 'user', content: 'Generate comprehensive morning brief' }]);
    try {
      const res = await api.generateBrief();
      if (res.success && res.brief_text) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: res.brief_text!,
            meta: `MORNING BRIEF${res.cached ? ' / CACHED' : ''}`,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: res.error || 'Failed to generate brief.',
            meta: res.needs_api_key ? 'API KEY REQUIRED' : 'ERROR',
          },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Request failed.',
          meta: 'ERROR',
        },
      ]);
    } finally {
      setBriefLoading(false);
    }
  };

  const handleSpeak = async (text: string, idx: number) => {
    try {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      setSpeakingIdx(idx);
      const blob = await api.textToSpeech(text);
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => {
        setSpeakingIdx(null);
        URL.revokeObjectURL(url);
      };
      audio.onerror = () => setSpeakingIdx(null);
      await audio.play();
    } catch {
      setSpeakingIdx(null);
    }
  };

  const handleVoiceDictation = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };

    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content:
            'Browser SpeechRecognition is unavailable here. Type your question below and click LISTEN on any reply for gTTS voice playback.',
          meta: 'VOICE NOTICE',
        },
      ]);
      return;
    }

    const recognition = new SR();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    setListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) setInput(transcript);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  const handleRagSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!ragQuery.trim() || ragLoading) return;
    setRagLoading(true);
    setRagError(null);
    try {
      const res = await api.searchRag(ragQuery.trim(), 5);
      setRagResults(res.results);
    } catch (err) {
      setRagError(err instanceof Error ? err.message : 'Semantic search failed');
    } finally {
      setRagLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 border-x border-[#0E0E0E]">
      {/* Left: AI Portfolio Copilot */}
      <div className="lg:col-span-7 p-5 lg:p-6 border-b lg:border-b-0 lg:border-r border-[#0E0E0E] flex flex-col h-[680px]">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#0E0E0E]">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider">
              AI PORTFOLIO COPILOT AND VOICE BRIEF
            </h3>
            <p className="text-[11px] font-mono-num uppercase text-[#5C5A54] mt-0.5">
              LANGUAGE AGENT / {vectorCount} INDEXED VECTORS / GTTS AUDIO
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!geminiConfigured && (
              <button
                onClick={onOpenSettings}
                className="px-3 py-1.5 text-[11px] font-mono-num uppercase border border-[#D12C1A] text-[#D12C1A] hover:bg-[#D12C1A] hover:text-[#F3F1EC] cursor-pointer transition"
              >
                ADD GEMINI KEY
              </button>
            )}
            <button
              onClick={handleGenerateBrief}
              disabled={briefLoading}
              className="brutalist-btn-solid px-3.5 py-1.5 text-[11px] font-mono-num uppercase cursor-pointer disabled:opacity-50"
            >
              {briefLoading ? 'GENERATING' : 'MORNING BRIEF'}
            </button>
          </div>
        </div>

        {/* Prompt Suggestions */}
        <div className="flex flex-wrap gap-1.5 py-3 border-b border-[#C9C6BE] shrink-0">
          {SUGGESTED_PROMPTS.map((p) => (
            <button
              key={p}
              onClick={() => sendQuery(p)}
              className="brutalist-btn px-2.5 py-1 text-[11px] font-mono-num text-left cursor-pointer"
            >
              {p}
            </button>
          ))}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto space-y-3 py-4 pr-1">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[90%] p-3.5 text-xs leading-relaxed whitespace-pre-wrap border border-[#0E0E0E] ${
                  m.role === 'user'
                    ? 'bg-[#0E0E0E] text-[#F3F1EC]'
                    : 'bg-[#EAE7E0] text-[#0E0E0E]'
                }`}
              >
                {m.content}
                {m.role === 'assistant' && (
                  <div className="mt-2.5 pt-2 border-t border-[#C9C6BE] flex items-center justify-between gap-3 text-[10px] font-mono-num uppercase text-[#5C5A54]">
                    <span>{m.meta}</span>
                    <button
                      onClick={() => handleSpeak(m.content, idx)}
                      className="text-[#0E0E0E] font-semibold hover:underline cursor-pointer"
                    >
                      {speakingIdx === idx ? 'PLAYING' : 'LISTEN'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
          {(chatLoading || briefLoading) && (
            <div className="border border-[#0E0E0E] bg-[#EAE7E0] p-3 text-xs font-mono-num uppercase">
              QUERYING VECTOR STORE AND LANGUAGE AGENT...
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuery();
          }}
          className="pt-3 border-t border-[#0E0E0E] flex items-center gap-2"
        >
          <button
            type="button"
            onClick={handleVoiceDictation}
            className={`px-3 py-2.5 text-[11px] font-mono-num uppercase border border-[#0E0E0E] cursor-pointer ${
              listening ? 'bg-[#D12C1A] text-[#F3F1EC]' : 'bg-[#F3F1EC] text-[#0E0E0E] hover:bg-[#0E0E0E] hover:text-[#F3F1EC]'
            }`}
          >
            {listening ? 'LISTENING' : 'DICTATE'}
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="ENTER PORTFOLIO QUERY"
            className="flex-1 px-3 py-2.5 text-xs font-mono-num bg-[#F3F1EC] border border-[#0E0E0E] text-[#0E0E0E] placeholder:text-[#5C5A54] focus:outline-none focus:bg-white"
          />
          <button
            type="submit"
            disabled={chatLoading || !input.trim()}
            className="brutalist-btn-solid px-4 py-2.5 text-xs font-mono-num uppercase cursor-pointer disabled:opacity-40"
          >
            SEND
          </button>
        </form>
      </div>

      {/* Right: FAISS Vector RAG Explorer */}
      <div className="lg:col-span-5 p-5 lg:p-6 flex flex-col h-[680px]">
        <div className="pb-4 border-b border-[#0E0E0E]">
          <h3 className="text-sm font-bold uppercase tracking-wider">
            FAISS SEMANTIC RETRIEVER
          </h3>
          <p className="text-[11px] font-mono-num uppercase text-[#5C5A54] mt-0.5">
            VECTOR SEARCH ACROSS {vectorCount} CHUNKS / NO LLM KEY NEEDED
          </p>
        </div>

        <form onSubmit={handleRagSearch} className="flex gap-2 py-4 border-b border-[#C9C6BE] shrink-0">
          <input
            value={ragQuery}
            onChange={(e) => setRagQuery(e.target.value)}
            placeholder="SEARCH VECTOR STORE"
            className="flex-1 px-3 py-2 text-xs font-mono-num bg-[#F3F1EC] border border-[#0E0E0E] text-[#0E0E0E] focus:outline-none focus:bg-white"
          />
          <button
            type="submit"
            disabled={ragLoading}
            className="brutalist-btn-solid px-4 py-2 text-xs font-mono-num uppercase cursor-pointer disabled:opacity-50"
          >
            {ragLoading ? 'WAIT' : 'RETRIEVE'}
          </button>
        </form>

        <div className="flex-1 overflow-y-auto space-y-3 py-4 pr-1">
          {ragError && (
            <div className="border border-[#D12C1A] p-3 text-xs font-mono-num text-[#D12C1A]">
              {ragError}
            </div>
          )}
          {ragResults.length === 0 && !ragLoading && (
            <div className="border border-[#0E0E0E] bg-[#EAE7E0] p-4 text-xs font-mono-num text-[#5C5A54] leading-relaxed">
              CLICK RETRIEVE TO TEST SEMANTIC SIMILARITY SEARCH AGAINST THE FAISS INDEX BUILT BY
              RETRIEVER_AGENT.PY.
            </div>
          )}
          {ragResults.map((doc, idx) => (
            <div key={idx} className="border border-[#0E0E0E] p-3.5 space-y-2 bg-[#F3F1EC]">
              <div className="flex items-center justify-between text-[11px] font-mono-num border-b border-[#C9C6BE] pb-1.5">
                <span className="font-bold uppercase">
                  CHUNK {idx + 1}
                  {doc.metadata?.symbol ? ` / ${String(doc.metadata.symbol)}` : ''}
                </span>
                {typeof doc.relevance === 'number' && (
                  <span className="bg-[#0E0E0E] text-[#F3F1EC] px-1.5 py-0.5">
                    REL {(doc.relevance * 100).toFixed(0)}%
                  </span>
                )}
              </div>
              <p className="text-xs leading-relaxed whitespace-pre-wrap text-[#0E0E0E]">
                {doc.content}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
