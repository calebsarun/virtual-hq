import type { NextConfig } from "next";

/**
 * Security headers for every response. The app is on a public URL and shows real business
 * data behind a passcode, so: no framing by other sites (clickjacking), no MIME sniffing,
 * HTTPS only, no referrer leaking paths, and no camera/mic/location access.
 * (No strict CSP yet: three.js/drei and Next inline scripts need a nonce setup first.)
 */
const securityHeaders = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
