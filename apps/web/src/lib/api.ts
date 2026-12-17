import axios from 'axios';
import { apiBaseUrl, isDemoModeEnabled, isMockDemoModeEnabled } from './deployment-mode';

// --- Axios instance -----------------------------------------------------------

export const api = axios.create({
  baseURL: apiBaseUrl ?? 'http://localhost:4000/api/v1',
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  if (
    isDemoModeEnabled &&
    (isMockDemoModeEnabled ||
      (typeof window !== 'undefined' && localStorage.getItem('cr_mock_mode') === '1'))
  ) {
    return import('./api-mock').then(({ mockAdapter }) => {
      config.adapter = mockAdapter;
      return config;
    });
  }
  if (!apiBaseUrl) {
    throw new Error('NEXT_PUBLIC_API_URL is required unless NEXT_PUBLIC_DEMO_MODE=true.');
  }
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('cr_access_token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshing = false;
let queue: Array<{ resolve: (token: string) => void; reject: (error: unknown) => void }> = [];

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const requestPath = typeof original?.url === 'string' ? original.url.split('?')[0] : '';
    // Authentication failures (wrong password, invalid MFA code, etc.) are not
    // stale application sessions. Refreshing these requests only adds latency
    // and can discard a useful login error.
    if (
      error.response?.status !== 401 ||
      !original ||
      original._retry ||
      requestPath.includes('/auth/')
    ) {
      return Promise.reject(error);
    }
    original._retry = true;

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        queue.push({
          resolve: (token) => {
            original.headers.Authorization = `Bearer ${token}`;
            resolve(api(original));
          },
          reject,
        });
      });
    }

    isRefreshing = true;
    try {
      const refreshToken = localStorage.getItem('cr_refresh_token');
      if (!refreshToken) throw new Error('No refresh token');
      const { data } = await axios.post(
        `${apiBaseUrl ?? 'http://localhost:4000/api/v1'}/auth/refresh`,
        { refreshToken },
      );
      localStorage.setItem('cr_access_token', data.accessToken);
      localStorage.setItem('cr_refresh_token', data.refreshToken);
      // Keep the middleware session marker aligned with the rolling refresh
      // token lifetime, otherwise it can expire while the API session is valid.
      document.cookie = 'cr_session=1; path=/; max-age=604800; samesite=lax';
      const role = document.cookie.match(/(?:^|; )cr_role=([^;]*)/)?.[1];
      if (role) document.cookie = `cr_role=${role}; path=/; max-age=604800; samesite=lax`;
      const pendingRequests = queue;
      queue = [];
      pendingRequests.forEach(({ resolve }) => resolve(data.accessToken));
      original.headers.Authorization = `Bearer ${data.accessToken}`;
      return api(original);
    } catch (refreshError) {
      const pendingRequests = queue;
      queue = [];
      pendingRequests.forEach(({ reject }) => reject(refreshError));
      localStorage.removeItem('cr_access_token');
      localStorage.removeItem('cr_refresh_token');
      localStorage.removeItem('cr_mock_mode');
      document.cookie = 'cr_session=; max-age=0; path=/';
      document.cookie = 'cr_role=; max-age=0; path=/';
      if (window.location.pathname !== '/login') {
        const intendedPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        const loginUrl = new URL('/login', window.location.origin);
        loginUrl.searchParams.set('reason', 'session-expired');
        if (intendedPath !== '/') loginUrl.searchParams.set('redirect', intendedPath);
        window.location.replace(loginUrl.toString());
      }
      return Promise.reject(error);
    } finally {
      isRefreshing = false;
    }
  },
);
