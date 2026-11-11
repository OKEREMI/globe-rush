import type { SmsProvider } from './sms.provider.js';

// Login codes through Infobip (decision T7, owner 2026-11-11): WhatsApp
// first, SMS as the backup. Settings come from server/.env and are never
// logged. Neither the phone number nor the code is ever written to a log.
//
// API (infobip.com/docs): header "Authorization: App <key>", base URL
// https://<account>.api.infobip.com. A 200 answer means accepted, not
// delivered; delivery reports arrive later and are not used here.

export interface InfobipSettings {
  /** https://<account>.api.infobip.com */
  baseUrl: string;
  apiKey: string;
  /** Alphanumeric sender id registered for Nigeria (needs the CAC documents). */
  smsSender: string;
  /** WhatsApp sender number and an approved AUTHENTICATION template; without them, SMS only. */
  whatsapp?: { sender: string; template: string; language: string };
  whatsappTimeoutMs?: number;
  smsTimeoutMs?: number;
}

type Fetch = typeof fetch;
type Log = (line: string) => void;

/** Infobip status groups that mean the message will not arrive. */
const FAILED_GROUPS = new Set(['REJECTED', 'UNDELIVERABLE', 'EXPIRED']);

export class InfobipError extends Error {}

export class InfobipSmsProvider implements SmsProvider {
  constructor(
    private readonly settings: InfobipSettings,
    private readonly fetchImpl: Fetch = fetch,
    private readonly log: Log = console.warn,
  ) {}

  async sendOtp(phone: string, code: string): Promise<void> {
    // Infobip wants international numbers without the "+".
    const to = phone.replace(/^\+/, '');
    const whatsapp = this.settings.whatsapp;
    if (whatsapp) {
      try {
        await this.sendWhatsApp(to, code, whatsapp);
        return;
      } catch (error) {
        // Not on WhatsApp, template problem, timeout: fall back to SMS.
        this.log(`[infobip] WhatsApp code not accepted (${reasonOf(error)}); sending by SMS`);
      }
    }
    try {
      await this.sendSms(to, code);
    } catch (error) {
      this.log(`[infobip] SMS code not accepted (${reasonOf(error)})`);
      throw error;
    }
  }

  private async sendWhatsApp(to: string, code: string, whatsapp: NonNullable<InfobipSettings['whatsapp']>): Promise<void> {
    await this.post(
      '/whatsapp/1/message/template',
      {
        messages: [
          {
            from: whatsapp.sender,
            to,
            content: {
              templateName: whatsapp.template,
              // Authentication templates: the code in the body and on the copy-code button.
              templateData: { body: { placeholders: [code] }, buttons: [{ type: 'URL', parameter: code }] },
              language: whatsapp.language,
            },
          },
        ],
      },
      this.settings.whatsappTimeoutMs ?? 4000,
    );
  }

  private async sendSms(to: string, code: string): Promise<void> {
    await this.post(
      '/sms/3/messages',
      {
        messages: [
          {
            sender: this.settings.smsSender,
            destinations: [{ to }],
            content: { text: smsText(code) },
          },
        ],
      },
      this.settings.smsTimeoutMs ?? 5000,
    );
  }

  /** Sends one request; throws unless Infobip accepted the message. */
  private async post(path: string, body: object, timeoutMs: number): Promise<void> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.settings.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `App ${this.settings.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new InfobipError(error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network error');
    }
    if (!response.ok) throw new InfobipError(`HTTP ${response.status}`);
    const json = (await response.json().catch(() => ({}))) as {
      status?: { groupName?: string };
      messages?: { status?: { groupName?: string } }[];
    };
    // WhatsApp answers with the status at the top; SMS inside messages[].
    const group = json.messages?.[0]?.status?.groupName ?? json.status?.groupName;
    if (!group) throw new InfobipError('no status in the answer');
    if (FAILED_GROUPS.has(group)) throw new InfobipError(`status ${group}`);
  }
}

export function smsText(code: string): string {
  return `${code} is your Globe Rush code. It expires in 5 minutes. Never share it with anyone.`;
}

function reasonOf(error: unknown): string {
  return error instanceof InfobipError ? error.message : 'unexpected error';
}
