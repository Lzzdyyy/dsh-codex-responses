#!/usr/bin/env node
// Run in a fresh process with DSH_INSTALL_DIR pointing at @deepseek-ai/dsh.
// Use the installed host's compatibility checker, Cordis and pi-ai; no network or API key.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire, findPackageJSON } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as plugin from '../lib/index.js';

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const install = process.argv[2] || process.env.DSH_INSTALL_DIR;
assert.ok(install, 'Pass the DSH CLI package directory or set DSH_INSTALL_DIR');
const anchor = resolve(install, 'package.json');
const cli = JSON.parse(readFileSync(anchor, 'utf8'));
assert.equal(cli.name, '@deepseek-ai/dsh');
const require = createRequire(anchor);
const load = specifier => import(pathToFileURL(require.resolve(specifier)));
const { Context } = await load('@deepseek-ai/cordis');
const { evaluatePluginCompatibility, getDshRuntimeVersion } = await load('@deepseek-ai/dsh-app-boot');
assert.equal(getDshRuntimeVersion(), cli.version);
assert.equal(evaluatePluginCompatibility(manifest), undefined);
assert.equal(manifest.engines.dsh, manifest.peerDependencies['@deepseek-ai/dsh']);
for (const v of ['0.2.0-rc.1', '0.2.3-alpha.4', '0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0',
  '0.4.0-alpha.1', '0.4.0-rc.1', '0.4.0', '0.4.1-alpha.1', '0.4.99']) {
  assert.equal(evaluatePluginCompatibility(manifest, {}, v), undefined, v);
}
for (const v of ['0.1.9', '0.4.0-0', '0.5.0-alpha.1', '0.5.0', '1.0.0']) {
  assert.ok(evaluatePluginCompatibility(manifest, {}, v), v);
}
console.log(`PASS DSH ${cli.version}: compatibility range and boundaries`);

// Match the lazy Responses adapter selected by dsh-llm-pi-ai. The package is ESM-only.
const adapter = findPackageJSON('@deepseek-ai/dsh-llm-pi-ai', anchor);
const pi = pathToFileURL(findPackageJSON('@earendil-works/pi-ai', adapter));
const { openAIResponsesApi } = await import(new URL('./dist/api/openai-responses.lazy.js', pi));
const api = openAIResponsesApi();
const model = {
  id: 'test', name: 'test', provider: 'test', api: 'openai-responses',
  baseUrl: 'https://gateway.invalid/v1', reasoning: true, input: ['text'],
  contextWindow: 8192, maxTokens: 256,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
};
const original = globalThis.fetch;
const requests = [];
const transport = async (url, init) => {
  assert.equal(String(url), `${model.baseUrl}/responses`);
  assert.equal(init.method, 'POST');
  requests.push(JSON.parse(init.body));
  const event = { type: 'response.completed', response: { id: 'resp_offline', status: 'completed', output: [] } };
  return new Response(`event: response.completed\ndata: ${JSON.stringify(event)}\n\n`, {
    headers: { 'Content-Type': 'text/event-stream' },
  });
};
async function send() {
  // The protocol adapter takes a normalized transcript, not a top-level systemPrompt.
  const context = { messages: [
    { role: 'system', content: 'Keep this prompt.', timestamp: 0 },
    { role: 'user', content: 'hi', timestamp: 1 },
  ] };
  const result = await api.streamSimple(model, context, { apiKey: 'offline', maxRetries: 0 }).result();
  assert.equal(result.stopReason, 'stop', result.errorMessage);
  return requests.at(-1);
}
const ctx = new Context();
globalThis.fetch = transport;
try {
  const baseline = await send();
  assert.equal(baseline.instructions, undefined);
  assert.equal(baseline.stream, true);
  assert.ok(baseline.input.some(item => item.role === 'developer' && item.content === 'Keep this prompt.'));
  for (const placeholder of ['first load', 'reload']) {
    const fiber = await ctx.plugin(plugin, { hosts: ['gateway.invalid'], placeholder });
    try {
      assert.deepEqual(await send(), { ...baseline, instructions: placeholder });
    } finally {
      await fiber.dispose();
    }
    assert.equal(globalThis.fetch, transport);
  }
  assert.deepEqual(await send(), baseline);
  assert.equal(requests.length, 4);
  console.log('PASS Cordis load, unload, reload and pi-ai Responses JSON/SSE (offline)');
} finally {
  globalThis.fetch = original;
}
