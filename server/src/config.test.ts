import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const key = Buffer.alloc(32, 1).toString('base64');
const valid = {
  DATABASE_URL: 'postgresql:///db',
  REDIS_URL: 'redis://localhost',
  JWT_SECRET: key,
  PHONE_ENCRYPTION_KEY: key,
  PHONE_HASH_KEY: key,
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

  it('refuses an SMS provider that does not exist yet', () => {
    expect(() => loadConfig({ ...valid, SMS_PROVIDER: 'acme' })).toThrow('TBD_SMS_PROVIDER');
  });

  it('treats an empty admin token as no token', () => {
    expect(loadConfig({ ...valid, ADMIN_API_TOKEN: '' }).adminApiToken).toBeUndefined();
  });
});
