const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
  {
    key: "Content-Security-Policy",
    value:
      "default-src 'self'; script-src 'self' 'unsafe-inline' blob: " +
      (process.env.NODE_ENV === "development" ? "'unsafe-eval'" : "") +
      "; style-src 'self' 'unsafe-inline'; media-src 'self' blob: data:; worker-src 'self' blob:; img-src 'self' data:; connect-src 'self' blob: data: wss://api.elevenlabs.io https://api.elevenlabs.io; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
  },
]
const nextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  devIndicators: false,
  allowedDevOrigins: ["interview.localhost"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }]
  },
}
export default nextConfig
