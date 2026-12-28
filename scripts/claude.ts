import { readFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { claudeWriter, outgoing, type Asker } from '../apps/api/src/claude.ts';
import type { Drafting, Fact } from '../apps/api/src/drafts.ts';

/** Checks the key with one made-up person: shows what is sent, what comes back, how long it took and what it used. */
try { process.loadEnvFile(new URL('../.env', import.meta.url).pathname); } catch { /* there is none */ }
if (!process.env.ANTHROPIC_API_KEY) { console.log('There is no key yet. Copy .env.example to .env and add one.'); process.exit(1); }
const how = JSON.parse(readFileSync(new URL('../config/settings.json', import.meta.url), 'utf8')).drafting.value as Drafting;
const facts: Fact[] = [
  { kind: 'goal', good: true, says: 'Cut client onboarding from 9 days to 5', from: 'Goal, met', more: ['Holding at 4.8 days since October.'] }, { kind: 'goal', good: true, says: 'Move onboarding to the new data service', from: 'Goal, met', more: ['Live in September with no outage.'] },
  { kind: 'goal', good: false, says: 'Publish a shared component library', from: 'Goal, moved', more: ['The design review ran long. Moved to the first quarter.'] },
  { kind: 'feedback', good: true, says: 'Raised the data risk in the first meeting, in front of people far more senior. It changed the plan.', from: 'Helen Marsh, speaking up', term: 'Speaking up' }, { kind: 'feedback', good: false, says: 'Takes on the hard parts alone. The team would welcome more of them.', from: 'Stephen Cole, delegation', term: 'Delegation' },
];
const client = new Anthropic({ logLevel: 'warn' }), who = { name: 'Amanda Reyes', first: 'Amanda' };
let used = '';
const watch: Asker = { messages: { create: async (b, o) => { const r = await client.messages.create(b, o); used = `${r.usage.input_tokens.toLocaleString('en-US')} tokens in, ${r.usage.output_tokens.toLocaleString('en-US')} out`; return r; } } };
console.log(`What is sent, after the instructions:\n\n${outgoing('what', who, facts)}\n`);
for (const section of ['what', 'how'] as const) {
  const t = Date.now();
  try { const d = await claudeWriter(watch).write(section, who, facts, how); console.log(`${section === 'what' ? 'What' : 'How'}, by ${how.model} in ${((Date.now() - t) / 1000).toFixed(1)} seconds, ${used}:\n\n${d ? d.text : 'Nothing passed the checks, so the app would show a sample.'}\n`); }
  catch (e) { console.log(`Claude did not answer: ${(e as Error).message}`); process.exit(1); }
}
