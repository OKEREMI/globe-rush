import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const valid = { DATABASE_URL: 'postgresql:///db', REDIS_URL: 'redis://localhost' };

describe('loadConfig', () => {
  it('uses local defaults for host and port', () => {
    expect(loadConfig(valid)).toMatchObject({ host: '127.0.0.1', port: 3000 });
  });

  it.each(['DATABASE_URL', 'REDIS_URL'])('rejects a missing %s', (name) => {
    expect(() => loadConfig({ ...valid, [name]: undefined })).toThrow(name);
  });

  it.each(['abc', '0', '70000'])('rejects the invalid port %s', (PORT) => {
    expect(() => loadConfig({ ...valid, PORT })).toThrow('PORT');
  });
});
