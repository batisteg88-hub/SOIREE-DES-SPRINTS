import { NextResponse } from 'next/server';
import { OFFICIAL_COOKIE } from '@/lib/official-session';

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(OFFICIAL_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}
