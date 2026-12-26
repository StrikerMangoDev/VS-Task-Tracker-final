import type { TaskChecklistItem } from './task-checklist';

export function extractDescTagValue(desc: string | null | undefined, key: string): string | null {
  if (!desc) return null;
  const match = desc.match(new RegExp(`${key}:([^|\\s]+)`, 'i'));
  return match ? match[1].trim() : null;
}

export function stripAndSetDescTag(desc: string, key: string, value: string): string {
  const cleaned = desc
    .replace(new RegExp(`\\s*\\|\\s*${key}:[^|\\s]+`, 'gi'), '')
    .replace(new RegExp(`${key}:[^|\\s]+\\s*\\|\\s*`, 'gi'), '')
    .replace(new RegExp(`${key}:[^|\\s]+`, 'gi'), '')
    .trim();
  return cleaned ? `${cleaned} | ${key}:${value}` : `${key}:${value}`;
}

export function buildFreshRecurringOccurrenceDescription(
  sourceDesc: string | null | undefined,
  options: {
    seriesRootId: string;
    seriesStartDateStr: string;
    occurrenceDateStr: string;
    startDateIso: string;
    checklistCodec?: {
      parse: (desc?: string) => TaskChecklistItem[];
      encode: (desc: string, items: TaskChecklistItem[]) => string;
    };
  }
): string {
  const checklist = options.checklistCodec ? options.checklistCodec.parse(sourceDesc || '') : [];
  const resetChecklist = checklist.map((item) => ({
    id: item.id,
    text: item.text,
    completed: false,
    ...(item.assignedToId ? { assignedToId: item.assignedToId } : {}),
    ...(item.assignedToName ? { assignedToName: item.assignedToName } : {}),
  }));

  let desc = (sourceDesc || '')
    .replace(/\s*\|\s*([A-Za-z_]+_)?ACHIEVED(_[A-Za-z]+)?:\d+/gi, '')
    .replace(/\s*\|\s*CHANGES:\d+/gi, '')
    .replace(/\s*\|\s*IS_ACHIEVED_SAVED:(true|false)/gi, '')
    .replace(/\s*\|\s*PAUSED_BY_BREAK:1/gi, '')
    .replace(/PAUSED_BY_BREAK:1\s*\|\s*/gi, '')
    .replace(/PAUSED_BY_BREAK:1/gi, '')
    .replace(/\s*\|\s*REMARK:[^|]+/gi, '')
    .replace(/\s*\|\s*RECURRING_PARENT:[^|\s]+/gi, '')
    .replace(/\s*\|\s*OCCURRENCE_DATE:[^|\s]+/gi, '')
    .replace(/\s*\|\s*SERIES_START_DATE:[^|\s]+/gi, '')
    .trim();

  if (options.checklistCodec && resetChecklist.length > 0) {
    desc = options.checklistCodec.encode(desc, resetChecklist);
  }

  if (/START_DATE:[^|]+/i.test(desc)) {
    desc = desc.replace(/START_DATE:[^|]+/gi, `START_DATE:${options.startDateIso} `);
  } else {
    desc = desc ? `START_DATE:${options.startDateIso} | ${desc}` : `START_DATE:${options.startDateIso}`;
  }

  desc = stripAndSetDescTag(desc, 'SERIES_START_DATE', options.seriesStartDateStr);
  desc = stripAndSetDescTag(desc, 'RECURRING_PARENT', options.seriesRootId);
  desc = stripAndSetDescTag(desc, 'OCCURRENCE_DATE', options.occurrenceDateStr);
  return desc.replace(/\s*\|\s*\|\s*/g, ' | ').trim();
}

export function isDateScheduledForRecurringTask(
  task: { frequency: string; description: string | null },
  targetDateStr: string
): boolean {
  const noonIst = new Date(`${targetDateStr}T12:00:00+05:30`);
  const dayIdx = noonIst.getDay();
  const dayCode = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][dayIdx];
  const dateNum = parseInt(targetDateStr.slice(8, 10), 10);

  if (task.frequency === 'DAILY') {
    return dayIdx !== 0; // Sunday is weekly off
  }

  if (task.frequency === 'WEEKLY') {
    const match = task.description?.match(/WEEK_DAYS:([^|]+)/);
    const scheduledDays = match ? match[1].split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) : [];
    if (scheduledDays.length > 0 && !scheduledDays.includes(dayCode)) {
      return false;
    }
    return true;
  }

  if (task.frequency === 'MONTHLY') {
    const startMatch =
      task.description?.match(/MONTH_START_DAY:(\d+)/) ||
      task.description?.match(/MONTH_DAY:(\d+)/);
    const endMatch = task.description?.match(/MONTH_END_DAY:(\d+)/);
    const startDay = startMatch ? parseInt(startMatch[1], 10) : 1;
    const endDay = endMatch ? parseInt(endMatch[1], 10) : startDay;
    const minDay = Math.min(startDay, endDay);
    const maxDay = Math.max(startDay, endDay);
    return dateNum >= minDay && dateNum <= maxDay;
  }

  return false;
}
