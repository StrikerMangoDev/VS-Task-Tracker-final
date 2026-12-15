import { prisma, withDbRetry } from '@/lib/db/prisma';

export type OutlookMailTemplateKey =
  | 'LEAVE_APPLICATION'
  | 'LEAVE_DECISION'
  | 'CHECKIN_REMINDER'
  | 'OVERDUE_TASK'
  | 'TASK_ASSIGNED'
  | 'TASK_BLOCKER'
  | 'POINT_DEDUCTION'
  | 'MEETING_MOM';

export type OutlookFromMode = 'FIXED' | 'APPLICANT' | 'APPROVER' | 'ASSIGNER' | 'REPORTER';

export interface OutlookMailTemplateConfig {
  key: OutlookMailTemplateKey;
  title: string;
  description: string;
  dynamicToLabel: string | null;
  availableFromModes: Array<{ value: OutlookFromMode; label: string }>;
  placeholders: string[];
  isEnabled: boolean;
  fromMode: OutlookFromMode;
  fromEmail: string;
  includeManager: boolean;
  supportsIncludeManager: boolean;
  toEmails: string[];
  ccEmails: string[];
  subject: string;
  bodyTemplate: string;
  isDeleted?: boolean;
  updatedByName?: string | null;
  updatedAt?: string | null;
}

const DELETED_TEMPLATE_MARKER = '__DELETED__';

type DefaultTemplateSpec = Omit<OutlookMailTemplateConfig, 'updatedByName' | 'updatedAt'>;

