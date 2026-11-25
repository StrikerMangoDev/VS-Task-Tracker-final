import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth/jwt';
import { prisma } from '@/lib/db/prisma';
import MonthlyReportClient from './MonthlyReportClient';

export default async function MonthlyReportsPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  const payload = verifyToken(token!);
  
  const user = await prisma.user.findUnique({
    where: { id: payload!.userId },
    include: { department: true }
  });

  return (
    <MonthlyReportClient departmentName={user!.department?.name || 'Department'} />
  );
}
