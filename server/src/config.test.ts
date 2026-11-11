import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const key = Buffer.alloc(32, 1).toString('base64');
const valid = {
  DATABASE_URL: 'postgresql:///db',
  REDIS_URL: 'redis://localhost',
  JWT_SECRET: key,
  PHONE_ENCRYPTION_KEY: key,
  PHONE_HASH_KEY: key,
  STAFF_SECRET_KEY: key,
  PAYOUT_ENCRYPTION_KEY: key,
  SMS_PROVIDER: 'dev',
};

describe('loadConfig', () => {
  it('uses local defaults for host and port', () => {
    expect(loadConfig(valid)).toMatchObject({ host: '127.0.0.1', port: 3000 });
  });

  it.each(Object.keys(valid))('rejects a missing %s', (name) => {
    expect(() => loadConfig({ ...valid, [name]: undefined })).toThrow(name);
  });

  it.each(['abc', '0', '70000'])('rejects the invalid port %s', (PORT) => {
    expect(() => loadConfig({ ...valid, PORT })).toThrow('PORT');
  });

  it('rejects a key of the wrong length', () => {
    expect(() => loadConfig({ ...valid, PHONE_HASH_KEY: 'c2hvcnQ=' })).toThrow('32 bytes');
  });

  it('refuses to start with the dev SMS provider in production', () => {
    expect(() => loadConfig({ ...valid, APP_ENV: 'production' })).toThrow('production');
  });

  it('refuses an SMS provider that does not exist', () => {
    expect(() => loadConfig({ ...valid, SMS_PROVIDER: 'acme' })).toThrow('"dev" or "infobip"');
  });

  it('needs the staff and payout keys, and treats Flutterwave as optional', () => {
    expect(loadConfig(valid).flutterwave).toBeUndefined();
    expect(() => loadConfig({ ...valid, STAFF_SECRET_KEY: '' })).toThrow('STAFF_SECRET_KEY');
    expect(() => loadConfig({ ...valid, PAYOUT_ENCRYPTION_KEY: 'short' })).toThrow('PAYOUT_ENCRYPTION_KEY');
    expect(loadConfig({ ...valid, FLW_SECRET_KEY: 'k', FLW_SECRET_HASH: 'h' }).flutterwave).toEqual({
      secretKey: 'k',
      secretHash: 'h',
    });
  });

  describe('Infobip (M8)', () => {
    const infobip = {
      ...valid,
      APP_ENV: 'production',
      ADMOB_AD_UNIT_IDS: 'ca-app-pub-1/2',
      SMS_PROVIDER: 'infobip',
      INFOBIP_BASE_URL: 'https://abc123.api.infobip.com/',
      INFOBIP_API_KEY: 'secret-key-value',
      INFOBIP_SMS_SENDER: 'GlobeRush',
      FLW_SECRET_KEY: 'flw-test',
      FLW_SECRET_HASH: 'flw-hash',
    };

    it('reads the settings, SMS only without a WhatsApp sender, and may run in production', () => {
      const config = loadConfig(infobip);
      expect(config.smsProvider).toBe('infobip');
      expect(config.infobip).toEqual({ baseUrl: 'https://abc123.api.infobip.com', apiKey: 'secret-key-value', smsSender: 'GlobeRush', whatsapp: undefined });
    });

    it('adds WhatsApp when both its sender and template are set', () => {
      const config = loadConfig({ ...infobip, INFOBIP_WHATSAPP_SENDER: '2348012345678', INFOBIP_WHATSAPP_TEMPLATE: 'globe_rush_code' });
      expect(config.infobip?.whatsapp).toEqual({ sender: '2348012345678', template: 'globe_rush_code', language: 'en' });
      expect(() => loadConfig({ ...infobip, INFOBIP_WHATSAPP_SENDER: '2348012345678' })).toThrow('or neither');
      expect(() => loadConfig({ ...infobip, INFOBIP_WHATSAPP_SENDER: '+234801', INFOBIP_WHATSAPP_TEMPLATE: 't' })).toThrow('without "+"');
    });

    it.each(['INFOBIP_BASE_URL', 'INFOBIP_API_KEY', 'INFOBIP_SMS_SENDER'])('needs %s', (name) => {
      expect(() => loadConfig({ ...infobip, [name]: undefined })).toThrow(name);
    });

    it('refuses a base URL that is not an Infobip https address, without printing the values', () => {
      for (const url of ['http://abc.api.infobip.com', 'https://evil.example.com']) {
        expect(() => loadConfig({ ...infobip, INFOBIP_BASE_URL: url })).toThrow('INFOBIP_BASE_URL must look like');
      }
      try {
        loadConfig({ ...infobip, INFOBIP_SMS_SENDER: 'far too long a sender' });
      } catch (error) {
        expect(String(error)).not.toContain('secret-key-value');
      }
    });
  });

  describe('production hardening (DevOps)', () => {
    const production = { ...valid, APP_ENV: 'production', ADMOB_AD_UNIT_IDS: 'ca-app-pub-1/2', SMS_PROVIDER: 'infobip',
      INFOBIP_BASE_URL: 'https://abc123.api.infobip.com', INFOBIP_API_KEY: 'k', INFOBIP_SMS_SENDER: 'GlobeRush' };

    it('refuses to run in production without Flutterwave keys (never mock payouts)', () => {
      expect(() => loadConfig(production)).toThrow('no mock payouts');
      expect(loadConfig({ ...production, FLW_SECRET_KEY: 'a', FLW_SECRET_HASH: 'b' }).flutterwave).toEqual({ secretKey: 'a', secretHash: 'b' });
    });

    it('trusts only this machine by default, or the listed proxy ranges', () => {
      expect(loadConfig(valid).trustProxy).toBe('loopback');
      expect(loadConfig({ ...valid, TRUST_PROXY: '172.28.0.0/16, loopback' }).trustProxy).toEqual(['172.28.0.0/16', 'loopback']);
      expect(() => loadConfig({ ...valid, TRUST_PROXY: 'everyone' })).toThrow('TRUST_PROXY');
    });
  });
});
