import type { NextConfig } from "next";

const NO_STORE_HEADERS = [
  { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate, proxy-revalidate' },
  { key: 'Pragma', value: 'no-cache' },
  { key: 'Expires', value: '0' },
];

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: '160mb',
    },
  },
  async headers() {
    return [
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