export const DEFAULT_OUTLOOK_MAIL_TEMPLATES: Record<OutlookMailTemplateKey, DefaultTemplateSpec> = {
  LEAVE_APPLICATION: {
    key: 'LEAVE_APPLICATION',
    title: 'Leave Application Email',
    description: 'Sent to HR / Approvers when an employee submits a Full Day or Half Day leave request.',
    dynamicToLabel: 'Plus Reporting Manager (when enabled below)',
    availableFromModes: [
      { value: 'APPLICANT', label: "Employee's Own Outlook Email (Recommended)" },
      { value: 'FIXED', label: 'Fixed Sender Email (configured below)' },
    ],
    placeholders: [
      '{{User Name}}',
      '{{User Email}}',
      '{{Department}}',
      '{{Leave Date}}',
      '{{Leave Type}}',
      '{{Leave Phrase}}',
      '{{Reason Clause}}',
      '{{Reason}}',
    ],
    isEnabled: true,
    fromMode: 'APPLICANT',
    fromEmail: 'hr@mangotreetechnology.com',
    includeManager: true,
    supportsIncludeManager: true,
    toEmails: ['hr@mangotreetechnology.com'],
    ccEmails: ['gautam@mangotreetechnology.com'],
    subject: 'Leave Application: {{User Name}} - {{Leave Date}} ({{Leave Type}})',
    bodyTemplate: [
      'Dear HR Team,',
      '',
      'I would like to formally request {{Leave Phrase}} for {{Leave Date}}{{Reason Clause}}.',
      '',
      'I kindly request you to review my application and grant approval for the requested leave. I will ensure that all my assigned responsibilities and priority tasks are appropriately managed to avoid any disruption to ongoing work.',
      '',
      'I would appreciate your confirmation regarding the approval of my leave request.',
      '',
      'Thank you for your consideration.',
      '',
      'Best Regards,',
      '{{User Name}}',
      '{{Department}} • {{User Email}}',
    ].join('\n'),
  },
  LEAVE_DECISION: {
    key: 'LEAVE_DECISION',
    title: 'Leave Approved / Rejected Confirmation',
    description: 'Sent automatically after HR / Manager approves or rejects a leave request (locks final status).',
    dynamicToLabel: 'Applicant Employee Email (Dynamic)',
    availableFromModes: [
      { value: 'APPROVER', label: "Approver's Outlook Email (Recommended)" },
      { value: 'FIXED', label: 'Fixed Sender Email (configured below)' },
    ],
    placeholders: [
      '{{User Name}}',
      '{{Approver Name}}',
      '{{Decision}}',
      '{{Leave Date}}',
      '{{Leave Type}}',
      '{{Leave Phrase}}',
      '{{Remarks}}',
    ],
    isEnabled: true,
    fromMode: 'APPROVER',
    fromEmail: 'hr@mangotreetechnology.com',
    includeManager: false,
    supportsIncludeManager: false,
    toEmails: [],
    ccEmails: ['hr@mangotreetechnology.com', 'gautam@mangotreetechnology.com'],
    subject: 'Leave {{Decision}}: {{User Name}} - {{Leave Date}} ({{Leave Type}})',
    bodyTemplate: [
      'Dear {{User Name}},',
      '',
      'Your {{Leave Phrase}} request for {{Leave Date}} has been {{Decision}} by {{Approver Name}}.',
      '',
      '{{Remarks}}',
      '',
      'Best Regards,',
      '{{Approver Name}}',
    ].join('\n'),
  },
  CHECKIN_REMINDER: {
    key: 'CHECKIN_REMINDER',
    title: '10:30 AM Pending Check-In Reminder',
    description: 'Sent automatically after 10:30 AM IST (Mon–Sat) to active members who have not checked in yet.',
    dynamicToLabel: 'Pending Employee Email (Dynamic)',
    availableFromModes: [
      { value: 'FIXED', label: 'Fixed Sender Email (configured below)' },
    ],
    placeholders: ['{{User Name}}', '{{Portal Link}}'],
    isEnabled: true,
    fromMode: 'FIXED',
    fromEmail: 'hr@mangotreetechnology.com',
    includeManager: false,
    supportsIncludeManager: false,
    toEmails: [],
    ccEmails: [],
    subject: 'Reminder: Attendance Check-In Pending',
    bodyTemplate: [
      'Dear {{User Name}},',
      '',
      'This is to inform you that you have not checked in on the Attendance Tracker yet.',
      '',
      'Please log in to the portal and complete your check-in immediately to ensure your attendance is recorded correctly.',
      '',
      'Portal: {{Portal Link}}',
      '',
      'If you have already checked in, please ignore this email.',
      '',
      'Regards,',
      'HR / Admin Team',
      'Mango Tree Technology LLP',
    ].join('\n'),
  },
  OVERDUE_TASK: {
    key: 'OVERDUE_TASK',
    title: 'Due Task Passed / Overdue Alert',
    description: 'Sent automatically when an assigned task crosses its due date while still pending.',
    dynamicToLabel: 'Task Assignee Email (Dynamic)',
    availableFromModes: [
      { value: 'FIXED', label: 'Fixed Sender Email (configured below)' },
    ],
    placeholders: ['{{User Name}}', '{{Task Name}}', '{{Due Date}}', '{{Task Status}}', '{{Portal Link}}'],
    isEnabled: true,
    fromMode: 'FIXED',
    fromEmail: 'hr@mangotreetechnology.com',
    includeManager: false,
    supportsIncludeManager: false,
    toEmails: [],
    ccEmails: ['garvit@mangotreetechnology.com'],
    subject: 'Due Task Alert: {{Task Name}} (Due Date Passed)',
    bodyTemplate: [
      'Hi {{User Name}},',
      '',
      'This is to inform you that the due date for your assigned task has passed, and the task is still pending.',
      '',
      'Task Details:',
      'Task Name: {{Task Name}}',
      'Due Date: {{Due Date}}',
      'Current Status: {{Task Status}}',
      '',
      'Please review the task and complete it as soon as possible. If you are facing any challenges or delays, kindly inform your reporting manager.',
      '',
      'Please ensure that all pending tasks are completed within the revised timeline.',
      '',
      'Regards,',
      'Admin Team',
      'Mango Tree Technology LLP',
    ].join('\n'),
  },
  TASK_ASSIGNED: {
    key: 'TASK_ASSIGNED',
    title: 'New Task Assignment Email',
    description: 'Sent automatically via Outlook when a task is assigned or reassigned to a team member.',
    dynamicToLabel: 'Task Assignee Email (Dynamic)',
    availableFromModes: [
      { value: 'ASSIGNER', label: "Assigner's Own Outlook Email (Recommended)" },
      { value: 'FIXED', label: 'Fixed Sender Email (configured below)' },
    ],
    placeholders: [
      '{{User Name}}',
      '{{Assigned By}}',
      '{{Assigned By Email}}',
      '{{Task Name}}',
      '{{Department}}',
      '{{Timeline}}',
      '{{Start Date}}',
      '{{Due Date}}',
      '{{Details}}',
      '{{Portal Link}}',
    ],
    isEnabled: true,
    fromMode: 'ASSIGNER',
    fromEmail: 'hr@mangotreetechnology.com',
    includeManager: false,
    supportsIncludeManager: false,
    toEmails: [],
    ccEmails: ['hr@mangotreetechnology.com', 'garvit@mangotreetechnology.com'],
    subject: 'New Task Assigned: {{Task Name}} (Assigned by {{Assigned By}})',
    bodyTemplate: [
      'Dear {{User Name}},',
      '',
      'You have been assigned a new task by {{Assigned By}}.',
      '',
      'Task Details:',
      'Task Name: {{Task Name}}',
      'Assigned By: {{Assigned By}} ({{Assigned By Email}})',
      'Department: {{Department}}',
      'Timeline: {{Timeline}}',
      'Start Date: {{Start Date}}',
      'Due Date: {{Due Date}}',
      '{{Details}}',
      '',
      'Please review the task and start tracking it on the portal:',
      'Portal: {{Portal Link}}',
      '',
      'Regards,',
      '{{Assigned By}}',
      'Mango Tree Technology LLP',
    ].join('\n'),
  },
  TASK_BLOCKER: {
    key: 'TASK_BLOCKER',
    title: 'Task Blocker / Dependency Alert',
    description: 'Sent via Outlook when someone tags a portal user or custom email on a Task Blocker or Dependency.',
    dynamicToLabel: 'Tagged Person Email (Portal Profile or Custom Email)',
    availableFromModes: [
      { value: 'REPORTER', label: "Blocker Reporter's Own Outlook Email (Recommended)" },
      { value: 'FIXED', label: 'Fixed Sender Email (configured below)' },
    ],
    placeholders: [
      '{{Tagged Name}}',
      '{{Tagged Email}}',
      '{{Reported By}}',
      '{{Reported By Email}}',
      '{{Classification}}',
      '{{Task Name}}',
      '{{Department}}',
      '{{Assigned To}}',
      '{{Due Date}}',
      '{{Reason}}',
      '{{Portal Link}}',
    ],
    isEnabled: true,
    fromMode: 'REPORTER',
    fromEmail: 'hr@mangotreetechnology.com',
    includeManager: false,
    supportsIncludeManager: false,
    toEmails: [],
    ccEmails: ['hr@mangotreetechnology.com', 'garvit@mangotreetechnology.com'],
    subject: '[{{Classification}}] {{Task Name}} (Tagged: {{Tagged Name}})',
    bodyTemplate: [
      'Dear {{Tagged Name}},',
      '',
      'A {{Classification}} has been flagged on the portal by {{Reported By}} ({{Reported By Email}}).',
      '',
      'Task Details:',
      'Task Name: {{Task Name}}',
      'Department: {{Department}}',
      'Assigned To: {{Assigned To}}',
      'Due Date: {{Due Date}}',
      '',
      'Reason / Notes:',
      '"{{Reason}}"',
      '',
      'Please coordinate with {{Reported By}} and help resolve this at the earliest.',
      'Portal: {{Portal Link}}',
      '',
      'Regards,',
      '{{Reported By}}',
      'Mango Tree Technology LLP',
    ].join('\n'),
  },
  POINT_DEDUCTION: {
    key: 'POINT_DEDUCTION',
    title: 'Point Deduction Approved Alert',
    description: 'Sent via Outlook from HR when an Admin / Super Admin / CEO approves a point deduction (Reporting Manager in CC).',
    dynamicToLabel: 'Employee Email (Whose Points Were Deducted)',
    availableFromModes: [
      { value: 'FIXED', label: 'Fixed Sender Email (configured below)' },
    ],
    placeholders: [
      '{{User Name}}',
      '{{Points Deducted}}',
      '{{Reason}}',
      '{{Deduction Date}}',
      '{{Approved By}}',
      '{{Recorded By}}',
      '{{Portal Link}}',
    ],
    isEnabled: true,
    fromMode: 'FIXED',
    fromEmail: 'hr@mangotreetechnology.com',
    includeManager: true,
    supportsIncludeManager: true,
    toEmails: [],
    ccEmails: [],
    subject: 'Point Deduction Notice: -{{Points Deducted}} Points Approved',
    bodyTemplate: [
      'Dear {{User Name}},',
      '',
      'This is to inform you that your point deduction has been approved by {{Approved By}}.',
      '',
      'Deduction Details:',
      'Points Cut: -{{Points Deducted}} Points',
      'Reason: {{Reason}}',
      'Date: {{Deduction Date}}',
      'Submitted By: {{Recorded By}}',
      'Approved By: {{Approved By}}',
      '',
      'You can review your updated points and deduction history on the Daily Work Portal:',
      'Portal: {{Portal Link}}',
      '',
      'Regards,',
      'HR / Admin Team',
      'Mango Tree Technology LLP',
    ].join('\n'),
  },
  MEETING_MOM: {
    key: 'MEETING_MOM',
    title: 'Meeting MOM Submission Email',
    description: 'Sent via Outlook to the employee\'s Reporting Manager when a Meeting break finishes and MOM is submitted.',
    dynamicToLabel: 'Reporting Manager Email',
    availableFromModes: [
      { value: 'APPLICANT', label: "Employee's Own Outlook Email (Recommended)" },
      { value: 'FIXED', label: 'Fixed Sender Email (configured below)' },
    ],
    placeholders: [
      '{{User Name}}',
      '{{User Email}}',
      '{{Department}}',
      '{{Manager Name}}',
      '{{Meeting Date}}',
      '{{Meeting Time}}',
      '{{Meeting Duration}}',
      '{{MOM}}',
      '{{Portal Link}}',
    ],
    isEnabled: true,
    fromMode: 'APPLICANT',
    fromEmail: 'hr@mangotreetechnology.com',
    includeManager: true,
    supportsIncludeManager: false,
    toEmails: [],
    ccEmails: [],
    subject: 'Meeting MOM — {{User Name}} ({{Meeting Date}})',
    bodyTemplate: [
      'Dear {{Manager Name}},',
      '',
      '{{User Name}} has completed a meeting session and submitted the Minutes of Meeting (MOM) on the Daily Work Portal.',
      '',
      'Meeting Details:',
      'Team Member: {{User Name}} ({{Department}})',
      'Date: {{Meeting Date}}',
      'Time: {{Meeting Time}}',
      'Duration: {{Meeting Duration}} (Counted in Working Hours)',
      '',
      'Minutes of Meeting (MOM):',
      '{{MOM}}',
      '',
      'Portal: {{Portal Link}}',
      '',
      'Regards,',
      '{{User Name}}',
      'Mango Tree Technology LLP',
    ].join('\n'),
  },
};

