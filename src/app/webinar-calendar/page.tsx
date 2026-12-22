import { redirect } from 'next/navigation';
import { getCachedUser, getSession } from '@/lib/auth/jwt';
import { prisma } from '@/lib/db/prisma';
import {
  listAutomationChecklists,
  listUserUnseenWebinarIds,
  listWebinarEvents,
  resolveUserWebinarPermission,
  syncScheduledWebinarOwnerEmails,
} from '@/lib/webinar-calendar';
import WebinarCalendarClient from '@/components/webinar-calendar/WebinarCalendarClient';
import { ShieldAlert } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function WebinarCalendarPage() {
  const session = await getSession();
  if (!session) {
    redirect('/login');
  }

  const permission = await resolveUserWebinarPermission(session.userId);
  if (permission.accessLevel === 'NONE' || permission.allowedSections.length === 0) {
    return (
      <div className="max-w-xl mx-auto mt-12 p-8 rounded-3xl glass-card-static border border-white/60 text-center space-y-3">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-extrabold text-black">Access Restricted</h1>
        <p className="text-sm text-black/75 font-medium">
          Your department currently does not have access to the{' '}
          <strong>Webinar &amp; Advance Class Calendar</strong>. Ask an Admin to grant{' '}
          <span className="font-bold">View</span> or <span className="font-bold">Edit</span> access in{' '}
          <span className="font-bold">Settings &rarr; Webinar &amp; Advance Class Calendar</span>.
        </p>
      </div>
    );
  }

  const hasEventSections =
    permission.allowedSections.includes('WEBINAR') ||
    permission.allowedSections.includes('ADVANCE_CLASS');
  const hasAutomation = permission.allowedSections.includes('AUTOMATION');

  await syncScheduledWebinarOwnerEmails().catch(() => 0);

  const [initialEvents, initialChecklists, unseenInfo, portalUsers, currentUser] = await Promise.all([
    hasEventSections ? listWebinarEvents(permission.allowedSections) : Promise.resolve([]),
    hasAutomation ? listAutomationChecklists() : Promise.resolve([]),
    listUserUnseenWebinarIds(session.userId).catch(() => ({ entityIds: [], count: 0 })),
    prisma.user.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true, name: true, email: true },
      orderBy: { name: 'asc' },
    }),
    getCachedUser(session.userId),
  ]);

  return (
    <WebinarCalendarClient
      initialEvents={initialEvents}
      initialChecklists={initialChecklists}
      initialUnseenIds={unseenInfo.entityIds}
      portalUsers={portalUsers}
      currentUserEmail={currentUser?.email || null}
      canEdit={permission.accessLevel === 'EDIT'}
      canTickAutomation={permission.canTickAutomation}
      allowedScope={permission.allowedScope}
      allowedSections={permission.allowedSections}
    />
  );
}
