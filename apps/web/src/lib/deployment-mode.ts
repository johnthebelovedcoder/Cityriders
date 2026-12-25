const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
export const apiBaseUrl = configuredApiUrl?.replace(/\/+$/, '');
export const isDemoModeEnabled = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
export const isMfaEnabled = process.env.NEXT_PUBLIC_MFA_ENABLED === 'true';
export const isMockDemoModeEnabled = isDemoModeEnabled && !apiBaseUrl;
