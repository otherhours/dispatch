import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { extname } from 'node:path';
const root = new URL('../../shared/bots/', import.meta.url).href;
test('Automatic extraction requires consent and defaults to the chat provider', async () => {
  const loader = registerHooks({resolve(spec, ctx, next) {
    return next(ctx.parentURL?.startsWith(root) && spec.startsWith('.') && !extname(spec) ? spec + '.ts' : spec, ctx);
  }});
  try {
    const {approvalSettings} = await import('../../shared/bots/approval-settings.ts');
    const defaults = approvalSettings.schema.parse({});
    assert.equal(defaults.autoExtractMemories, false);
    assert.equal(defaults.memorySameProviderOnly, true);
    const optedIn = approvalSettings.schema.parse({autoExtractMemories:true,memorySameProviderOnly:false});
    assert.equal(optedIn.autoExtractMemories,true);
    assert.equal(optedIn.memorySameProviderOnly,false);
  } finally { loader.deregister(); }
});
