const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadConfig } = require('./load_config');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hanabira-config-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

function write(content) {
  const file = path.join(dir, 'config.json');
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  return file;
}
const missing = path.join(dir, 'does-not-exist.json');

test('keys come from the environment, no file needed', () => {
  const env = { OPENAI_API_KEY: 'env-openai', DEEPL_API_KEY: ' env-deepl ' };
  const { config, legacyKeys, fileError } = loadConfig({ env, configPath: missing });
  assert.equal(config.OPENAI_API_KEY, 'env-openai');
  assert.equal(config.DEEPL_API_KEY, 'env-deepl');
  assert.deepEqual(legacyKeys, []);
  assert.equal(fileError, null);
});

test('an existing install with keys in config.json keeps working', () => {
  // docker compose passes unset variables as empty strings
  const env = { OPENAI_API_KEY: '', DEEPL_API_KEY: '' };
  const configPath = write({ OPENAI_API_KEY: 'file-openai', DEEPL_API_KEY: 'file-deepl' });
  const { config, legacyKeys } = loadConfig({ env, configPath });
  assert.equal(config.OPENAI_API_KEY, 'file-openai');
  assert.equal(env.OPENAI_API_KEY, 'file-openai');
  assert.equal(env.DEEPL_API_KEY, 'file-deepl');
  assert.deepEqual(legacyKeys, ['OPENAI_API_KEY', 'DEEPL_API_KEY']);
});

test('the environment wins over config.json', () => {
  const env = { OPENAI_API_KEY: 'env-openai' };
  const configPath = write({ OPENAI_API_KEY: 'file-openai' });
  const { config, legacyKeys } = loadConfig({ env, configPath });
  assert.equal(config.OPENAI_API_KEY, 'env-openai');
  assert.deepEqual(legacyKeys, []);
});

test('placeholders count as "no key"', () => {
  for (const placeholder of ['INSERT_API_KEY_HERE', 'CHANGE_HERE', 'YOUR_OPENAI_API_KEY']) {
    const env = { OPENAI_API_KEY: '' };
    const { config, legacyKeys } = loadConfig({ env, configPath: write({ OPENAI_API_KEY: placeholder }) });
    assert.equal(config.OPENAI_API_KEY, '');
    assert.equal(env.OPENAI_API_KEY, undefined);
    assert.deepEqual(legacyKeys, []);
  }
});

test('a broken config.json is reported without quoting its content', () => {
  const configPath = write('{"OPENAI_API_KEY": secret-value}');
  const { config, fileError } = loadConfig({ env: {}, configPath });
  assert.equal(config.OPENAI_API_KEY, '');
  assert.equal(fileError, 'not valid JSON');
});
