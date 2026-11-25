import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

// Always cache client instance on globalThis so that warm serverless lambdas on Vercel
// and Next.js dev server reuse the database connection pool across requests.
globalForPrisma.prisma = prisma;
