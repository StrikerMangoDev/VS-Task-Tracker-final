import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth/jwt';
import { prisma } from '@/lib/db/prisma';
import ReportsDashboard from './ReportsDashboard';

export default async function ReportsPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;
  const payload = verifyToken(token!);
  
  const user = await prisma.user.findUnique({
    where: { id: payload!.userId },
    include: { department: true }
  });

  const reports = await prisma.dailyReport.findMany({
    where: { userId: user!.id },
    orderBy: { createdAt: 'desc' },
    include: { 
      entries: { include: { module: true } },
      user: true 
    }
  });

  const modules = await prisma.module.findMany({
    where: { departmentId: user!.departmentId!, isActive: true },
    include: { fields: true }
  });

  return <ReportsDashboard initialReports={reports} modules={modules} departmentName={user!.department?.name || ''} />;
}
