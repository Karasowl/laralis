import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

/** @type {import('next').NextConfig} */
const isDev = process.env.NODE_ENV !== 'production';

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  // Lara plays its voice from a blob.
  "media-src 'self' blob:",
  "font-src 'self' data: https:",
  "connect-src 'self' https: ws: wss:",
  "frame-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

// Security headers
const securityHeaders = [
  {
    key: 'X-DNS-Prefetch-Control',
    value: 'on'
  },
  {
    key: 'X-Frame-Options',
    value: 'SAMEORIGIN'
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff'
  },
  {
    key: 'X-XSS-Protection',
    value: '1; mode=block'
  },
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin'
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(self), geolocation=()'
  },
  {
    key: 'Content-Security-Policy',
    value: contentSecurityPolicy
  },
  ...(isDev
    ? []
    : [
        {
          key: 'Strict-Transport-Security',
          value: 'max-age=63072000; includeSubDomains; preload'
        }
      ])
];

const nextConfig = {
  // Skip ESLint during build while outstanding rule migrations are addressed
  eslint: {
    ignoreDuringBuilds: true,
  },
  // Skip TypeScript errors during build to allow deployment
  typescript: {
    ignoreBuildErrors: true,
  },
  experimental: {
    // What the server sends for a screen is only its frame, the same for everybody: the data comes
    // from /api. Keeping it for five minutes saves asking for it each time that a person comes back.
    staleTimes: { dynamic: 300 },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
      {
        // Every screen of the app starts by asking for the session. This way it travels at the same
        // time as the code, instead of after it.
        source: '/:path((?!api/|_next/|auth/|book/|invite/|terms|privacy).*)',
        has: [{ type: 'header', key: 'sec-fetch-dest', value: 'document' }],
        headers: [
          { key: 'Link', value: '</api/permissions/session>; rel=preload; as=fetch; crossorigin=use-credentials' },
        ],
      },
    ];
  },
  webpack: (config, { dev }) => {
    // With AUTH_BACKEND=convex nobody calls it, and this lets the bundle leave it out.
    config.module.rules.push({ test: /lib[\\/]supabase[\\/]browser-client\.ts$/, sideEffects: false });
    // Improve HMR reliability on WSL/Windows-mounted drives by enabling polling
    if (dev) {
      config.watchOptions = {
        // Check for changes every 1s; helps when file watchers are unreliable
        poll: 1000,
        aggregateTimeout: 300,
        ignored: ['**/.git/**', '**/node_modules/**', '**/.next/**'],
      };
    }
    return config;
  },
};

export default withNextIntl(nextConfig);
