import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import Anthropic from '@anthropic-ai/sdk';

export interface Asked { model: string; system: string; messages: { role: string; content: string }[]; output_config: { effort: string; format: { type: string } }; max_tokens: number }
type Reply = { sentences?: { text: string; from: number[] }[]; stop?: string; status?: number; wait?: number };
/** A stand-in for the Claude API, on this computer. Tests go through the real client library and real requests, and never reach Anthropic. */
export async function pretendClaude() {
  const asked: Asked[] = [];
  const at = { reply: (_: Asked): Reply => ({ sentences: [] }) };
  const server = createServer((req, res) => {
    let raw = ''; req.on('data', (c) => { raw += c; }).on('end', () => {
      const body = JSON.parse(raw) as Asked; asked.push(body);
      const r = at.reply(body);
      setTimeout(() => {
        res.writeHead(r.status ?? 200, { 'content-type': 'application/json', 'request-id': 'req_test' });
        res.end(JSON.stringify(r.status ? { type: 'error', error: { type: 'api_error', message: 'no' } } : { id: 'msg_test', type: 'message', role: 'assistant', model: body.model, stop_reason: r.stop ?? 'end_turn', stop_sequence: null, content: [{ type: 'text', text: JSON.stringify({ sentences: r.sentences ?? [] }) }], usage: { input_tokens: 1, output_tokens: 1 } }));
      }, r.wait ?? 0);
    });
  });
  await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', ok); });
  const client = new Anthropic({ apiKey: 'test', baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, logLevel: 'off' });
  return { client, asked, at, records: (a: Asked) => JSON.parse(a.messages[0]!.content.split('Records:\n')[1]!) as { number: number; kind: string; text: string; status?: string; about?: string; check_ins?: string[] }[], stop: () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }) };
}
