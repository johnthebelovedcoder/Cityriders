'use client';

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { apiBaseUrl, isDemoModeEnabled, isMfaEnabled } from '@/lib/deployment-mode';
import { useConfirm, type ConfirmOptions } from '@/components/ui/ConfirmProvider';
import { AREA_HOME, roleToArea } from '@/lib/portal-hosts';

type MockUser = { password: string; role: string; firstName: string; lastName: string; id: string; twoFactorEnabled?: boolean };

// Hardcoded demo accounts (no database needed)
const MOCK_USERS: Record<string, MockUser> = {
  'admin@cityrider.com':      { password: 'admin123',      role: 'ADMINISTRATOR', firstName: 'Admin',    lastName: 'User',   id: 'mock-001', twoFactorEnabled: true },
  'dispatcher@cityrider.com': { password: 'dispatch123',   role: 'DISPATCHER',    firstName: 'Dispatch', lastName: 'Mgr',    id: 'mock-002' },
  'rider@cityrider.com':      { password: 'rider123',      role: 'RIDER',         firstName: 'John',     lastName: 'Rider',  id: 'mock-003' },
  'rider1@cityrider.com':     { password: 'rider123',      role: 'RIDER',         firstName: 'John',     lastName: 'Rider',  id: 'mock-003' },
  'customer@demo.com':        { password: 'customer123',   role: 'CUSTOMER',      firstName: 'Alice',    lastName: 'Corp',   id: 'mock-004' },
};

function makeMockToken(payload: object) {
  const header = btoa(JSON.stringify({ alg: 'none' }));
  const body   = btoa(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + 86400 * 365 }));
  return `${header}.${body}.mock`;
}

interface AuthUser {
  id: string;
  email: string;
  role: string;
  firstName: string;
  lastName: string;
}

interface MfaSetupData {
  qrCodeDataUrl: string;
  manualEntryKey: string;
  expiresAt: string;
}

