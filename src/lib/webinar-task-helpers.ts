export const WEBINAR_AUTOMATION_CHECKLIST_TAG = 'WEBINAR_AUTOMATION_CHECKLIST:';
export const WEBINAR_CALENDAR_ASSIGN_BY = 'System (Webinar Calendar)';

/**
 * Identifies tasks auto-created and synced by the Webinar & Advance Class Calendar.
 * These tasks are permanently pinned, cannot be deleted from Department Tasks,
 * and only allow editing their checklist items.
 */
export function isWebinarCalendarTask(
  task: { description?: string | null } | null | undefined
): boolean {
  if (!task?.description) return false;
  return (
    task.description.includes(WEBINAR_AUTOMATION_CHECKLIST_TAG) ||
    task.description.includes(`ASSIGNED_BY:${WEBINAR_CALENDAR_ASSIGN_BY}`)
  );
}
