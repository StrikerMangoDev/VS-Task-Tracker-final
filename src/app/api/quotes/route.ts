import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getSession } from '@/lib/auth/jwt';

const QUOTE_ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO']);

async function requireQuoteAdmin() {
  const session = await getSession();
  if (!session) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  if (!QUOTE_ADMIN_ROLES.has(session.role)) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { session };
}

const DEFAULT_QUOTES = [
  {
    text: "Every morning is a blank canvas. Paint something wonderful with your passion and effort today!",
    author: "Mango Tree Technology"
  },
  {
    text: "Great things in business are never done by one person; they are done by a team of people.",
    author: "Mango Tree Technology"
  },
  {
    text: "Plan | Track | Achieve — Small daily improvements over time lead to stunning results.",
    author: "Mango Tree Technology"
  },
  {
    text: "Focus on being productive instead of busy. Today is full of possibilities!",
    author: "Mango Tree Technology"
  },
  {
    text: "Your energy and attitude today can inspire the entire team. Give it your very best!",
    author: "Mango Tree Technology"
  },
  {
    text: "Success is the sum of small efforts, repeated day in and day out.",
    author: "Mango Tree Technology"
  }
];

// Helper to ensure initial quotes exist
async function ensureDefaultQuotes() {
  const count = await prisma.dailyQuote.count();
  if (count === 0) {
    await prisma.dailyQuote.createMany({
      data: DEFAULT_QUOTES.map(q => ({
        text: q.text,
        author: "Mango Tree Technology",
        isActive: true,
      }))
    });
  }
}

// GET /api/quotes
export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const isDaily = searchParams.get('daily') === 'true';

    await ensureDefaultQuotes();

    if (isDaily) {
      const activeQuotes = await prisma.dailyQuote.findMany({
        where: { isActive: true },
        orderBy: [
          { createdAt: 'asc' },
          { id: 'asc' }
        ]
      });

      if (activeQuotes.length === 0) {
        return NextResponse.json({
          quote: DEFAULT_QUOTES[0]
        });
      }

      // Daily 1-by-1 non-repeating rotation:
      // Changes automatically at midnight every day.
      // If there are N quotes, it serves them 1-by-1 for N days without any repeat,
      // and repeats only on day N+1 if no new quotes are added.
      const now = new Date();
      const localDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
      const epochDay = Date.UTC(2026, 0, 1);
      const dayCount = Math.floor((localDay - epochDay) / (1000 * 60 * 60 * 24));

      const dailyIndex = ((dayCount % activeQuotes.length) + activeQuotes.length) % activeQuotes.length;
      return NextResponse.json({ 
        quote: {
          ...activeQuotes[dailyIndex],
          author: "Mango Tree Technology"
        },
        dayNumber: dayCount,
        quoteNumber: dailyIndex + 1,
        totalQuotes: activeQuotes.length
      });
    }

    // Return all quotes for settings management - deterministic stable order
    const allQuotes = await prisma.dailyQuote.findMany({
      orderBy: [
        { createdAt: 'asc' },
        { id: 'asc' }
      ]
    });

    const sanitizedQuotes = allQuotes.map(q => ({
      ...q,
      author: "Mango Tree Technology"
    }));

    return NextResponse.json({ quotes: sanitizedQuotes });
  } catch (err: unknown) {
    console.error('Error in GET /api/quotes:', err);
    return NextResponse.json({ 
      error: 'Failed to fetch quotes',
      quote: DEFAULT_QUOTES[0]
    }, { status: 500 });
  }
}

// POST /api/quotes (Create quote)
export async function POST(req: NextRequest) {
  try {
    const auth = await requireQuoteAdmin();
    if ('error' in auth) return auth.error;

    const body = await req.json();
    const { text, isActive = true } = body;

    if (!text || typeof text !== 'string' || !text.trim()) {
      return NextResponse.json({ error: 'Quote text is required' }, { status: 400 });
    }

    const created = await prisma.dailyQuote.create({
      data: {
        text: text.trim(),
        author: 'Mango Tree Technology',
        isActive: Boolean(isActive),
        createdById: auth.session.userId,
      }
    });

    return NextResponse.json({ success: true, quote: created });
  } catch (err: unknown) {
    console.error('Error in POST /api/quotes:', err);
    return NextResponse.json({ error: 'Failed to create quote' }, { status: 500 });
  }
}

// PUT /api/quotes (Update quote)
export async function PUT(req: NextRequest) {
  try {
    const auth = await requireQuoteAdmin();
    if ('error' in auth) return auth.error;

    const body = await req.json();
    const { id, text, isActive } = body;

    if (!id) {
      return NextResponse.json({ error: 'Quote ID is required' }, { status: 400 });
    }

    const dataToUpdate: { text?: string; author?: string; isActive?: boolean } = {
      author: 'Mango Tree Technology'
    };
    if (typeof text === 'string') dataToUpdate.text = text.trim();
    if (typeof isActive === 'boolean') dataToUpdate.isActive = isActive;

    const updated = await prisma.dailyQuote.update({
      where: { id },
      data: dataToUpdate
    });

    return NextResponse.json({ success: true, quote: updated });
  } catch (err: unknown) {
    console.error('Error in PUT /api/quotes:', err);
    return NextResponse.json({ error: 'Failed to update quote' }, { status: 500 });
  }
}

// DELETE /api/quotes?id=... (Delete quote)
export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireQuoteAdmin();
    if ('error' in auth) return auth.error;

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Quote ID is required' }, { status: 400 });
    }

    await prisma.dailyQuote.delete({
      where: { id }
    });

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error('Error in DELETE /api/quotes:', err);
    return NextResponse.json({ error: 'Failed to delete quote' }, { status: 500 });
  }
}
