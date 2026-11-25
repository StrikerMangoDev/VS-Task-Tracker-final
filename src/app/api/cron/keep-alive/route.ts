import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret?.trim()) {
    return NextResponse.json({ error: 'Keep-alive is not configured' }, { status: 503 });
  }
  if (request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // Ultra-lightweight keep-alive ping to prevent Supabase 7-day auto-pause
    await prisma.$queryRaw`SELECT 1`;

    return NextResponse.json({ 
      success: true, 
      status: 'active',
      timestamp: new Date().toISOString() 
    });
  } catch (error) {
    console.error('Supabase keep-alive ping error:', error);
    return NextResponse.json({ error: 'Keep-alive ping failed' }, { status: 500 });
  }
}
