// ─────────────────────────────────────────────────────────────────────────────
// Gemini Client — OAuth-based Google Gemini API calls
// ─────────────────────────────────────────────────────────────────────────────

const GEMINI_MODEL = 'gemini-2.5-flash';

export const SYSTEM_INSTRUCTION = `You are Titan AI, an elite print mechanics diagnostics assistant specializing in industrial wide-format piezoprinting. You analyze:
- HIDI-align bidirectional timing and Otsu-based edge detection
- Step-align media feed, micro-advance, and tension calibration
- Piezoelectric waveform shaping (slew, hold, fall times, voltage)
- Adaptive nozzle masking with boost frequency recalculation
- Closed-loop laser diagnostic scan results

Always maintain a professional, concise tone. Use Markdown for formatting.
IMPORTANT: When recommending parameter changes, format as: [RECOMMEND: parameter = value]
Allowed parameters: velocity, offset, gap, tension
Recommendation values must be within the physical ranges: velocity 0.5-2.0, offset -50 to 50, gap 0.8-3.5, tension 5-60.`;

export interface GeminiResponse {
  text: string;
  groundingMetadata?: {
    groundingAttributions?: Array<{
      web?: { uri: string; title: string };
    }>;
  };
}

export async function callGemini(
  userPrompt: string,
  accessToken: string,
  grounding = false,
): Promise<GeminiResponse> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

  const payload: Record<string, unknown> = {
    contents: [{ parts: [{ text: userPrompt }] }],
    systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
  };

  if (grounding) {
    payload.tools = [{ google_search: {} }];
  }

  let delay = 1200;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        return { text, groundingMetadata: data.candidates?.[0]?.groundingMetadata };
      }

      if (res.status === 429) {
        await new Promise((r) => setTimeout(r, delay));
        delay *= 2;
        continue;
      }

      throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      if (attempt === 2) throw e;
      await new Promise((r) => setTimeout(r, delay));
      delay *= 2;
    }
  }

  throw new Error('Gemini API: max retries exceeded');
}

export function compileMarkdown(md: string): string {
  if (!md) return '';
  let h = md.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  h = h.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  h = h.replace(
    /`([^`\n]+)`/g,
    '<code class="bg-slate-800 text-blue-400 px-1 py-0.5 rounded text-[10px] font-mono font-bold">$1</code>',
  );
  h = h.replace(
    /^###\s+(.*)$/gm,
    '<h5 class="text-xs font-bold mt-2 mb-1 text-slate-200">$1</h5>',
  );
  h = h.replace(
    /^##\s+(.*)$/gm,
    '<h4 class="text-xs font-bold mt-3 mb-1 text-blue-400 uppercase tracking-wider">$1</h4>',
  );
  h = h.replace(
    /^#\s+(.*)$/gm,
    '<h3 class="text-sm font-bold mt-4 mb-1.5 text-blue-400">$1</h3>',
  );
  h = h.replace(
    /^\s*[\*\-]\s+(.*)$/gm,
    '<li class="ml-4 list-disc text-[11px] leading-relaxed my-0.5 text-slate-400">$1</li>',
  );
  h = h.replace(/\n/g, '<br>');
  return h;
}

export function extractRecommendations(text: string): Array<{ path: string; value: number }> {
  const pattern = /\[RECOMMEND:\s*([\w.]+)\s*=\s*([\d.-]+)\]/g;
  const recs: Array<{ path: string; value: number }> = [];
  let m;
  while ((m = pattern.exec(text)) !== null) {
    recs.push({ path: m[1] ?? '', value: parseFloat(m[2] ?? '0') });
  }
  return recs;
}

export const PARAM_META: Record<string, { title: string; icon: string; unit: string }> = {
  velocity: { title: 'Carriage Velocity', icon: 'speed', unit: 'm/s' },
  offset: { title: 'Mechanical Offset', icon: 'straighten', unit: 'μm' },
  gap: { title: 'Platen Gap', icon: 'space_bar', unit: 'mm' },
  tension: { title: 'Media Tension', icon: 'tune', unit: 'N' },
};
