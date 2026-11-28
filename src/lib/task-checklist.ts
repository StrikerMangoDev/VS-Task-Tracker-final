export interface TaskChecklistItem {
  id: string;
  text: string;
  completed: boolean;
  assignedToId?: string;
  assignedToName?: string;
  completedById?: string;
  completedByName?: string;
  completedAt?: string;
}

export function parseChecklistFromDesc(desc: string = ''): TaskChecklistItem[] {
  if (!desc) return [];
  const match = desc.match(/CHECKLIST_DATA:([A-Za-z0-9+/=]+)/);
  if (!match) return [];
  try {
    const raw = match[1];
    if (typeof window !== 'undefined' && window.atob) {
      try {
        return JSON.parse(decodeURIComponent(escape(window.atob(raw))));
      } catch {
        return JSON.parse(window.atob(raw));
      }
    }
    return JSON.parse(Buffer.from(raw, 'base64').toString('utf-8'));
  } catch {
    return [];
  }
}

export function encodeChecklistIntoDesc(desc: string = '', items: TaskChecklistItem[]): string {
  const cleanDesc = desc
    .replace(/\s*\|\s*CHECKLIST_DATA:[A-Za-z0-9+/=]+/g, '')
    .replace(/CHECKLIST_DATA:[A-Za-z0-9+/=]+\s*\|\s*/g, '')
    .replace(/CHECKLIST_DATA:[A-Za-z0-9+/=]+/g, '')
    .trim();

  if (!items || items.length === 0) return cleanDesc;

  let base64 = '';
  if (typeof window !== 'undefined' && window.btoa) {
    try {
      base64 = window.btoa(unescape(encodeURIComponent(JSON.stringify(items))));
    } catch {
      base64 = window.btoa(JSON.stringify(items));
    }
  } else {
    base64 = Buffer.from(JSON.stringify(items), 'utf-8').toString('base64');
  }

  return cleanDesc ? `${cleanDesc} | CHECKLIST_DATA:${base64}` : `CHECKLIST_DATA:${base64}`;
}
