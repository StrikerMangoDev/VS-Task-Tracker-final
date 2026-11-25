import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';

export const dynamic = 'force-dynamic';

export interface HolidayItem {
  id?: string;
  date: string; // YYYY-MM-DD
  name: string;
  type: 'HOLIDAY' | 'OPTIONAL_HOLIDAY';
  description?: string | null;
}

// Helper to normalize any date input (DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD, etc.) into YYYY-MM-DD
function normalizeDateStr(input: string): string | null {
  if (!input) return null;
  const raw = input.trim();

  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  // YYYY/MM/DD
  const ymdMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymdMatch) {
    const year = ymdMatch[1];
    const month = ymdMatch[2].padStart(2, '0');
    const day = ymdMatch[3].padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // Fallback to JS Date parse
  const parsed = new Date(raw);
  if (!isNaN(parsed.getTime())) {
    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const day = String(parsed.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  return null;
}

// Parse CSV text into holiday items
function parseCsvToHolidays(csvText: string): HolidayItem[] {
  const lines = csvText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];

  // Determine headers if present
  let startIndex = 0;
  const firstLineLower = lines[0].toLowerCase();
  if (firstLineLower.includes('date') || firstLineLower.includes('holiday')) {
    startIndex = 1;
  }

  const results: HolidayItem[] = [];

  for (let i = startIndex; i < lines.length; i++) {
    const line = lines[i];
    // Match comma separated, handling potential quotes
    const cols = line.split(',').map(c => c.trim().replace(/^["']|["']$/g, ''));
    if (cols.length < 2) continue;

    const rawDate = cols[0];
    const rawName = cols[1];
    const rawType = cols[2] || '';

    const normalizedDate = normalizeDateStr(rawDate);
    if (!normalizedDate || !rawName) continue;

    const isOptional = /optional/i.test(rawType);
    const type: 'HOLIDAY' | 'OPTIONAL_HOLIDAY' = isOptional ? 'OPTIONAL_HOLIDAY' : 'HOLIDAY';

    results.push({
      date: normalizedDate,
      name: rawName.trim(),
      type,
      description: cols[3] ? cols[3].trim() : null
    });
  }

  return results;
}

// GET /api/holidays
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const month = searchParams.get('month'); // e.g. "2026-11"
    const year = searchParams.get('year');   // e.g. "2026"

    const where: any = {};
    if (month) {
      where.date = { startsWith: month };
    } else if (year) {
      where.date = { startsWith: year };
    }

    const holidays = await prisma.holiday.findMany({
      where,
      orderBy: { date: 'asc' }
    });

    return NextResponse.json({ success: true, count: holidays.length, holidays });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch holidays';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// POST /api/holidays (Upload / Add holidays)
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const isSuperAdmin = ['SUPER_ADMIN', 'CEO', 'ADMIN'].includes(session.role);
    if (!isSuperAdmin) {
      return NextResponse.json({ error: 'Permission Denied: Only Super Admin can manage holidays.' }, { status: 403 });
    }

    const body = await req.json();
    let itemsToProcess: HolidayItem[] = [];

    if (body.csvText && typeof body.csvText === 'string') {
      itemsToProcess = parseCsvToHolidays(body.csvText);
    } else if (Array.isArray(body.holidays)) {
      for (const item of body.holidays) {
        const normDate = normalizeDateStr(item.date);
        if (normDate && item.name) {
          const isOptional = /optional/i.test(String(item.type || ''));
          itemsToProcess.push({
            date: normDate,
            name: String(item.name).trim(),
            type: isOptional ? 'OPTIONAL_HOLIDAY' : 'HOLIDAY',
            description: item.description ? String(item.description).trim() : null
          });
        }
      }
    } else if (body.date && body.name) {
      // Single holiday add
      const normDate = normalizeDateStr(body.date);
      if (normDate) {
        const isOptional = /optional/i.test(String(body.type || ''));
        itemsToProcess.push({
          date: normDate,
          name: String(body.name).trim(),
          type: isOptional ? 'OPTIONAL_HOLIDAY' : 'HOLIDAY',
          description: body.description ? String(body.description).trim() : null
        });
      }
    }

    if (itemsToProcess.length === 0) {
      return NextResponse.json({ 
        error: 'No valid holiday entries found. Please provide Date (YYYY-MM-DD), Holiday Name, and Type.' 
      }, { status: 400 });
    }

    // Save or update all items in database
    for (const h of itemsToProcess) {
      await prisma.holiday.upsert({
        where: { date: h.date },
        create: {
          date: h.date,
          name: h.name,
          type: h.type,
          description: h.description,
          createdById: session.userId
        },
        update: {
          name: h.name,
          type: h.type,
          description: h.description
        }
      });
    }

    const allHolidays = await prisma.holiday.findMany({
      orderBy: { date: 'asc' }
    });

    return NextResponse.json({
      success: true,
      message: `Successfully processed ${itemsToProcess.length} holiday(s).`,
      count: allHolidays.length,
      holidays: allHolidays
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to save holidays';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE /api/holidays (Remove a holiday or clear all)
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const isSuperAdmin = ['SUPER_ADMIN', 'CEO', 'ADMIN'].includes(session.role);
    if (!isSuperAdmin) {
      return NextResponse.json({ error: 'Permission Denied: Only Super Admin can delete holidays.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const date = searchParams.get('date');
    const clearAll = searchParams.get('clearAll') === 'true';

    if (clearAll) {
      await prisma.holiday.deleteMany();
      return NextResponse.json({ success: true, message: 'All holidays removed.' });
    }

    if (id) {
      await prisma.holiday.delete({ where: { id } });
      return NextResponse.json({ success: true, message: 'Holiday deleted.' });
    }

    if (date) {
      await prisma.holiday.delete({ where: { date } });
      return NextResponse.json({ success: true, message: 'Holiday deleted.' });
    }

    return NextResponse.json({ error: 'Missing holiday id or date.' }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete holiday';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

