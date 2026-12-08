// GitHub Models client for the pre-review: free, and authenticated with the workflow's own
// GITHUB_TOKEN (the job needs `models: read`), so no API key is needed. No dependencies.
//
// Same interface as lib/anthropic.mjs: ask({ system, prompt, tool }) returns the arguments
// the model passed to the one tool it is forced to call.
//
// Free-tier limits for low-tier models (GitHub docs): 15 requests a minute, 150 a day, and
// 8,000 input and 4,000 output tokens per request. Prompts are kept under that, and a
// DailyLimitError tells the caller to stop for today.
const BASE = (process.env.GITHUB_MODELS_URL || 'https://models.github.ai').replace(/\/$/, '');

// A cheap ("low" tier) model that is good at filling in structured forms. Override with PREREVIEW_MODEL.
export const DEFAULT_MODEL = 'openai/gpt-4.1-mini';
export const MAX_INPUT_TOKENS = 8000;

export class DailyLimitError extends Error {}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function githubModels({ token = process.env.GITHUB_TOKEN, model = process.env.PREREVIEW_MODEL?.trim() || DEFAULT_MODEL } = {}) {
  if (!token) throw new Error('GITHUB_TOKEN is not set');
  const usage = { calls: 0, input: 0, output: 0 };

  async function ask({ system, prompt, tool, maxTokens = 3000 }) {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${BASE}/inference/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: Math.min(maxTokens, 4000),
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: prompt },
          ],
          tools: [{ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.input_schema } }],
          tool_choice: { type: 'function', function: { name: tool.name } },
        }),
      });
      if (res.status === 429) {
        const wait = Number(res.headers.get('retry-after')) || 60;
        // A wait of more than a few minutes means today's quota is spent.
        if (wait > 300) throw new DailyLimitError(`GitHub Models daily limit reached (retry in ${Math.round(wait / 60)} min)`);
        if (attempt < 4) {
          await sleep(wait * 1000);
          continue;
        }
      }
      if (res.status >= 500 && attempt < 3) {
        await sleep((attempt + 1) * 8000);
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`GitHub Models ${res.status}: ${data?.error?.message || data?.message || 'error'}`);
      usage.calls++;
      usage.input += data.usage?.prompt_tokens || 0;
      usage.output += data.usage?.completion_tokens || 0;
      const call = data.choices?.[0]?.message?.tool_calls?.find((c) => c.function?.name === tool.name);
      if (!call) throw new Error('the model did not return a structured answer');
      try {
        return JSON.parse(call.function.arguments);
      } catch {
        throw new Error('the model returned malformed arguments');
      }
    }
  }

  return { model, usage, ask, provider: 'GitHub Models' };
}
