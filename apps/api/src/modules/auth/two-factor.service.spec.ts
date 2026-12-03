import { authenticator } from 'otplib';

import { TwoFactorService } from './two-factor.service';

import type { ConfigService } from '@nestjs/config';

describe('TwoFactorService', () => {
  const service = new TwoFactorService({
    getOrThrow: jest.fn().mockReturnValue('test-jwt-secret'),
  } as unknown as ConfigService);

  it('encrypts and decrypts authenticator secrets', () => {
    const encrypted = service.encryptSecret('JBSWY3DPEHPK3PXP');

    expect(encrypted).not.toContain('JBSWY3DPEHPK3PXP');
    expect(service.decryptSecret(encrypted)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('verifies a valid current TOTP and rejects malformed codes', async () => {
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    const code = authenticator.generate(secret);

    await expect(service.verifyCode(secret, code)).resolves.toBe(true);
    await expect(service.verifyCode(secret, '12345')).resolves.toBe(false);
  });

  it('normalizes recovery codes before hashing', () => {
    expect(service.hashRecoveryCode('a1b2-c3d4-e5f6-7890')).toBe(
      service.hashRecoveryCode('A1B2C3D4E5F67890'),
    );
    expect(service.generateRecoveryCodes()).toHaveLength(10);
  });
});
