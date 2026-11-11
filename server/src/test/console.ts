import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

// Loads the real admin console files into a fake browser (jsdom, dev-only)
// with a fake server, so tests can click buttons and read what staff see.

const UI_DIR = '../admin';
const SCRIPTS = ['core.js', 'table.js', 'app.js'];

export type Reply = [status: number, body: unknown, headers?: Record<string, string>];
export type FakeServer = (method: string, path: string, body: unknown) => Reply | Promise<Reply>;

export interface Call {
  method: string;
  path: string;
  body: unknown;
}

export interface Console {
  window: JSDOM['window'];
  document: Document;
  calls: Call[];
  /** File names the console saved (exports). */
  downloads: string[];
  /** Lets pending requests and redraws finish. */
  settle: () => Promise<void>;
  go: (hash: string) => Promise<void>;
  click: (element: Element | null) => Promise<void>;
  fill: (selector: string, value: string) => void;
  submit: (form: Element | null) => Promise<void>;
  /** The texts of the messages currently shown. */
  toasts: () => string[];
  /** A button by its exact text. */
  button: (text: string, within?: ParentNode) => HTMLButtonElement | null;
  text: () => string;
}

export const ADMIN_ME = { id: '00000000-0000-4000-8000-000000000001', email: 'admin@test.globerush', role: 'admin', csrf: 'csrf' };

export async function openConsole(server: FakeServer, options: { me?: object; hash?: string; now?: number } = {}): Promise<Console> {
  const html = readFileSync(`${UI_DIR}/index.html`, 'utf8').replace(/<script[^>]*><\/script>/g, '');
  const dom = new JSDOM(html, { url: `http://localhost/admin-ui${options.hash ?? ''}`, runScripts: 'dangerously', pretendToBeVisual: true });
  const { window } = dom;
  const calls: Call[] = [];
  const me = options.me ?? ADMIN_ME;
  (window as unknown as { __GR_NO_AUTOSTART__: boolean }).__GR_NO_AUTOSTART__ = true;
  (window as unknown as { fetch: typeof fetch }).fetch = (async (url: string, init?: RequestInit) => {
    const path = String(url);
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path, body });
    const [status, reply, headers = {}] = path === '/admin/auth/me' ? [200, me] : await server(method, path, body);
    return new Response(reply === undefined ? null : JSON.stringify(reply), { status, headers: { 'content-type': 'application/json', ...headers } });
  }) as typeof fetch;
  // jsdom has no object URLs; downloads only need one to exist.
  const downloads: string[] = [];
  (window.URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:test';
  (window.URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function click(this: HTMLAnchorElement) {
    if (this.hasAttribute('download')) downloads.push(this.getAttribute('download')!);
    else this.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  };
  if (options.now) {
    const fixed = options.now;
    window.eval(`Date.now = () => ${fixed};`);
  }
  // Real script tags, so the files share one global scope as in a browser.
  for (const name of SCRIPTS) {
    const script = window.document.createElement('script');
    script.textContent = readFileSync(`${UI_DIR}/${name}`, 'utf8');
    window.document.body.append(script);
  }

  const settle = async () => {
    for (let i = 0; i < 12; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  };
  const document = window.document;
  const consoleApi: Console = {
    window,
    document,
    calls,
    downloads,
    settle,
    go: async (hash) => {
      window.location.hash = hash;
      await settle();
      window.eval('route()');
      await settle();
    },
    click: async (element) => {
      if (!element) throw new Error('nothing to click');
      (element as HTMLElement).click();
      await settle();
    },
    fill: (selector, value) => {
      const input = document.querySelector(selector) as HTMLInputElement | null;
      if (!input) throw new Error(`no field ${selector}`);
      input.value = value;
    },
    submit: async (form) => {
      if (!form) throw new Error('no form');
      (form as HTMLFormElement).requestSubmit();
      await settle();
    },
    toasts: () => [...document.querySelectorAll('#toasts .toast')].map((t) => (t.firstChild?.textContent ?? '').trim()),
    button: (text, within = document) =>
      ([...within.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined) ?? null,
    text: () => document.getElementById('main')?.textContent ?? '',
  };
  window.eval('start()');
  await settle();
  return consoleApi;
}
