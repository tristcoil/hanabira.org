// Active model tiers. Verified against OpenAI documentation and live API access
// on 2026-10-25. Keep ordinary lookups on the low-cost, non-reasoning tier.
const MODELS = Object.freeze({
  BASIC: 'gpt-6-luna',
  ADVANCED: 'gpt-6.1-sol',
  OCR: 'gpt-6.1-sol',
});

// translator-core still emits max_tokens. Normalize at the service boundary so
// create, structured parse, and stream requests all use the same API contract.
function normalizeCompletionOptions(params) {
  if (![MODELS.BASIC, MODELS.ADVANCED].includes(params.model)) return params;
  const opts = { ...params };
  opts.reasoning_effort ??= opts.model === MODELS.BASIC ? 'none' : 'low';
  if (opts.max_tokens !== undefined && opts.max_completion_tokens === undefined) {
    opts.max_completion_tokens = opts.max_tokens;
  }
  delete opts.max_tokens;
  if (opts.reasoning_effort !== 'none') {
    delete opts.temperature;
    delete opts.top_p;
    delete opts.top_logprobs;
    delete opts.logprobs;
  }
  return opts;
}

function buildCompletionOptions(model, messages, max, temperature) {
  return normalizeCompletionOptions({
    model,
    messages,
    ...(max === undefined ? {} : { max_tokens: max }),
    ...(temperature === undefined ? {} : { temperature }),
  });
}

module.exports = { MODELS, normalizeCompletionOptions, buildCompletionOptions };
