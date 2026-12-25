import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from '../src/lib/crypto';

describe('token encryption', () => {
  it('round-trips and uses a fresh IV each time', () => {
    const a = encryptSecret('ya29.secret-refresh-token');
    const b = encryptSecret('ya29.secret-refresh-token');
    expect(a).not.toBe(b);
    expect(a).not.toContain('secret');
    expect(decryptSecret(a)).toBe('ya29.secret-refresh-token');
  });
  it('detects tampering', () => {
    const enc = encryptSecret('value');
    const [iv, tag, data] = enc.split('.');
    const flipped = Buffer.from(data!, 'base64');
    flipped[0] = flipped[0]! ^ 1;
    expect(() => decryptSecret([iv, tag, flipped.toString('base64')].join('.'))).toThrow();
  });
});
