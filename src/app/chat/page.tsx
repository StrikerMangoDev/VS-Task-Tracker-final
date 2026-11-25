import { cookies } from 'next/headers';
import { verifyToken } from '@/lib/auth/jwt';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db/prisma';
import ChatClient from './ChatClient';

export default async function ChatPage(props: {
  searchParams?: Promise<{ dm?: string; user?: string; group?: string }>;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get('auth_token')?.value;

  if (!token) {
    redirect('/login');
  }

  const payload = verifyToken(token);
  if (!payload) {
    redirect('/login');
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    include: {
      role: true,
      department: {
        include: { parent: true }
      }
    }
  });

  if (!user) {
    redirect('/login');
  }

  const resolvedParams = props.searchParams ? await props.searchParams : undefined;
  const targetDmId = typeof resolvedParams?.dm === 'string' 
    ? resolvedParams.dm 
    : (typeof resolvedParams?.user === 'string' ? resolvedParams.user : null);
  const targetGroup = typeof resolvedParams?.group === 'string' && resolvedParams.group === 'management' 
    ? 'management' 
    : 'team';

  let initialDmUser: any = null;
  if (targetDmId) {
    const foundUser = await prisma.user.findUnique({
      where: { id: targetDmId },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        role: { select: { name: true } },
        department: { select: { name: true } }
      }
    });
    if (foundUser) {
      initialDmUser = {
        ...foundUser,
        unreadCount: 0,
        hasHistory: true,
        lastMessage: null
      };
    }
  }

  const departmentName = user.department?.parent?.name || user.department?.name || 'General';
  const subDepartmentName = user.department?.parent ? user.department?.name : '';

  return (
    <ChatClient 
      userRole={user.role.name} 
      currentUserId={user.id} 
      currentUserName={user.name} 
      departmentName={departmentName}
      subDepartmentName={subDepartmentName}
      initialDmUser={initialDmUser}
      initialChatType={initialDmUser ? 'direct' : 'channel'}
      initialGroup={targetGroup}
    />
  );
}
