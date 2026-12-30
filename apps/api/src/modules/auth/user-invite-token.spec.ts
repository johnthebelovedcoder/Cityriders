import { signCustomerInvite } from './customer-invite-token';
import { passwordFingerprint, signUserInvite, verifyUserInvite } from './user-invite-token';

describe('user invite token', () => {
  const secret = 'test-secret';
  const payload = { userId: 'u1', email: 'dispatcher@example.com', name: 'Ada Obi', fp: passwordFingerprint('hash-1'), exp: Date.now() + 60_000 };

  it('fingerprints differ when the password hash changes', () => {
    expect(passwordFingerprint('hash-1')).toBe(payload.fp);
    expect(passwordFingerprint('hash-2')).not.toBe(payload.fp);
  });

  it('round-trips a valid invite', () => {
    expect(verifyUserInvite(signUserInvite(payload, secret), secret)).toEqual(payload);
  });

  it('rejects tampered, wrongly signed and expired tokens', () => {
    const token = signUserInvite(payload, secret);
    expect(verifyUserInvite(`${token}x`, secret)).toBeNull();
    expect(verifyUserInvite(token, 'other-secret')).toBeNull();
    expect(verifyUserInvite(signUserInvite({ ...payload, exp: Date.now() - 1 }, secret), secret)).toBeNull();
  });

  it('does not accept a customer invite as a user invite', () => {
    const customer = signCustomerInvite({ customerId: 'c1', email: 'a@b.com', name: 'A', exp: Date.now() + 60_000 }, secret);
    expect(verifyUserInvite(customer, secret)).toBeNull();
  });
});
