const browserHostname =
  typeof window !== 'undefined' ? window.location.hostname : undefined;
const isLiveHostname = browserHostname === 'cityriders.onrender.com';

const configuredApiUrl =
  isLiveHostname
    ? 'https://cityriders-live-api.onrender.com/api/v1'
    : process.env.NEXT_PUBLIC_API_URL?.trim();
export const apiBaseUrl = configuredApiUrl?.replace(/\/+$/, '');
export const isDemoModeEnabled =
  !isLiveHostname && process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
export const isMockDemoModeEnabled = isDemoModeEnabled && !apiBaseUrl;
