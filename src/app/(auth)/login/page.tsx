import { prisma } from '@/lib/db/prisma';
import LoginClient from './LoginClient';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  // Fetch active users to display as quick login profiles
  let users: any[] = [];
  try {
    users = await prisma.user.findMany({
      where: { status: 'ACTIVE' },
      select: {
        id: true,
        name: true,
        email: true,
        role: {
          select: { name: true }
        }
      },
      orderBy: {
        role: { name: 'asc' }
      }
    });
  } catch (error) {
    console.error('Failed to load users for quick login:', error);
  }

  return <LoginClient users={users} />;
}
