import { signCustomerInvite, verifyCustomerInvite } from './customer-invite-token';

describe('customer invite tokens', () => {
  const secret = 'test-secret';
  const payload = {
    customerId: 'customer-1',
    email: 'customer@example.com',
    name: 'Example Customer',
    exp: Date.now() + 60_000,
  };

  it('accepts a signed invite before expiry', () => {
    const token = signCustomerInvite(payload, secret);

    expect(verifyCustomerInvite(token, secret)).toEqual(payload);
  });

  it('rejects altered tokens and tokens signed with another secret', () => {
    const token = signCustomerInvite(payload, secret);
    const [encodedPayload, signature] = token.split('.');
    const originalSignature = signature ?? '';
    const changedSignature = `${originalSignature[0] === 'a' ? 'b' : 'a'}${originalSignature.slice(1)}`;
    const changedToken = `${encodedPayload}.${changedSignature}`;

    expect(verifyCustomerInvite(changedToken, secret)).toBeNull();
    expect(verifyCustomerInvite(token, 'another-secret')).toBeNull();
  });

  it('rejects expired invite tokens', () => {
    const token = signCustomerInvite({ ...payload, exp: Date.now() - 1 }, secret);

    expect(verifyCustomerInvite(token, secret)).toBeNull();
  });
});
