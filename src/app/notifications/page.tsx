import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/jwt';

export const dynamic = 'force-dynamic';

export default async function NotificationsPage() {
  const session = await getSession();
  if (!session) {
    redirect('/login');
  }

  const target = ['ADMIN', 'CEO', 'SUPER_ADMIN', 'SUPERADMIN', 'DATA_ANALYST', 'SUPER_MANAGER'].includes(
    (session.role || '').toUpperCase()
  )
    ? '/admin/departments'
    : '/departments/my';

  redirect(target);
}
