// ─────────────────────────────────────────────────────────────────────────────
// AICopilot — Gemini AI diagnostics + theory chat
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useRef, useCallback } from 'react';
import { useCalibrationStore } from '../../store/calibration-store.js';
import { callGemini, compileMarkdown, extractRecommendations, PARAM_META } from './lib/gemini-client.js';

type Tab = 'diagnostics' | 'chat';

export function AICopilot() {
  const [tab, setTab] = useState<Tab>('diagnostics');
  const [grounding, setGrounding] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagText, setDiagText] = useState('');
  const [diagCards, setDiagCards] = useState<Array<{ path: string; value: number }>>([]);
  const [chatMessages, setChatMessages] = useState<Array<{ role: 'user' | 'ai'; text: string }>>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  const authenticated = useCalibrationStore((s) => s.authenticated);
  const updateParam = useCalibrationStore((s) => s.updateParam);
  const velocity = useCalibrationStore((s) => s.velocity);
  const offset = useCalibrationStore((s) => s.offset);
  const gap = useCalibrationStore((s) => s.gap);
  const tension = useCalibrationStore((s) => s.tension);
  const nozzles = useCalibrationStore((s) => s.nozzles);
  const phase = useCalibrationStore((s) => s.phase);

  const getAccessToken = useCallback(async (): Promise<string> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const api = (window as any).titanPrintsync?.auth?.google;
    if (api?.getToken) {
      const result = await api.getToken();
      if (result.success) return result.accessToken;
    }
    throw new Error('Not authenticated. Click the login button in the top bar.');
  }, []);

  const runDiagnostic = useCallback(async () => {
    setDiagLoading(true);
    setDiagText('');
    setDiagCards([]);

    try {
      const token = await getAccessToken();
      const healthyCount = nozzles.filter((n) => n.status === 'healthy').length;
      const clogCount = nozzles.filter((n) => n.status === 'clogged').length;

      const prompt = `System State:
- Phase: ${phase}/4
- Velocity: ${velocity} m/s, Offset: ${offset} μm, Gap: ${gap} mm, Tension: ${tension} N
- Nozzles: ${healthyCount}/100 healthy, ${clogCount} clogged
- Flight Time: ${((gap * 1e-3) / 8 * 1e6).toFixed(1)} μs
- Lateral Drift: ${(velocity * (gap * 1e-3) / 8 * 1e6).toFixed(1)} μm
- Delay: ${((offset * 1e-6) / velocity * 1e9).toFixed(0)} ns

Diagnose banding, dot placement errors, nozzle recovery needs, or waveform tuning issues.
Supply [RECOMMEND: param = value] lines for any needed corrections.`;

      const result = await callGemini(prompt, token, grounding);
      setDiagText(result.text);

      const recs = extractRecommendations(result.text);
      setDiagCards(recs);
    } catch (e) {
      setDiagText(`Error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setDiagLoading(false);
    }
  }, [velocity, offset, gap, tension, nozzles, phase, grounding, getAccessToken]);

  const sendChat = useCallback(async (text: string) => {
    if (!text.trim()) return;
    setChatMessages((prev) => [...prev, { role: 'user', text }]);
    setChatInput('');
    setChatLoading(true);

    try {
      const token = await getAccessToken();
      const ctx = `Current state: Velocity ${velocity} m/s, Offset ${offset} μm, Gap ${gap} mm, Tension ${tension} N.`;
      const result = await callGemini(`${ctx}\n\nQuestion: ${text}`, token, false);
      setChatMessages((prev) => [...prev, { role: 'ai', text: result.text }]);
    } catch (e) {
      setChatMessages((prev) => [
        ...prev,
        { role: 'ai', text: `Error: ${e instanceof Error ? e.message : String(e)}` },
      ]);
    } finally {
      setChatLoading(false);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  }, [velocity, offset, gap, tension, getAccessToken]);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-sm flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="p-3 border-b border-slate-800 bg-slate-900/80">
        <div className="flex items-center gap-2">
          <span className="material-icons text-sm text-blue-400">smart_toy</span>
          <div className="flex-1">
            <h4 className="font-bold text-[11px] text-slate-200">Titan AI Copilot</h4>
            <span className="text-[9px] text-emerald-400 font-bold">
              {authenticated ? '● Google Auth Active' : '○ Not Authenticated'}
            </span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-800">
        {(['diagnostics', 'chat'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 py-2 text-[10px] font-bold border-b-2 transition-all ${
              tab === t
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            {t === 'diagnostics' ? 'Diagnostics' : 'Theory Chat'}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {tab === 'diagnostics' ? (
          <>
            {/* Grounding toggle */}
            <div className="flex items-center justify-between p-2 bg-slate-800/50 rounded-lg text-[10px]">
              <span className="text-slate-400">Reference Standards (CIE/ISO)</span>
              <input
                type="checkbox"
                checked={grounding}
                onChange={(e) => setGrounding(e.target.checked)}
                className="accent-blue-500"
              />
            </div>

            {/* Run button */}
            <button
              onClick={runDiagnostic}
              disabled={diagLoading || !authenticated}
              className="w-full py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-40 text-white rounded-lg font-bold text-[11px] transition-all flex items-center justify-center gap-1.5"
            >
              <span className="material-icons text-sm">troubleshoot</span>
              {diagLoading ? 'Scanning...' : 'Run AI Diagnostic'}
            </button>

            {!authenticated && (
              <p className="text-[10px] text-amber-400 text-center">
                Sign in with Google to enable AI features.
              </p>
            )}

            {/* Results */}
            {diagText && (
              <div className="bg-slate-800/50 rounded-lg p-3 border border-slate-700/50">
                <div className="text-[10px] font-bold text-blue-400 mb-2 flex items-center gap-1">
                  <span className="material-icons text-xs">receipt_long</span>
                  Diagnostic Report
                </div>
                <div
                  className="text-[11px] leading-relaxed text-slate-400"
                  dangerouslySetInnerHTML={{ __html: compileMarkdown(diagText) }}
                />
              </div>
            )}

            {/* Recommendation cards */}
            {diagCards.map((rec, i) => {
              const meta = PARAM_META[rec.path];
              if (!meta) return null;
              return (
                <div
                  key={i}
                  className="bg-slate-800/50 border-l-2 border-blue-500 p-2.5 rounded-r-lg flex justify-between items-center text-[11px]"
                >
                  <div>
                    <div className="font-bold text-slate-200">{meta.title}</div>
                    <div className="text-[10px] text-slate-500">
                      → <span className="font-mono font-bold text-blue-400">{rec.value} {meta.unit}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      updateParam(rec.path, rec.value);
                      setDiagCards((prev) => prev.filter((_, j) => j !== i));
                    }}
                    className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold text-[10px] transition-all"
                  >
                    Apply
                  </button>
                </div>
              );
            })}
          </>
        ) : (
          <>
            {/* Chat messages */}
            <div className="space-y-2">
              {chatMessages.map((msg, i) => (
                <div
                  key={i}
                  className={`flex gap-2 max-w-[85%] ${msg.role === 'user' ? 'ml-auto flex-row-reverse' : ''}`}
                >
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[8px] font-bold ${
                      msg.role === 'ai' ? 'bg-blue-600 text-white' : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {msg.role === 'ai' ? 'AI' : 'U'}
                  </div>
                  <div
                    className={`rounded-xl p-2.5 text-[11px] ${
                      msg.role === 'user'
                        ? 'bg-blue-600 text-white rounded-tr-none'
                        : 'bg-slate-800 border border-slate-700 text-slate-300 rounded-tl-none'
                    }`}
                  >
                    {msg.role === 'ai' ? (
                      <div dangerouslySetInnerHTML={{ __html: compileMarkdown(msg.text) }} />
                    ) : (
                      msg.text
                    )}
                  </div>
                </div>
              ))}
              {chatLoading && (
                <div className="flex gap-2">
                  <div className="w-5 h-5 rounded-full bg-blue-600 flex items-center justify-center">
                    <span className="material-icons text-[10px] text-white animate-spin">sync</span>
                  </div>
                  <div className="bg-slate-800 border border-slate-700 rounded-xl rounded-tl-none p-2.5 text-[10px] text-slate-500 italic animate-pulse">
                    Thinking...
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Quick chips */}
            <div className="flex flex-wrap gap-1">
              {['Bidirectional Banding', 'Piezo Fall Time', 'Adaptive Masking'].map((q) => (
                <button
                  key={q}
                  onClick={() => sendChat(q)}
                  className="text-[9px] bg-slate-800 border border-slate-700 hover:border-blue-500 text-slate-500 hover:text-blue-400 px-2 py-0.5 rounded-full transition-all font-semibold"
                >
                  {q}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Chat input */}
      {tab === 'chat' && (
        <div className="p-3 border-t border-slate-800 flex gap-2">
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && sendChat(chatInput)}
            placeholder="Ask calibration question..."
            className="flex-1 px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-[11px] outline-none text-slate-200 focus:border-blue-500"
          />
          <button
            onClick={() => sendChat(chatInput)}
            className="w-8 h-8 bg-blue-600 hover:bg-blue-500 text-white rounded-lg flex items-center justify-center shrink-0 transition-all"
          >
            <span className="material-icons text-xs">send</span>
          </button>
        </div>
      )}
    </div>
  );
}
