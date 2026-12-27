/**
 * Next.js configuration.
 *
 * Note: This project uses Next.js API routes to host a long-lived
 * whatsapp-web.js client process. It is intended to run on a Node.js server
 * (not on serverless platforms like Vercel), because the WhatsApp client
 * needs a persistent Chromium session.
 */

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
};

module.exports = nextConfig;
