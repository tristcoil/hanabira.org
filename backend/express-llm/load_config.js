/**
 * Loads the API keys and settings of this service.
 *
 * Keys belong in the .env file next to docker-compose.yml, which docker compose
 * passes in as environment variables. config.json (config_dummy.json in the
 * repository root) is where earlier releases kept them; it is still read so
 * that existing installs keep working. Environment variables win.
 */
const fs = require('fs');

const KEYS = ['OPENAI_API_KEY', 'DEEPL_API_KEY'];
const SETTINGS = ['DEEPL_API_URL', 'DATA_DIRECTORY', 'FLASK_API_URL'];

// Texts shipped in the example files; none of them is a real value.
const PLACEHOLDER = /^(INSERT_API_KEY_HERE|CHANGE_HERE|YOUR_[A-Z_]+)$/;

function clean(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  return PLACEHOLDER.test(text) ? '' : text;
}

/**
 * Returns { config, legacyKeys, fileError }. legacyKeys names the keys that
 * came from config.json. Values found are also written to `env`, because other
 * modules read them from process.env.
 */
function loadConfig({ env = process.env, configPath }) {
  let file = {};
  let fileError = null;
  try {
    file = JSON.parse(fs.readFileSync(configPath, 'utf-8')) || {};
  } catch (error) {
    // The file is optional, but a broken one may hold the user's keys: report it.
    // Never include the parser's message, it can quote the file's content.
    if (error.code !== 'ENOENT') fileError = error.code || 'not valid JSON';
  }

  const config = {};
  const legacyKeys = [];
  for (const name of [...KEYS, ...SETTINGS]) {
    const fromEnv = clean(env[name]);
    const value = fromEnv || clean(file[name]);
    if (value && !fromEnv && KEYS.includes(name)) legacyKeys.push(name);
    config[name] = value;
    if (value) env[name] = value;
    else delete env[name];
  }
  return { config, legacyKeys, fileError };
}

module.exports = { loadConfig };
