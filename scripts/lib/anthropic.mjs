// Minimal client for the Anthropic Messages API, used by the pre-review. No dependencies.
//
// The model is only ever given one tool and forced to call it, so what comes back is a
// structured answer to a fixed schema, never free text and never an action.
const BASE = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');

// The cheapest current model. Override with PREREVIEW_MODEL.
export const DEFAULT_MODEL = 'claude-haiku-5-5';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function anthropic({ apiKey = process.env.ANTHROPIC_API_KEY, model = process.env.PREREVIEW_MODEL?.trim() || DEFAULT_MODEL } = {}) {
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set');
  const usage = { calls: 0, input: 0, output: 0 };

  /** Ask for one structured answer: returns the tool input the model produced. */
  async function ask({ system, prompt, tool, maxTokens = 3000 }) {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${BASE}/v1/messages`, {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          temperature: 0,
          system,
          messages: [{ role: 'user', content: prompt }],
          tools: [tool],
          tool_choice: { type: 'tool', name: tool.name },
        }),
      });
      if ((res.status === 429 || res.status === 529 || res.status >= 500) && attempt < 4) {
        await sleep(Number(res.headers.get('retry-after')) * 1000 || (attempt + 1) * 8000);
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${data?.error?.message || 'error'}`);
      usage.calls++;
      usage.input += data.usage?.input_tokens || 0;
      usage.output += data.usage?.output_tokens || 0;
      const block = (data.content || []).find((b) => b.type === 'tool_use' && b.name === tool.name);
      if (!block) throw new Error('the model did not return a structured answer');
      return block.input;
    }
  }

  return { model, usage, ask, provider: 'Anthropic' };
}