export const ALL_OUTLOOK_MAIL_KEYS: OutlookMailTemplateKey[] = [
  'LEAVE_APPLICATION',
  'LEAVE_DECISION',
  'CHECKIN_REMINDER',
  'OVERDUE_TASK',
  'TASK_ASSIGNED',
  'TASK_BLOCKER',
  'POINT_DEDUCTION',
  'MEETING_MOM',
];

export function renderMailTemplateString(
  template: string,
  variables: Record<string, string | null | undefined>
): string {
  let out = template;
  for (const [token, rawVal] of Object.entries(variables)) {
    const replacement = rawVal ?? '';
    out = out.split(token).join(replacement);
  }
  return out
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeEmailList(emails: unknown): string[] {
  if (!Array.isArray(emails)) return [];
  const seen = new Map<string, string>();
  for (const entry of emails) {
    if (typeof entry !== 'string') continue;
    const cleaned = entry.trim();
    const key = cleaned.toLowerCase();
    if (cleaned && cleaned.includes('@') && !seen.has(key)) {
      seen.set(key, cleaned);
    }
  }
  return Array.from(seen.values());
}

async function ensureMailTemplateTableExists(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "OutlookMailTemplate" (
      "key" TEXT NOT NULL,
      "isEnabled" BOOLEAN NOT NULL DEFAULT true,
      "fromMode" TEXT NOT NULL DEFAULT 'FIXED',
      "fromEmail" TEXT NOT NULL DEFAULT 'hr@mangotreetechnology.com',
      "includeManager" BOOLEAN NOT NULL DEFAULT true,
      "toEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
      "ccEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
      "subject" TEXT NOT NULL,
      "bodyTemplate" TEXT NOT NULL,
      "updatedById" TEXT,
      "updatedByName" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "OutlookMailTemplate_pkey" PRIMARY KEY ("key")
    );
  `);
}

function mergeRowWithDefault(
  key: OutlookMailTemplateKey,
  row?: {
    isEnabled: boolean;
    fromMode: string;
    fromEmail: string;
    includeManager: boolean;
    toEmails: string[];
    ccEmails: string[];
    subject: string;
    bodyTemplate: string;
    updatedByName: string | null;
    updatedAt: Date;
  } | null
): OutlookMailTemplateConfig {
  const def = DEFAULT_OUTLOOK_MAIL_TEMPLATES[key];
  if (!row) {
    return { ...def, isDeleted: false, updatedByName: null, updatedAt: null };
  }
  if (row.subject === DELETED_TEMPLATE_MARKER) {
    return {
      ...def,
      isEnabled: false,
      isDeleted: true,
      toEmails: [],
      ccEmails: [],
      updatedByName: row.updatedByName,
      updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
    };
  }
  const validModes = new Set(def.availableFromModes.map((m) => m.value));
  const mode = validModes.has(row.fromMode as OutlookFromMode)
    ? (row.fromMode as OutlookFromMode)
    : def.fromMode;
  return {
    ...def,
    isEnabled: row.isEnabled,
    isDeleted: false,
    fromMode: mode,
    fromEmail: row.fromEmail?.trim() || def.fromEmail,
    includeManager: def.supportsIncludeManager ? row.includeManager : false,
    toEmails: normalizeEmailList(row.toEmails),
    ccEmails: normalizeEmailList(row.ccEmails),
    subject: row.subject?.trim() || def.subject,
    bodyTemplate: row.bodyTemplate?.trim() || def.bodyTemplate,
    updatedByName: row.updatedByName,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

export async function getAllOutlookMailTemplates(): Promise<OutlookMailTemplateConfig[]> {
  try {
    const rows = await withDbRetry(() => prisma.outlookMailTemplate.findMany());
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return ALL_OUTLOOK_MAIL_KEYS.map((key) => mergeRowWithDefault(key, byKey.get(key)));
  } catch {
    try {
      await ensureMailTemplateTableExists();
      const rows = await prisma.outlookMailTemplate.findMany();
      const byKey = new Map(rows.map((r) => [r.key, r]));
      return ALL_OUTLOOK_MAIL_KEYS.map((key) => mergeRowWithDefault(key, byKey.get(key)));
    } catch {
      return ALL_OUTLOOK_MAIL_KEYS.map((key) => mergeRowWithDefault(key, null));
    }
  }
}

export async function getOutlookMailTemplate(
  key: OutlookMailTemplateKey
): Promise<OutlookMailTemplateConfig> {
  try {
    const row = await withDbRetry(() =>
      prisma.outlookMailTemplate.findUnique({ where: { key } })
    );
    return mergeRowWithDefault(key, row);
  } catch {
    try {
      await ensureMailTemplateTableExists();
      const row = await prisma.outlookMailTemplate.findUnique({ where: { key } });
      return mergeRowWithDefault(key, row);
    } catch {
      return mergeRowWithDefault(key, null);
    }
  }
}

export async function upsertOutlookMailTemplate(params: {
  key: OutlookMailTemplateKey;
  isEnabled: boolean;
  fromMode: OutlookFromMode;
  fromEmail: string;
  includeManager: boolean;
  toEmails: string[];
  ccEmails: string[];
  subject: string;
  bodyTemplate: string;
  updatedById?: string | null;
  updatedByName?: string | null;
}): Promise<OutlookMailTemplateConfig> {
  const def = DEFAULT_OUTLOOK_MAIL_TEMPLATES[params.key];
  const validModes = new Set(def.availableFromModes.map((m) => m.value));
  const safeFromMode = validModes.has(params.fromMode) ? params.fromMode : def.fromMode;
  const safeFromEmail = params.fromEmail.trim() || def.fromEmail;
  const safeTo = normalizeEmailList(params.toEmails);
  const safeCc = normalizeEmailList(params.ccEmails);
  const safeSubject = params.subject.trim() || def.subject;
  const safeBody = params.bodyTemplate.trim() || def.bodyTemplate;

  const execUpsert = () =>
    prisma.outlookMailTemplate.upsert({
      where: { key: params.key },
      create: {
        key: params.key,
        isEnabled: params.isEnabled,
        fromMode: safeFromMode,
        fromEmail: safeFromEmail,
        includeManager: def.supportsIncludeManager ? params.includeManager : false,
        toEmails: safeTo,
        ccEmails: safeCc,
        subject: safeSubject,
        bodyTemplate: safeBody,
        updatedById: params.updatedById || null,
        updatedByName: params.updatedByName || null,
      },
      update: {
        isEnabled: params.isEnabled,
        fromMode: safeFromMode,
        fromEmail: safeFromEmail,
        includeManager: def.supportsIncludeManager ? params.includeManager : false,
        toEmails: safeTo,
        ccEmails: safeCc,
        subject: safeSubject,
        bodyTemplate: safeBody,
        updatedById: params.updatedById || null,
        updatedByName: params.updatedByName || null,
      },
    });

  let saved;
  try {
    saved = await withDbRetry(execUpsert);
  } catch {
    await ensureMailTemplateTableExists();
    saved = await execUpsert();
  }
  return mergeRowWithDefault(params.key, saved);
}

export async function toggleOutlookMailTemplateStatus(params: {
  key: OutlookMailTemplateKey;
  isEnabled: boolean;
  updatedById?: string | null;
  updatedByName?: string | null;
}): Promise<OutlookMailTemplateConfig> {
  const current = await getOutlookMailTemplate(params.key);
  return upsertOutlookMailTemplate({
    key: params.key,
    isEnabled: params.isEnabled,
    fromMode: current.fromMode,
    fromEmail: current.fromEmail,
    includeManager: current.includeManager,
    toEmails: current.toEmails,
    ccEmails: current.ccEmails,
    subject: current.subject,
    bodyTemplate: current.bodyTemplate,
    updatedById: params.updatedById,
    updatedByName: params.updatedByName,
  });
}

export async function deleteOutlookMailTemplate(params: {
  key: OutlookMailTemplateKey;
  updatedById?: string | null;
  updatedByName?: string | null;
}): Promise<OutlookMailTemplateConfig> {
  const def = DEFAULT_OUTLOOK_MAIL_TEMPLATES[params.key];
  const execSoftDelete = () =>
    prisma.outlookMailTemplate.upsert({
      where: { key: params.key },
      create: {
        key: params.key,
        isEnabled: false,
        fromMode: def.fromMode,
        fromEmail: def.fromEmail,
        includeManager: false,
        toEmails: [],
        ccEmails: [],
        subject: DELETED_TEMPLATE_MARKER,
        bodyTemplate: DELETED_TEMPLATE_MARKER,
        updatedById: params.updatedById || null,
        updatedByName: params.updatedByName || null,
      },
      update: {
        isEnabled: false,
        subject: DELETED_TEMPLATE_MARKER,
        bodyTemplate: DELETED_TEMPLATE_MARKER,
        updatedById: params.updatedById || null,
        updatedByName: params.updatedByName || null,
      },
    });

  let saved;
  try {
    saved = await withDbRetry(execSoftDelete);
  } catch {
    await ensureMailTemplateTableExists();
    saved = await execSoftDelete();
  }
  return mergeRowWithDefault(params.key, saved);
}

export async function resetOutlookMailTemplate(
  key: OutlookMailTemplateKey
): Promise<OutlookMailTemplateConfig> {
  try {
    await prisma.outlookMailTemplate.deleteMany({ where: { key } });
  } catch {
    await ensureMailTemplateTableExists();
  }
  return mergeRowWithDefault(key, null);
}
