import { describe, expect, it } from 'vitest';
import { InfobipSmsProvider, smsText, type InfobipSettings } from './infobip.provider.js';

// Infobip login codes (M8 step 3): WhatsApp first, SMS as the backup.

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: { messages: Record<string, unknown>[] };
}

const pending = (shape: 'top' | 'list') =>
  shape === 'top'
    ? { status: { groupId: 1, groupName: 'PENDING', name: 'PENDING_ENROUTE' } }
    : { bulkId: 'b', messages: [{ messageId: 'm', status: { groupId: 1, groupName: 'PENDING', name: 'PENDING_ACCEPTED' } }] };

type Reply = { status: number; body?: unknown } | 'timeout' | 'network';

/** A fake Infobip: answers per path, records every request. */
function fakeInfobip(replies: Record<string, Reply>) {
  const sent: Sent[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    sent.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    const reply = replies[path] ?? { status: 404 };
    if (reply === 'timeout') throw Object.assign(new Error('aborted'), { name: 'TimeoutError' });
    if (reply === 'network') throw new TypeError('fetch failed');
    return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status });
  }) as unknown as typeof fetch;
  return { sent, fetchImpl };
}

const settings: InfobipSettings = {
  baseUrl: 'https://abc123.api.infobip.com',
  apiKey: 'secret-key',
  smsSender: 'GlobeRush',
  whatsapp: { sender: '2348000000000', template: 'globe_rush_code', language: 'en' },
};
const WA = '/whatsapp/1/message/template';
const SMS = '/sms/3/messages';

function provider(replies: Record<string, Reply>, options: Partial<InfobipSettings> = {}) {
  const fake = fakeInfobip(replies);
  const logs: string[] = [];
  const p = new InfobipSmsProvider({ ...settings, ...options }, fake.fetchImpl, (line) => logs.push(line));
  return { p, logs, sent: fake.sent };
}

describe('Infobip login codes', () => {
  it('sends by WhatsApp first: the approved template with the code, number without "+"', async () => {
    const { p, sent } = provider({ [WA]: { status: 200, body: pending('top') } });
    await p.sendOtp('+2348012345678', '123456');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe(`https://abc123.api.infobip.com${WA}`);
    expect(sent[0]!.headers.Authorization).toBe('App secret-key');
    expect(sent[0]!.body.messages[0]).toEqual({
      from: '2348000000000',
      to: '2348012345678',
      content: {
        templateName: 'globe_rush_code',
        templateData: { body: { placeholders: ['123456'] }, buttons: [{ type: 'URL', parameter: '123456' }] },
        language: 'en',
      },
    });
  });

  it.each<[string, Reply]>([
    ['refused (HTTP 400)', { status: 400, body: { errorCode: 'E400' } }],
    ['rejected status', { status: 200, body: { status: { groupName: 'REJECTED' } } }],
    ['timeout', 'timeout'],
    ['network error', 'network'],
  ])('falls back to SMS when WhatsApp is %s', async (_label, waReply) => {
    const { p, sent, logs } = provider({ [WA]: waReply, [SMS]: { status: 200, body: pending('list') } });
    await p.sendOtp('+2348012345678', '654321');
    expect(sent.map((s) => new URL(s.url).pathname)).toEqual([WA, SMS]);
    expect(sent[1]!.body.messages[0]).toEqual({
      sender: 'GlobeRush',
      destinations: [{ to: '2348012345678' }],
      content: { text: smsText('654321') },
    });
    expect(logs).toHaveLength(1);
  });

  it('without WhatsApp settings, sends by SMS only', async () => {
    const { p, sent } = provider({ [SMS]: { status: 200, body: pending('list') } }, { whatsapp: undefined });
    await p.sendOtp('+2348012345678', '111111');
    expect(sent.map((s) => new URL(s.url).pathname)).toEqual([SMS]);
  });

  it('fails when both channels fail, so the player can ask again at once', async () => {
    const { p } = provider({ [WA]: { status: 500 }, [SMS]: { status: 200, body: { messages: [{ status: { groupName: 'UNDELIVERABLE' } }] } } });
    await expect(p.sendOtp('+2348012345678', '222222')).rejects.toThrow('status UNDELIVERABLE');
  });

  it('an answer without a status counts as not accepted', async () => {
    const { p } = provider({ [SMS]: { status: 200, body: {} } }, { whatsapp: undefined });
    await expect(p.sendOtp('+2348012345678', '333333')).rejects.toThrow('no status');
  });

  it('never writes the phone number, the code or the key to the log', async () => {
    const { p, logs } = provider({ [WA]: { status: 401 }, [SMS]: { status: 403 } });
    await expect(p.sendOtp('+2348012345678', '987654')).rejects.toThrow();
    expect(logs.join('\n')).not.toMatch(/2348012345678|5678|987654|secret-key/);
    expect(logs.join('\n')).toContain('HTTP 401');
  });

  it('the SMS says what the code is for and to keep it private', () => {
    expect(smsText('123456')).toBe('123456 is your Globe Rush code. It expires in 5 minutes. Never share it with anyone.');
  });
});
