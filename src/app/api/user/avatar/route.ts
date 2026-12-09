import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db/prisma';
import { getUploadSession, uploadErrorResponse } from '@/lib/upload-response';
import { receiveUpload, deleteStoredUpload } from '@/lib/uploads';
import { resolveExpandedUserDepartmentIds } from '@/lib/departments/user-departments';

const ADMIN_AVATAR_ROLES = new Set(['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'CEO', 'SUPER_MANAGER', 'DEPARTMENT_MANAGER']);

async function resolveAvatarTarget(
  request: Request,
  session: { userId: string; role: string; departmentId?: string | null }
): Promise<{ ok: true; userId: string; field: 'avatarUrl' | 'birthdayAvatarUrl' } | { ok: false; response: NextResponse }> {
  const url = new URL(request.url);
  const targetUserId = url.searchParams.get('targetUserId')?.trim();
  const type = url.searchParams.get('type')?.trim();

  if (!targetUserId || targetUserId === session.userId) {
    if (type === 'birthday' && ADMIN_AVATAR_ROLES.has(session.role)) {
      return { ok: true, userId: session.userId, field: 'birthdayAvatarUrl' };
    }
    return { ok: true, userId: session.userId, field: 'avatarUrl' };
  }

  if (!ADMIN_AVATAR_ROLES.has(session.role)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden: Only Admin/Manager can update another employee photo' }, { status: 403 }),
    };
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, departmentId: true },
  });

  if (!targetUser) {
    return { ok: false, response: NextResponse.json({ error: 'Target user not found' }, { status: 404 }) };
  }

  if (session.role === 'DEPARTMENT_MANAGER' && targetUser.departmentId !== session.departmentId) {
    return { ok: false, response: NextResponse.json({ error: 'Forbidden: User is in another department' }, { status: 403 }) };
  }

  if (session.role === 'SUPER_MANAGER') {
    const scope = await resolveExpandedUserDepartmentIds(session.userId);
    const allowedSet = new Set(scope.allDepartmentIds);
    if (!targetUser.departmentId || !allowedSet.has(targetUser.departmentId)) {
      return { ok: false, response: NextResponse.json({ error: 'Forbidden: User is outside your assigned departments' }, { status: 403 }) };
    }
  }

  return {
    ok: true,
    userId: targetUserId,
    field: type === 'birthday' ? 'birthdayAvatarUrl' : 'birthdayAvatarUrl',
  };
}

export async function POST(request: Request) {
  const session = await getUploadSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized: Please log in' }, { status: 401 });
  }

  const target = await resolveAvatarTarget(request, session);
  if (!target.ok) {
    return target.response;
  }

  try {
    const existingUser = await prisma.user.findUnique({
      where: { id: target.userId },
      select: { avatarUrl: true, birthdayAvatarUrl: true },
    });
    const oldUrl =
      target.field === 'birthdayAvatarUrl'
        ? existingUser?.birthdayAvatarUrl
        : existingUser?.avatarUrl;

    const upload = await receiveUpload(request, 'avatars');
    try {
      const updated = await prisma.user.update({
        where: { id: target.userId },
        data:
          target.field === 'birthdayAvatarUrl'
            ? { birthdayAvatarUrl: upload.fileUrl }
            : { avatarUrl: upload.fileUrl },
        select: { avatarUrl: true, birthdayAvatarUrl: true },
      });
      if (oldUrl?.startsWith('/uploads/avatars/')) {
        const oldFileName = oldUrl.replace('/uploads/avatars/', '');
        if (oldFileName && !oldFileName.includes('/')) {
          await deleteStoredUpload('avatars', oldFileName).catch(() => {});
        }
      }
      revalidatePath('/settings');
      return NextResponse.json({
        success: true,
        avatarUrl: updated.avatarUrl,
        birthdayAvatarUrl: updated.birthdayAvatarUrl,
      });
    } catch (error) {
      await upload.discard().catch((cleanupError) => console.error('Could not remove failed avatar upload:', cleanupError));
      throw error;
    }
  } catch (error) {
    return uploadErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getUploadSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const target = await resolveAvatarTarget(request, session);
    if (!target.ok) {
      return target.response;
    }

    const existingUser = await prisma.user.findUnique({
      where: { id: target.userId },
      select: { avatarUrl: true, birthdayAvatarUrl: true },
    });
    const oldUrl =
      target.field === 'birthdayAvatarUrl'
        ? existingUser?.birthdayAvatarUrl
        : existingUser?.avatarUrl;

    const updated = await prisma.user.update({
      where: { id: target.userId },
      data:
        target.field === 'birthdayAvatarUrl'
          ? { birthdayAvatarUrl: null }
          : { avatarUrl: null },
      select: { avatarUrl: true, birthdayAvatarUrl: true },
    });

    if (oldUrl?.startsWith('/uploads/avatars/')) {
      const oldFileName = oldUrl.replace('/uploads/avatars/', '');
      if (oldFileName && !oldFileName.includes('/')) {
        await deleteStoredUpload('avatars', oldFileName).catch(() => {});
      }
    }

    revalidatePath('/settings');
    return NextResponse.json({
      success: true,
      avatarUrl: updated.avatarUrl,
      birthdayAvatarUrl: updated.birthdayAvatarUrl,
    });
  } catch (error) {
    console.error('Error removing avatar:', error);
    return NextResponse.json({ error: 'Failed to remove avatar' }, { status: 500 });
  }
}
