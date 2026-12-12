import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('host setting', () => {
  it('listens only on this laptop by default', () => expect(loadConfig({}).host).toBe('127.0.0.1'));
  it('HOST=0.0.0.0 also accepts the home network', () => expect(loadConfig({ HOST: '0.0.0.0' }).host).toBe('0.0.0.0'));
  it('a blank HOST keeps the safe default', () => expect(loadConfig({ HOST: '  ' }).host).toBe('127.0.0.1'));
});
