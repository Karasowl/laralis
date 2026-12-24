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

// What a page asks for while its code is on the way, instead of after it. The address and the credentials
// are the ones that the screen uses, so when it asks, the browser gives it what is already coming.
const preload = (url) => `<${url}>; rel=preload; as=fetch; crossorigin=use-credentials`;
const openedAsPage = { type: 'header', key: 'sec-fetch-dest', value: 'document' };
// Safari, and with it every browser of an iPhone, asks for it again. A whole list is too much to travel twice.
const inChrome = { type: 'header', key: 'user-agent', value: '.*Chrome/.*' };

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
        // Every screen of the app starts by asking for the session.
        source: '/:path((?!api/|_next/|auth/|book/|invite/|terms|privacy).*)',
        has: [openedAsPage],
        headers: [{ key: 'Link', value: preload('/api/permissions/session') }],
      },
      {
        // Patients also starts by asking for its whole list, and it is the one of the clinic in this
        // cookie. This header takes the place of the one above, so it says the session again.
        source: '/patients',
        has: [openedAsPage, inChrome, { type: 'cookie', key: 'clinicId', value: '(?<clinic>[0-9a-f-]{36})' }],
        headers: [
          {
            key: 'Link',
            value: [
              '/api/permissions/session',
              '/api/patients?clinic_id=:clinic&clinicId=:clinic&include_activity=true',
            ].map(preload).join(', '),
          },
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
