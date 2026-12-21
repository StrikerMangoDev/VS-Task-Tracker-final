import type { NextConfig } from "next";

const NO_STORE_HEADERS = [
  { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate, proxy-revalidate' },
  { key: 'Pragma', value: 'no-cache' },
  { key: 'Expires', value: '0' },
];

const SECURITY_HEADERS = [
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
  },
  ...(process.env.NODE_ENV === 'production'
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
    : []),
];

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: '160mb',
    },
  },
  async headers() {
    return [
      { source: '/:path*', headers: SECURITY_HEADERS },
      { source: '/api/:path*', headers: NO_STORE_HEADERS },
      { source: '/admin/:path*', headers: NO_STORE_HEADERS },
      { source: '/departments/:path*', headers: NO_STORE_HEADERS },
      { source: '/attendance', headers: NO_STORE_HEADERS },
      { source: '/points', headers: NO_STORE_HEADERS },
      { source: '/chat', headers: NO_STORE_HEADERS },
      { source: '/mail', headers: NO_STORE_HEADERS },
      { source: '/settings', headers: NO_STORE_HEADERS },
    ];
  },
};

export default nextConfig;
