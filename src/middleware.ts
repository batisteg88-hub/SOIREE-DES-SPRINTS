import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  OFFICIAL_COOKIE,
  verifyOfficialSessionCookie,
} from '@/lib/official-session';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (!pathname.startsWith('/admin')) {
    return NextResponse.next();
  }

  const token = request.cookies.get(OFFICIAL_COOKIE)?.value;
  if (await verifyOfficialSessionCookie(token)) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.pathname = '/';
  url.searchParams.set('official', 'required');
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/admin/:path*'],
};
