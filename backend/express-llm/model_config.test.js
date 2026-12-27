const test = require('node:test');
const assert = require('node:assert/strict');
const { MODELS, normalizeCompletionOptions, buildCompletionOptions } = require('./model_config');
const { sanitizeModel, wrapOpenAiForTracking } = require('./subtitle_helpers');

test('basic requests preserve sampling and the caller budget without enabling reasoning', () => {
  const options = buildCompletionOptions(MODELS.BASIC, [{ role: 'user', content: 'hello' }], 400, 0.7);
  assert.equal(options.reasoning_effort, 'none');
  assert.equal(options.max_completion_tokens, 400);
  assert.equal(options.temperature, 0.7);
  assert.ok(!('max_tokens' in options));
});

test('advanced/OCR requests omit sampling parameters forbidden during reasoning', () => {
  const input = { model: MODELS.ADVANCED, max_tokens: 4000, temperature: 0.1, top_p: 0.9, top_logprobs: 2, logprobs: true, response_format: { type: 'json_object' } };
  const options = normalizeCompletionOptions(input);
  assert.equal(options.reasoning_effort, 'low');
  assert.equal(options.max_completion_tokens, 4000);
  for (const key of ['max_tokens','temperature','top_p','top_logprobs','logprobs']) assert.ok(!(key in options), key);
  assert.deepEqual(options.response_format, input.response_format);
  assert.equal(input.temperature, 0.1); // No mutation of retry parameters.
});

test('explicit reasoning and completion budgets survive normalization', () => {
  const options = normalizeCompletionOptions({ model: MODELS.BASIC, reasoning_effort: 'high', max_tokens: 100, max_completion_tokens: 2048, temperature: 0 });
  assert.equal(options.reasoning_effort, 'high');
  assert.equal(options.max_completion_tokens, 2048);
  assert.ok(!('max_tokens' in options));
  assert.ok(!('temperature' in options));
});

test('other provider model request parameters remain intact', () => {
  const input = { model: 'local-llama', max_tokens: 100, temperature: 0 };
  assert.deepEqual(normalizeCompletionOptions(input), input);
});

test('old subtitle model names migrate while the expensive-model allowlist holds', () => {
  assert.equal(sanitizeModel(), MODELS.BASIC);
  assert.equal(sanitizeModel(' GPT-4O-MINI '), MODELS.BASIC);
  assert.equal(sanitizeModel('gpt-3.5-turbo'), MODELS.BASIC);
  assert.equal(sanitizeModel('gpt-4o'), MODELS.ADVANCED);
  assert.equal(sanitizeModel(MODELS.ADVANCED), MODELS.ADVANCED);
  assert.equal(sanitizeModel('gpt-6-astra'), MODELS.BASIC);
});

test('subtitle create, structured parse, and stream normalize with and without tracking', async () => {
  for (const tracking of [false, true]) {
    const sent = []; const calls = [];
    const completion = { usage: { prompt_tokens: 30, completion_tokens: 10 } };
    const runner = { finalChatCompletion: async () => completion };
    const client = { chat: { completions: {
      create: async params => { sent.push(params); return completion; },
      parse: async params => { sent.push(params); return completion; },
      stream: params => { sent.push(params); return runner; },
    } } };
    const wrapped = wrapOpenAiForTracking(client, tracking ? call => calls.push(call) : undefined);
    const params = { model: MODELS.ADVANCED, max_tokens: 2000, temperature: 0 };
    await wrapped.chat.completions.create(params);
    await wrapped.chat.completions.parse(params);
    assert.equal(wrapped.chat.completions.stream(params), runner);
    await Promise.resolve();
    assert.equal(sent.length, 3);
    sent.forEach(x => { assert.equal(x.reasoning_effort, 'low'); assert.equal(x.max_completion_tokens, 2000); assert.ok(!('temperature' in x)); });
    assert.equal(calls.length, tracking ? 3 : 0);
    calls.forEach(x => { assert.equal(x.ok, true); assert.equal(x.model, MODELS.ADVANCED); assert.equal(x.completionTokens, 10); });
  }
});

test('subtitle failures remain failures and are recorded', async () => {
  const calls = [];
  const client = { chat: { completions: { create: async () => { throw new Error('API unavailable'); } } } };
  const wrapped = wrapOpenAiForTracking(client, call => calls.push(call));
  await assert.rejects(() => wrapped.chat.completions.create({ model: MODELS.BASIC }), /API unavailable/);
  assert.equal(calls[0].ok, false);
});

test('new subtitle models have finite cost estimates in the translator library', async () => {
  const { getPricingModel } = await import('./translator-core/openai.mjs');
  assert.deepEqual(getPricingModel(MODELS.BASIC), { prompt: 0.0001, completion: 0.0005 });
  assert.deepEqual(getPricingModel(MODELS.ADVANCED), { prompt: 0.002, completion: 0.01 });
});

test('incomplete model output is rejected before caches are populated', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const vm = require('node:vm');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hanabira-helper-test-'));
  try {
    // Evaluate the real helper with an isolated counter directory and no timers.
    const context = { require, module: { exports: {} }, __dirname: tmp, setInterval: () => {}, console: { log() {}, error() {} } };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'openai_helpers.js'), 'utf8'), context);
    let calls = 0;
    let choice;
    const api = { chat: { completions: { create: async () => { calls++; return { choices: [choice] }; } } } };
    const helpers = context.module.exports.initialize({}, api, { OPENAI_API_CALL_LIMIT: 100 }, { vocabDir: path.join(tmp, 'vocab'), vocabDirO1: path.join(tmp, 'vocab-o1') });
    for (const invalid of [
      { finish_reason: 'length', message: { content: '{"word":' } },
      { finish_reason: 'stop', message: { content: '' } },
      { finish_reason: 'stop', message: { content: null, refusal: 'refused' } },
    ]) {
      choice = invalid;
      await assert.rejects(() => helpers.handleOpenAIRequest('食べる', 'synonyms', MODELS.ADVANCED), /incomplete, refused, or empty/);
      assert.equal(fs.readdirSync(path.join(tmp, 'vocab-o1')).length, 0);
    }
    choice = { finish_reason: 'stop', message: { content: '{"word":"食べる","children":[]}' } };
    const fresh = await helpers.handleOpenAIRequest('食べる', 'synonyms', MODELS.ADVANCED);
    assert.equal(fresh.cached, false);
    const cached = await helpers.handleOpenAIRequest('食べる', 'synonyms', MODELS.ADVANCED);
    assert.equal(cached.cached, true);
    assert.equal(calls, 4);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('structured subtitle helpers work with the installed SDK v4 beta namespace', async () => {
  const sent = [];
  const runner = { finalChatCompletion: async () => ({ usage: {} }) };
  const client = { chat: { completions: {} }, beta: { chat: { completions: {
    parse: async params => { sent.push(params); return { choices: [] }; },
    stream: params => { sent.push(params); return runner; },
  } } } };
  const wrapped = wrapOpenAiForTracking(client);
  await wrapped.chat.completions.parse({ model: MODELS.BASIC, max_tokens: 100 });
  assert.equal(wrapped.chat.completions.stream({ model: MODELS.BASIC, max_tokens: 100 }), runner);
  assert.equal(sent.length, 2);
  sent.forEach(x => { assert.equal(x.max_completion_tokens, 100); assert.equal(x.reasoning_effort, 'none'); });
});
