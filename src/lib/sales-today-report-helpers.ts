import { getIstDateString } from '@/lib/date/ist';
import { extractDescTagValue } from '@/lib/daily-tasks-helpers';

export const SALES_TODAY_REPORT_TAG = 'SALES_TODAY_REPORT:1';
export const SALES_TODAY_REPORT_TITLE = 'Today Report';

export function isPermanentSalesTodayReportTask(
  task: { title?: string | null; description?: string | null } | null | undefined
): boolean {
  if (!task) return false;
  return Boolean(task.description && task.description.includes(SALES_TODAY_REPORT_TAG));
}

export function parseSalesTodayReportMetrics(task: {
  description?: string | null;
  completionRemark?: string | null;
  createdAt?: Date | string | null;
}) {
  const desc = task.description || '';
  const callMatch = desc.match(/ACHIEVED_CALL:(\d+)/);
  const amountMatch = desc.match(/ACHIEVED_AMOUNT:(\d+)/);
  const remarkMatch = desc.match(/REMARK:([^|]+)/);

  const callReached = callMatch?.[1] ? parseInt(callMatch[1], 10) : 0;
  const amountReached = amountMatch?.[1] ? parseInt(amountMatch[1], 10) : 0;
  const remark = (task.completionRemark || (remarkMatch ? remarkMatch[1].trim() : '') || '').trim();
  const isSaved =
    desc.includes('IS_ACHIEVED_SAVED:true') ||
    Boolean(callMatch) ||
    Boolean(amountMatch) ||
    Boolean(remark);

  const occTag = extractDescTagValue(desc, 'OCCURRENCE_DATE');
  const occurrenceDate =
    occTag && /^\d{4}-\d{2}-\d{2}$/.test(occTag)
      ? occTag
      : getIstDateString(new Date(task.createdAt || Date.now()));

  return {
    callReached,
    amountReached,
    remark,
    isSaved,
    occurrenceDate,
  };
}
