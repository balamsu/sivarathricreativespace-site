/**
 * Requires an admin login for the dashboard pages and for the API routes that
 * reveal tokens or act without one. Other API routes check instanceId + token.
 */

import { NextResponse } from 'next/server';
import { COOKIE_NAME, isValidSession } from './lib/auth';

const ADMIN_API = /^\/api\/(init|list_instances|create_instance|auth\/change_password|automation|downtime\/.*)\/?$/;

export function middleware(request) {
  const { pathname } = request.nextUrl;
  const isAdmin = isValidSession(request.cookies.get(COOKIE_NAME)?.value);

  if (pathname.startsWith('/api/')) {
    const origin = '*';
    const requestHeaders = request.headers.get('access-control-request-headers') || 'Content-Type, Authorization';

    if (request.method === 'OPTIONS') {
      return new NextResponse(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': requestHeaders,
        },
      });
    }

    const response =
      ADMIN_API.test(pathname) && !isAdmin
        ? NextResponse.json({ ok: false, error: 'Admin login required' }, { status: 401 })
        : NextResponse.next();
    response.headers.set('Access-Control-Allow-Origin', origin);
    response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    response.headers.set('Access-Control-Allow-Headers', requestHeaders);
    return response;
  }

  if (!isAdmin) {
    const url = request.nextUrl.clone();
    url.pathname = '/prelogin';
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  runtime: 'nodejs', // the login is checked against the database
  matcher: ['/login', '/bulk', '/docs', '/status', '/downtime', '/account', '/automation', '/api/:path*'],
};