type LoginResult =
  | { requires2FA: true; setupRequired: true; challengeToken: string }
  | { requires2FA: true; setupRequired: false }
  | AuthUser
  | undefined;

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<LoginResult>;
  beginTotpSetup: (challengeToken: string) => Promise<MfaSetupData>;
  confirmTotpSetup: (code: string) => Promise<string[]>;
  verifyTotp: (code: string) => Promise<void>;
  logout: (options?: ConfirmOptions) => Promise<void>;
  enterDemoMode: () => void;
  acceptInvite: (token: string, password: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function decodeJwt(token: string): DecodedJwt | null {
  try {
    const parsed: unknown = JSON.parse(
      atob((token.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/')),
    );
    if (typeof parsed !== 'object' || parsed === null) return null;
    const claims = parsed as Record<string, unknown>;
    if (
      typeof claims.sub !== 'string' ||
      typeof claims.email !== 'string' ||
      typeof claims.role !== 'string' ||
      typeof claims.exp !== 'number'
    ) {
      return null;
    }
    return {
      sub: claims.sub,
      email: claims.email,
      role: claims.role,
      exp: claims.exp,
      ...(typeof claims.firstName === 'string' ? { firstName: claims.firstName } : {}),
      ...(typeof claims.lastName === 'string' ? { lastName: claims.lastName } : {}),
    };
  } catch {
    return null;
  }
}

function setCookie(name: string, value: string, days = 7) {
  document.cookie = `${name}=${value}; path=/; max-age=${days * 86400}; samesite=lax`;
}

type PendingMfaSession =
  | { kind: 'api'; challengeToken: string }
  | { kind: 'mock'; user: AuthUser };

interface DecodedJwt {
  sub: string;
  email: string;
  role: string;
  exp: number;
  firstName?: string;
  lastName?: string;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingMfaSession, setPendingMfaSession] = useState<PendingMfaSession | null>(null);
  const router = useRouter();
  const confirm = useConfirm();

  useEffect(() => {
    // The login screen is public. Restoring a previous account in the
    // background can race a new sign-in and adds an unnecessary API request.
    if (window.location.pathname === '/login') {
      setIsLoading(false);
      return;
    }

    const token = localStorage.getItem('cr_access_token');
    if (!token) { setIsLoading(false); return; }

    const payload = decodeJwt(token);
    if (!payload) {
      localStorage.removeItem('cr_access_token');
      localStorage.removeItem('cr_refresh_token');
      localStorage.removeItem('cr_mock_mode');
      document.cookie = 'cr_session=; max-age=0; path=/';
      document.cookie = 'cr_role=; max-age=0; path=/';
      setIsLoading(false);
      return;
    }

    // Mock token (signature === 'mock') — restore user from payload directly
    if (token.endsWith('.mock')) {
      if (isDemoModeEnabled && payload.exp * 1000 > Date.now()) {
        setUser({
          id: payload.sub,
          email: payload.email,
          role: payload.role,
          firstName: payload.firstName ?? '',
          lastName: payload.lastName ?? '',
        });
      } else {
        localStorage.removeItem('cr_access_token');
        localStorage.removeItem('cr_refresh_token');
        localStorage.removeItem('cr_mock_mode');
        document.cookie = 'cr_session=; max-age=0; path=/';
        document.cookie = 'cr_role=; max-age=0; path=/';
      }
      setIsLoading(false);
      return;
    }

    // Let the API interceptor attempt refresh even when the access token has
    // expired. Returning early here leaves stale session cookies and forces a
    // needless login instead of recovering a still-valid refresh session.
    api.get('/users/me')
      .then(({ data }) => {
        const restored = decodeJwt(localStorage.getItem('cr_access_token') ?? '') ?? payload;
        setUser({ id: restored.sub, email: restored.email, role: restored.role, firstName: data.firstName, lastName: data.lastName });
      })
      .catch(() => {
        localStorage.removeItem('cr_access_token');
        localStorage.removeItem('cr_refresh_token');
        localStorage.removeItem('cr_mock_mode');
        document.cookie = 'cr_session=; max-age=0; path=/';
        document.cookie = 'cr_role=; max-age=0; path=/';
      })
      .finally(() => setIsLoading(false));
  }, []);

  const completeApiLogin = useCallback(async (tokens: { accessToken: string; refreshToken: string; user?: Partial<AuthUser> }) => {
    const payload = decodeJwt(tokens.accessToken);
    if (!payload?.sub || !payload?.email || !payload?.role) {
      throw new Error('The API returned an invalid sign-in response');
    }
    const profile = tokens.user && typeof tokens.user.firstName === 'string' && typeof tokens.user.lastName === 'string'
      ? tokens.user
      : payload.firstName && payload.lastName
        ? { firstName: payload.firstName, lastName: payload.lastName }
        : (await api.get('/users/me', { headers: { Authorization: `Bearer ${tokens.accessToken}` } })).data;
    const authUser = {
      id: tokens.user?.id ?? payload.sub,
      email: tokens.user?.email ?? payload.email,
      role: tokens.user?.role ?? payload.role,
      firstName: profile.firstName,
      lastName: profile.lastName,
    };
    localStorage.setItem('cr_access_token', tokens.accessToken);
    localStorage.setItem('cr_refresh_token', tokens.refreshToken);
    localStorage.removeItem('cr_mock_mode');
    setCookie('cr_session', '1');
    setCookie('cr_role', payload.role);
    setUser(authUser);
    setPendingMfaSession(null);
    return authUser;
  }, []);

  const beginTotpSetup = useCallback(async (challengeToken: string) => {
    if (!challengeToken) throw new Error('No pending authenticator setup');
    const { data } = await api.post('/auth/mfa/setup', {
      challengeToken,
    });
    return data as MfaSetupData;
  }, []);

  const confirmTotpSetup = useCallback(async (code: string) => {
    if (!pendingMfaSession || pendingMfaSession.kind !== 'api') {
      throw new Error('No pending authenticator setup');
    }
    const { data } = await api.post('/auth/mfa/confirm', {
      challengeToken: pendingMfaSession.challengeToken,
      code,
    });
    await completeApiLogin(data);
    return data.recoveryCodes as string[];
  }, [completeApiLogin, pendingMfaSession]);

  const verifyTotp = useCallback(async (code: string) => {
    if (!pendingMfaSession) throw new Error('No pending 2FA session');
    if (pendingMfaSession.kind === 'mock') {
      if (!isDemoModeEnabled) throw new Error('Demo authentication is disabled in this deployment');
      if (!/^\d{6}$/.test(code)) throw new Error('Enter a 6-digit demo code');
      const { id, email, role, firstName, lastName } = pendingMfaSession.user;
      const token = makeMockToken({ sub: id, email, role, firstName, lastName });
      localStorage.setItem('cr_access_token', token);
      localStorage.setItem('cr_refresh_token', token);
      localStorage.setItem('cr_mock_mode', '1');
      setCookie('cr_session', '1');
      setCookie('cr_role', role);
      setUser(pendingMfaSession.user);
      setPendingMfaSession(null);
      return;
    }

    const { data } = await api.post('/auth/mfa/verify', {
      challengeToken: pendingMfaSession.challengeToken,
      code,
    });
    await completeApiLogin(data);
  }, [completeApiLogin, pendingMfaSession]);

  const login = useCallback(async (email: string, password: string) => {
    setPendingMfaSession(null);
    if (!apiBaseUrl && isDemoModeEnabled) {
      const mockUser = MOCK_USERS[email.toLowerCase()];
      if (mockUser && mockUser.password === password) {
        if (isMfaEnabled && mockUser.twoFactorEnabled) {
          setPendingMfaSession({
            kind: 'mock',
            user: {
              id: mockUser.id,
              email,
              role: mockUser.role,
              firstName: mockUser.firstName,
              lastName: mockUser.lastName,
            },
          });
          return { requires2FA: true as const, setupRequired: false as const };
        }
        const token = makeMockToken({ sub: mockUser.id, email, role: mockUser.role, firstName: mockUser.firstName, lastName: mockUser.lastName });
        localStorage.setItem('cr_access_token', token);
        localStorage.setItem('cr_refresh_token', token);
        localStorage.setItem('cr_mock_mode', '1');
        setCookie('cr_session', '1');
        setCookie('cr_role', mockUser.role);
        const authUser = { id: mockUser.id, email, role: mockUser.role, firstName: mockUser.firstName, lastName: mockUser.lastName };
        setUser(authUser);
        const dest = mockUser.role === 'RIDER' ? '/deliveries' : mockUser.role === 'CUSTOMER' ? '/portal' : '/dashboard';
        router.push(dest);
        return authUser;
      }
      throw new Error('Invalid credentials');
    }
    if (!apiBaseUrl) {
      throw new Error('The API is not configured for this deployment');
    }

    // Real API login
    const { data } = await api.post('/auth/login', { email, password });
    if (data.requiresMfa) {
      setPendingMfaSession({ kind: 'api', challengeToken: data.challengeToken });
      if (data.setupRequired) {
        return {
          requires2FA: true as const,
          setupRequired: true as const,
          challengeToken: data.challengeToken,
        };
      }
      return {
        requires2FA: true as const,
        setupRequired: false as const,
      };
    }
    return completeApiLogin(data);
  }, [completeApiLogin, router]);

  const enterDemoMode = useCallback(() => {
    if (!isDemoModeEnabled) throw new Error('Demo mode is disabled in this deployment');
    const demoUser = { id: 'mock-001', email: 'admin@cityrider.com', role: 'ADMINISTRATOR', firstName: 'Demo', lastName: 'Admin' };
    const token = makeMockToken({ sub: demoUser.id, email: demoUser.email, role: demoUser.role, firstName: demoUser.firstName, lastName: demoUser.lastName });
    localStorage.setItem('cr_access_token', token);
    localStorage.setItem('cr_mock_mode', '1');
    setCookie('cr_session', '1');
    setCookie('cr_role', 'ADMINISTRATOR');
    setUser(demoUser);
    setPendingMfaSession(null);
    router.push('/dashboard');
  }, [router]);

  const acceptInvite = useCallback(async (token: string, _password: string) => {
    if (!apiBaseUrl && isDemoModeEnabled) {
      let tokenData: { customerId?: string; email?: string; name?: string; exp?: number } = {};
      try {
        const encodedPayload = token.split('.')[0] ?? '';
        const base64 = encodedPayload.replace(/-/g, '+').replace(/_/g, '/');
        tokenData = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')));
      } catch {
        throw new Error('Invalid invite link');
      }
      if (!tokenData.email || !tokenData.customerId) throw new Error('Invalid invite link');
      if (tokenData.exp && tokenData.exp < Date.now()) throw new Error('This invite link has expired');
      const parts = (tokenData.name ?? 'Customer').split(' ');
      const firstName = parts[0] ?? 'Customer';
      const lastName = parts.slice(1).join(' ') || 'User';
      const mockTok = makeMockToken({ sub: tokenData.customerId, email: tokenData.email, role: 'CUSTOMER', firstName, lastName });
      localStorage.setItem('cr_access_token', mockTok);
      localStorage.setItem('cr_refresh_token', mockTok);
      localStorage.setItem('cr_mock_mode', '1');
      setCookie('cr_session', '1');
      setCookie('cr_role', 'CUSTOMER');
      setUser({ id: tokenData.customerId, email: tokenData.email, role: 'CUSTOMER', firstName, lastName });
      router.push('/portal');
      return;
    }
    if (!apiBaseUrl) {
      throw new Error('The API is not configured for this deployment');
    }
    const { data } = await api.post('/auth/accept-invite', { token, password: _password });
    const payload = decodeJwt(data.accessToken);
    if (!payload) throw new Error('The API returned an invalid sign-in response');
    localStorage.setItem('cr_access_token', data.accessToken);
    localStorage.setItem('cr_refresh_token', data.refreshToken);
    localStorage.removeItem('cr_mock_mode');
    setCookie('cr_session', '1');
    setCookie('cr_role', 'CUSTOMER');
    setUser({ id: payload.sub, email: payload.email, role: 'CUSTOMER', firstName: data.firstName, lastName: data.lastName });
    router.push('/portal');
  }, [router]);

  const logout = useCallback(async (options?: ConfirmOptions) => {
    const shouldLogout = await confirm({
      title: options?.title ?? 'Sign out?',
      description: options?.description ?? 'You will need to sign in again to access your account.',
      confirmLabel: options?.confirmLabel ?? 'Sign out',
      cancelLabel: options?.cancelLabel,
      destructive: options?.destructive ?? true,
    });
    if (!shouldLogout) return;

    const refreshToken = localStorage.getItem('cr_refresh_token');
    if (refreshToken) {
      try {
        await api.post('/auth/logout', { refreshToken });
      } catch {
        // Local sign-out must still complete if the API is unavailable.
      }
    }

    localStorage.removeItem('cr_access_token');
    localStorage.removeItem('cr_refresh_token');
    localStorage.removeItem('cr_mock_mode');
    document.cookie = 'cr_session=; max-age=0; path=/';
    document.cookie = 'cr_role=; max-age=0; path=/';
    setUser(null);
    setPendingMfaSession(null);
    window.location.href = '/login';
  }, [confirm]);

  return <AuthContext.Provider value={{ user, isLoading, login, beginTotpSetup, confirmTotpSetup, verifyTotp, logout, enterDemoMode, acceptInvite }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

