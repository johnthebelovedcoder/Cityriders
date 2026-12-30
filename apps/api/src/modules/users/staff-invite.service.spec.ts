import { StaffInviteService } from './staff-invite.service';
import { verifyUserInvite, passwordFingerprint } from '../auth/user-invite-token';

function build(env: Record<string, string>, emailConfigured = true, sendResult = true) {
  const config = {
    get: (key: string) => env[key],
    getOrThrow: (key: string) => env[key] as string,
  };
  const sendEmail = jest.fn().mockResolvedValue(sendResult);
  const notifications = { isEmailConfigured: emailConfigured, sendEmail };
  const service = new StaffInviteService(config as any, notifications as any);
  return { service, sendEmail };
}

const staff = { id: 'u1', email: 'ada@example.com', firstName: 'Ada', lastName: 'Obi', role: 'DISPATCHER' };
const rider = { ...staff, id: 'u2', role: 'RIDER' };

describe('StaffInviteService', () => {
  const env = { JWT_SECRET: 'secret', APP_URL: 'https://cityriders.ng' };

  it('sends staff to the admin address and riders to the riders address', () => {
    const { service } = build(env);
    expect(service.createInviteUrl(staff, 'h')).toMatch(/^https:\/\/admin\.cityriders\.ng\/accept-invite\?token=/);
    expect(service.createInviteUrl(rider, 'h')).toMatch(/^https:\/\/riders\.cityriders\.ng\/accept-invite\?token=/);
  });

  it('keeps the plain address on localhost', () => {
    const { service } = build({ JWT_SECRET: 'secret', APP_URL: 'http://localhost:3000' });
    expect(service.createInviteUrl(staff, 'h')).toMatch(/^http:\/\/localhost:3000\/accept-invite/);
  });

  it('puts a verifiable single-use token in the link', () => {
    const { service } = build(env);
    const token = decodeURIComponent(service.createInviteUrl(staff, 'placeholder-hash').split('token=')[1]!);
    const payload = verifyUserInvite(token, 'secret');
    expect(payload).toMatchObject({ userId: 'u1', email: 'ada@example.com', fp: passwordFingerprint('placeholder-hash') });
  });

  it('emails the invitation and reports it', async () => {
    const { service, sendEmail } = build(env);
    const result = await service.send(staff, 'h');
    expect(result.emailed).toBe(true);
    expect(sendEmail).toHaveBeenCalledWith('ada@example.com', expect.any(String), expect.stringContaining('Dispatcher'));
  });

  it('reports not emailed when email is off or sending fails', async () => {
    expect((await build(env, false).service.send(staff, 'h')).emailed).toBe(false);
    expect((await build(env, true, false).service.send(staff, 'h')).emailed).toBe(false);
  });
});
