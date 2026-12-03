import type { NextConfig } from 'next';

const isDemoModeEnabled = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
const apiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();

if (process.env.NODE_ENV === 'production' && !isDemoModeEnabled) {
  if (!apiUrl) {
    throw new Error('Set NEXT_PUBLIC_API_URL for live builds, or explicitly enable NEXT_PUBLIC_DEMO_MODE.');
  }

  let parsedApiUrl: URL;
  try {
    parsedApiUrl = new URL(apiUrl);
  } catch {
    throw new Error('NEXT_PUBLIC_API_URL must be an absolute URL ending in /api/v1.');
  }

  if (!['http:', 'https:'].includes(parsedApiUrl.protocol) || parsedApiUrl.pathname.replace(/\/+$/, '') !== '/api/v1') {
    throw new Error('NEXT_PUBLIC_API_URL must be an HTTP(S) URL ending in /api/v1.');
  }
}

const nextConfig: NextConfig = {
  eslint: { ignoreDuringBuilds: true },
  transpilePackages: ['@cityrider/ui', '@cityrider/types', '@cityrider/utils'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.amazonaws.com',
      },
    ],
  },
  experimental: {},
};

export default nextConfig;
