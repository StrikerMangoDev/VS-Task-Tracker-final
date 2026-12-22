import { formatLeaveDisplayDate } from '@/lib/leave-requests';

export interface LeaveOutlookEmailPayload {
  senderEmail: string;
  senderName: string;
  replyToEmail?: string;
  departmentName: string;
  recipientEmails: string[];
  ccEmails?: string[];
  leaveDate: string;
  leaveType: 'ABSENT' | 'HALF_DAY';
  reason?: string | null;
  approveUrl: string;
  rejectUrl: string;
  subjectOverride?: string;
  bodyTextOverride?: string;
}

export interface LeaveDecisionOutlookEmailPayload {
  senderEmail: string;
  applicantEmail: string;
  applicantName: string;
  extraToEmails?: string[];
  ccEmails?: string[];
  decision: 'APPROVED' | 'REJECTED';
  approverName: string;
  leaveDate: string;
  leaveType: 'ABSENT' | 'HALF_DAY';
  decisionNote?: string | null;
  subjectOverride?: string;
  bodyTextOverride?: string;
}

export interface CheckInReminderOutlookEmailPayload {
  senderEmail?: string;
  recipientEmail: string;
  recipientName: string;
  extraToEmails?: string[];
  ccEmails?: string[];
  portalUrl: string;
  subjectOverride?: string;
  bodyTextOverride?: string;
}

export interface OverdueTaskOutlookEmailPayload {
  senderEmail?: string;
  recipientEmail: string;
  recipientName: string;
  extraToEmails?: string[];
  ccEmails?: string[];
  taskName: string;
  dueDateFormatted: string;
  currentStatus: string;
  portalUrl?: string;
  subjectOverride?: string;
  bodyTextOverride?: string;
}

export interface TaskAssignedOutlookEmailPayload {
  senderEmail: string;
  fallbackSenderEmail?: string;
  assignerName: string;
  assignerEmail?: string;
  recipientEmail: string;
  recipientName: string;
  extraToEmails?: string[];
  ccEmails?: string[];
  taskName: string;
  departmentName?: string;
  timeline: string;
  startDateFormatted: string;
  dueDateFormatted: string;
  details?: string | null;
  portalUrl: string;
  isReassignment?: boolean;
  subjectOverride?: string;
  bodyTextOverride?: string;
}

export interface TaskBlockerOutlookEmailPayload {
  senderEmail: string;
  fallbackSenderEmail?: string;
  reporterName: string;
  reporterEmail?: string;
  recipientEmail: string;
  recipientName: string;
  extraToEmails?: string[];
  ccEmails?: string[];
  classification: string;
  isResolved?: boolean;
  taskName: string;
  departmentName?: string;
  assignedToName?: string;
  dueDateFormatted: string;
  reason: string;
  portalUrl: string;
  subjectOverride?: string;
  bodyTextOverride?: string;
}

export interface PointDeductionOutlookEmailPayload {
  senderEmail?: string;
  recipientEmail: string;
  recipientName: string;
  extraToEmails?: string[];
  ccEmails?: string[];
  pointsDeducted: number;
  reason: string;
  deductionDate: string;
  recordedByName: string;
  approvedByName: string;
  portalUrl: string;
  subjectOverride?: string;
  bodyTextOverride?: string;
}

export interface WebinarOwnerOutlookEmailPayload {
  senderEmail: string;
  fallbackSenderEmail?: string;
  senderName: string;
  recipientEmails: string[];
  ownerLabels?: string[];
  eventType: 'WEBINAR' | 'ADVANCE_CLASS' | 'AUTOMATION';
  title: string;
  dateLabel: string;
  timeLabel: string;
  leadSource?: string | null;
  hostOrTrainer?: string | null;
  meetingLink?: string | null;
  recordingLink?: string | null;
  notes?: string | null;
  checklistItems?: string[];
  portalUrl: string;
}

export interface MeetingMomOutlookEmailPayload {
  senderEmail: string;
  fallbackSenderEmail?: string;
  employeeName: string;
  employeeEmail: string;
  departmentName?: string;
  managerEmail: string;
  managerName: string;
  extraToEmails?: string[];
  ccEmails?: string[];
  meetingDate: string;
  meetingTimeRange: string;
  meetingDurationLabel: string;
  mom: string;
  portalUrl: string;
  subjectOverride?: string;
  bodyTextOverride?: string;
}

const PLACEHOLDER_EMAIL_DOMAINS = new Set([
  'company.com',
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'user.com',
]);

export function isDeliverableWorkEmail(
  email: string | null | undefined,
  excludeEmail?: string
): boolean {
  if (!email) return false;
  const cleaned = email.trim().toLowerCase();
  if (!cleaned || !cleaned.includes('@')) return false;
  if (excludeEmail && cleaned === excludeEmail.trim().toLowerCase()) return false;
  const domain = cleaned.split('@')[1] || '';
  return Boolean(domain) && !PLACEHOLDER_EMAIL_DOMAINS.has(domain);
}

export interface GraphMailResult {
  sent: boolean;
  configured: boolean;
  error?: string;
}

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

let tokenCache: CachedToken | null = null;

function getAzureConfig() {
  const tenantId = process.env.AZURE_TENANT_ID?.trim() || '';
  const clientId = process.env.AZURE_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.AZURE_CLIENT_SECRET?.trim() || '';
  return { tenantId, clientId, clientSecret };
}

export function isMicrosoftGraphConfigured(): boolean {
  const { tenantId, clientId, clientSecret } = getAzureConfig();
  return Boolean(tenantId && clientId && clientSecret);
}

async function getGraphAccessToken(): Promise<string> {
  if (tokenCache && Date.now() < tokenCache.expiresAtMs - 60_000) {
    return tokenCache.accessToken;
  }

  const { tenantId, clientId, clientSecret } = getAzureConfig();
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials',
  });

  const res = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(8000),
    }
  );

  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };

  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || `Microsoft OAuth error (${res.status})`);
  }

  tokenCache = {
    accessToken: json.access_token,
    expiresAtMs: Date.now() + (Number(json.expires_in) || 3599) * 1000,
  };
  return json.access_token;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderParagraphsFromText(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return '<div style="height: 10px;"></div>';
      const escaped = escapeHtml(trimmed);
      const linked = escaped.replace(
        /(https?:\/\/[^\s<]+)/g,
        '<a href="$1" style="color: #b45309; font-weight: 700; text-decoration: underline;">$1</a>'
      );
      return `<p style="margin: 0 0 8px;">${linked}</p>`;
    })
    .join('');
}

function buildLeaveCardShellHtml(
  payload: LeaveOutlookEmailPayload,
  actionSectionHtml: string,
  footerText: string
): string {
  const typeLabel = payload.leaveType === 'HALF_DAY' ? 'Half Day Leave' : 'Full Day Leave';
  const leavePhrase = payload.leaveType === 'HALF_DAY' ? 'half-day leave' : 'leave';
  const safeName = escapeHtml(payload.senderName);
  const safeEmail = escapeHtml(payload.replyToEmail || payload.senderEmail);
  const safeDept = escapeHtml(payload.departmentName || 'General');
  const safeDate = escapeHtml(formatLeaveDisplayDate(payload.leaveDate));
  const trimmedReason = payload.reason?.trim() || '';
  const reasonSentence = trimmedReason ? ` due to <strong>${escapeHtml(trimmedReason)}</strong>` : '';

  const customBodyHtml = payload.bodyTextOverride?.trim()
    ? `<div style="margin-bottom: 18px;">${renderParagraphsFromText(payload.bodyTextOverride)}</div>`
    : `
        <p style="margin: 0 0 14px;">Dear HR Team,</p>
        <p style="margin: 0 0 14px;">
          I would like to formally request ${leavePhrase} for <strong>${safeDate}</strong>${reasonSentence}.
        </p>
        <p style="margin: 0 0 14px;">
          I kindly request you to review my application and grant approval for the requested leave. I will ensure that all my assigned responsibilities and priority tasks are appropriately managed to avoid any disruption to ongoing work.
        </p>
        <p style="margin: 0 0 14px;">
          I would appreciate your confirmation regarding the approval of my leave request.
        </p>
        <p style="margin: 0 0 14px;">Thank you for your consideration.</p>
        <p style="margin: 0 0 18px;">
          Best Regards,<br />
          <strong>${safeName}</strong><br />
          <span style="font-size: 12px; color: #6e5534;">${safeDept} • ${safeEmail}</span>
        </p>`;

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #fffdf8; border: 1px solid #e6d5b8; border-radius: 14px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #4b260e, #a47148); padding: 18px 24px; color: #ffffff;">
        <p style="margin: 0; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; opacity: 0.9;">Mango Tree Daily Work Portal</p>
        <h2 style="margin: 6px 0 0; font-size: 19px;">Leave Application — ${safeName}</h2>
      </div>
      <div style="padding: 24px; color: #1f2421; font-size: 14px; line-height: 1.65;">
        ${customBodyHtml}

        <div style="background: #faf4e8; border: 1px solid #ead8b8; border-radius: 10px; padding: 12px 16px; margin-bottom: ${actionSectionHtml ? '18px' : '4px'}; font-size: 13px;">
          <strong>Leave Summary:</strong> ${typeLabel} &nbsp;|&nbsp; <strong>Date:</strong> ${safeDate}
        </div>
        ${actionSectionHtml}
      </div>
      <div style="background: #f5efe4; padding: 12px 24px; font-size: 11px; color: #7a6852;">
        ${escapeHtml(footerText)}
      </div>
    </div>
  `;
}

function buildLeaveApprovalEmailHtml(payload: LeaveOutlookEmailPayload): string {
  // Clean formal application only — no Approve/Reject buttons in employee's own Sent Items
  return buildLeaveCardShellHtml(
    payload,
    '',
    `Sent via Microsoft 365 Outlook from ${payload.senderEmail}`
  );
}

function buildLeaveActionEmailHtml(payload: LeaveOutlookEmailPayload): string {
  const actionBlock = `
    <p style="margin: 0 0 12px; font-size: 12px; color: #5c5449;"><strong>Approver Action (To / CC only):</strong> Click below to respond:</p>
    <div style="margin: 14px 0 6px;">
      <a href="${escapeHtml(payload.approveUrl)}" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 11px 22px; border-radius: 8px; margin-right: 10px;">
        &#10004; Approve Leave
      </a>
      <a href="${escapeHtml(payload.rejectUrl)}" style="display: inline-block; background: #e11d48; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 11px 22px; border-radius: 8px;">
        &#10006; Not Approved / Reject
      </a>
    </div>
  `;
  return buildLeaveCardShellHtml(
    payload,
    actionBlock,
    `Mango Tree Daily Work Portal • Leave Approval Request for ${payload.senderName}`
  );
}

async function postGraphSendMail(
  accessToken: string,
  mailboxEmail: string,
  messagePayload: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(
    `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailboxEmail)}/sendMail`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messagePayload),
      signal: AbortSignal.timeout(10_000),
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return {
      ok: false,
      error: `Microsoft Graph sendMail failed (${res.status}): ${errText.slice(0, 200)}`,
    };
  }
  return { ok: true };
}

/**
 * 1) Sends the clean formal Leave Application letter from the employee's own Outlook (no buttons in Sent Items).
 * 2) Sends the Approver Action card (with Approve / Reject buttons) ONLY to To & CC approvers (saveToSentItems: false).
 */
export async function sendLeaveApprovalOutlookEmail(
  payload: LeaveOutlookEmailPayload
): Promise<GraphMailResult> {
  if (!isMicrosoftGraphConfigured()) {
    return {
      sent: false,
      configured: false,
      error: 'Microsoft Graph (AZURE_TENANT_ID / AZURE_CLIENT_ID / AZURE_CLIENT_SECRET) is not configured in .env yet.',
    };
  }

  const toSet = new Map<string, string>();
  for (const e of payload.recipientEmails) {
    const cleaned = e.trim();
    if (cleaned && !toSet.has(cleaned.toLowerCase())) {
      toSet.set(cleaned.toLowerCase(), cleaned);
    }
  }
  const ccSet = new Map<string, string>();
  for (const e of payload.ccEmails || []) {
    const cleaned = e.trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !toSet.has(key) && !ccSet.has(key)) {
      ccSet.set(key, cleaned);
    }
  }

  const recipients = Array.from(toSet.values());
  const ccRecipients = Array.from(ccSet.values());
  if (recipients.length === 0) {
    return {
      sent: false,
      configured: true,
      error: 'No approver Outlook email address found for this user.',
    };
  }

  try {
    const accessToken = await getGraphAccessToken();
    const typeLabel = payload.leaveType === 'HALF_DAY' ? 'Half Day Leave' : 'Full Day Leave';
    const readableDate = formatLeaveDisplayDate(payload.leaveDate);
    const subject = payload.subjectOverride?.trim() || `Leave Application: ${payload.senderName} - ${readableDate} (${typeLabel})`;
    const replyToAddr = payload.replyToEmail || payload.senderEmail;

    // 1. Clean application email from configured sender / employee Outlook (no Approve/Reject buttons in Sent Items)
    const letterRes = await postGraphSendMail(accessToken, payload.senderEmail, {
      message: {
        subject,
        body: {
          contentType: 'HTML',
          content: buildLeaveApprovalEmailHtml(payload),
        },
        toRecipients: recipients.map((address) => ({ emailAddress: { address } })),
        ...(ccRecipients.length > 0
          ? { ccRecipients: ccRecipients.map((address) => ({ emailAddress: { address } })) }
          : {}),
        replyTo: [{ emailAddress: { address: replyToAddr, name: payload.senderName } }],
      },
      saveToSentItems: true,
    });

    if (!letterRes.ok) {
      return { sent: false, configured: true, error: letterRes.error };
    }

    // 2. Action buttons email sent ONLY to To & CC approvers (excluding the applicant, with saveToSentItems: false)
    const excludeLower = (payload.replyToEmail || payload.senderEmail).trim().toLowerCase();
    const actionTo = recipients.filter((e) => e.toLowerCase() !== excludeLower);
    const actionCc = ccRecipients.filter((e) => e.toLowerCase() !== excludeLower);
    const allActionRecipients = [...actionTo, ...actionCc];
    const actionMailbox = allActionRecipients[0];

    if (actionMailbox && allActionRecipients.length > 0) {
      await postGraphSendMail(accessToken, actionMailbox, {
        message: {
          subject: `Action Required — ${subject}`,
          body: {
            contentType: 'HTML',
            content: buildLeaveActionEmailHtml(payload),
          },
          toRecipients: (actionTo.length > 0 ? actionTo : [allActionRecipients[0]]).map((address) => ({
            emailAddress: { address },
          })),
          ...(actionTo.length > 0 && actionCc.length > 0
            ? { ccRecipients: actionCc.map((address) => ({ emailAddress: { address } })) }
            : {}),
          replyTo: [{ emailAddress: { address: replyToAddr, name: payload.senderName } }],
        },
        saveToSentItems: false,
      }).catch(() => {});
    }

    return { sent: true, configured: true };
  } catch (err: unknown) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Failed to send Outlook email via Microsoft Graph',
    };
  }
}

function buildLeaveDecisionEmailHtml(payload: LeaveDecisionOutlookEmailPayload): string {
  const isApproved = payload.decision === 'APPROVED';
  const typeLabel = payload.leaveType === 'HALF_DAY' ? 'Half Day Leave' : 'Full Day Leave';
  const leavePhrase = payload.leaveType === 'HALF_DAY' ? 'half-day leave' : 'leave';
  const safeName = escapeHtml(payload.applicantName);
  const safeApprover = escapeHtml(payload.approverName);
  const safeDate = escapeHtml(formatLeaveDisplayDate(payload.leaveDate));
  const safeNote = payload.decisionNote?.trim() ? escapeHtml(payload.decisionNote.trim()) : '';

  const accentBg = isApproved ? '#059669' : '#e11d48';
  const badgeText = isApproved ? 'APPROVED (FINAL)' : 'REJECTED (FINAL)';
  const statusBoxBg = isApproved ? '#ecfdf5' : '#fff1f2';
  const statusBoxBorder = isApproved ? '#a7f3d0' : '#fecdd3';
  const statusBoxText = isApproved ? '#065f46' : '#9f1239';

  const decisionBodyHtml = payload.bodyTextOverride?.trim()
    ? `<div style="margin-bottom: 14px;">${renderParagraphsFromText(payload.bodyTextOverride)}</div>`
    : `
        <p style="margin: 0 0 14px;">Dear ${safeName},</p>
        <p style="margin: 0 0 14px;">
          Your ${leavePhrase} request for <strong>${safeDate}</strong> has been <strong>${isApproved ? 'Approved' : 'Rejected'}</strong> by <strong>${safeApprover}</strong>.
        </p>
        ${safeNote ? `<p style="margin: 0 0 14px;"><strong>Remarks:</strong> ${safeNote}</p>` : ''}
        <p style="margin: 0;">Best Regards,<br /><strong>${safeApprover}</strong></p>`;

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #fffdf8; border: 1px solid #e6d5b8; border-radius: 14px; overflow: hidden;">
      <div style="background: ${accentBg}; padding: 18px 24px; color: #ffffff;">
        <div style="display: inline-block; background: rgba(255,255,255,0.22); padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; letter-spacing: 0.8px;">
          ${badgeText}
        </div>
        <h2 style="margin: 8px 0 0; font-size: 19px;">Leave Request ${isApproved ? 'Approved' : 'Rejected'} — ${safeName}</h2>
      </div>
      <div style="padding: 24px; color: #1f2421; font-size: 14px; line-height: 1.65;">
        ${decisionBodyHtml}
        <div style="background: ${statusBoxBg}; border: 1px solid ${statusBoxBorder}; color: ${statusBoxText}; border-radius: 10px; padding: 14px 16px; margin: 16px 0 0; font-size: 13px;">
          <strong>Status: ${isApproved ? '&#10004; APPROVED' : '&#10006; REJECTED'}</strong> (${typeLabel} on ${safeDate})<br />
          <span style="font-size: 12px;">This request is now finalized &amp; locked. It cannot be approved or rejected again.</span>
        </div>
      </div>
      <div style="background: #f5efe4; padding: 12px 24px; font-size: 11px; color: #7a6852;">
        Mango Tree Daily Work Portal • Final Leave Decision Notification
      </div>
    </div>
  `;
}

/**
 * Sends a final Outlook confirmation email (with no action buttons) to the employee + HR/CC list
 * once a leave request has been Approved or Rejected.
 */
export async function sendLeaveDecisionOutlookEmail(
  payload: LeaveDecisionOutlookEmailPayload
): Promise<GraphMailResult> {
  if (!isMicrosoftGraphConfigured()) {
    return {
      sent: false,
      configured: false,
      error: 'Microsoft Graph is not configured.',
    };
  }

  const sender = payload.senderEmail.trim() || payload.applicantEmail.trim();
  const toSet = new Map<string, string>();
  for (const addr of [payload.applicantEmail, ...(payload.extraToEmails || [])]) {
    const cleaned = addr.trim();
    if (cleaned && !toSet.has(cleaned.toLowerCase())) {
      toSet.set(cleaned.toLowerCase(), cleaned);
    }
  }
  const toRecipients = Array.from(toSet.values());
  if (toRecipients.length === 0 || !sender) {
    return { sent: false, configured: true, error: 'Missing email address for confirmation mail.' };
  }

  const ccSet = new Map<string, string>();
  for (const e of payload.ccEmails || []) {
    const cleaned = e.trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !toSet.has(key) && !ccSet.has(key)) {
      ccSet.set(key, cleaned);
    }
  }
  const ccRecipients = Array.from(ccSet.values());

  try {
    const accessToken = await getGraphAccessToken();
    const typeLabel = payload.leaveType === 'HALF_DAY' ? 'Half Day Leave' : 'Full Day Leave';
    const isApproved = payload.decision === 'APPROVED';
    const subject =
      payload.subjectOverride?.trim() ||
      `Leave ${isApproved ? 'Approved' : 'Rejected'}: ${payload.applicantName} - ${formatLeaveDisplayDate(payload.leaveDate)} (${typeLabel})`;

    const graphBody = {
      message: {
        subject,
        body: {
          contentType: 'HTML',
          content: buildLeaveDecisionEmailHtml(payload),
        },
        toRecipients: toRecipients.map((address) => ({ emailAddress: { address } })),
        ...(ccRecipients.length > 0
          ? {
              ccRecipients: ccRecipients.map((address) => ({
                emailAddress: { address },
              })),
            }
          : {}),
      },
      saveToSentItems: true,
    };

    const res = await fetch(
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender)}/sendMail`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(graphBody),
        signal: AbortSignal.timeout(10_000),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        sent: false,
        configured: true,
        error: `Microsoft Graph decision mail failed (${res.status}): ${errText.slice(0, 200)}`,
      };
    }

    return { sent: true, configured: true };
  } catch (err: unknown) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Failed to send leave decision confirmation mail',
    };
  }
}

function buildCheckInReminderEmailHtml(payload: CheckInReminderOutlookEmailPayload): string {
  const safeName = escapeHtml(payload.recipientName || 'Team Member');
  const safePortalUrl = escapeHtml(payload.portalUrl);

  const customBodyHtml = payload.bodyTextOverride?.trim()
    ? `<div style="margin-bottom: 18px;">${renderParagraphsFromText(payload.bodyTextOverride)}</div>`
    : `
        <p style="margin: 0 0 14px;">Dear ${safeName},</p>
        <p style="margin: 0 0 14px;">
          This is to inform you that you have not checked in on the Attendance Tracker yet.
        </p>
        <p style="margin: 0 0 16px;">
          Please log in to the portal and complete your check-in immediately to ensure your attendance is recorded correctly.
        </p>
        <div style="background: #faf4e8; border: 1px solid #ead8b8; border-radius: 10px; padding: 12px 16px; margin-bottom: 16px; font-size: 13px;">
          <strong>Portal:</strong> <a href="${safePortalUrl}" style="color: #b45309; font-weight: 700; text-decoration: underline;">${safePortalUrl}</a>
        </div>
        <p style="margin: 0 0 16px; color: #4b5563;">
          If you have already checked in, please ignore this email.
        </p>
        <p style="margin: 0;">
          Regards,<br />
          <strong>HR / Admin Team</strong><br />
          Mango Tree Technology LLP
        </p>`;

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #fffdf8; border: 1px solid #e6d5b8; border-radius: 14px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #4b260e, #ea7b12); padding: 18px 24px; color: #ffffff;">
        <p style="margin: 0; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; opacity: 0.9;">Mango Tree Daily Work Portal</p>
        <h2 style="margin: 6px 0 0; font-size: 19px;">${escapeHtml(payload.subjectOverride?.trim() || 'Reminder: Attendance Check-In Pending')}</h2>
      </div>
      <div style="padding: 24px; color: #1f2421; font-size: 14px; line-height: 1.65;">
        ${customBodyHtml}
        <div style="margin: 16px 0 0;">
          <a href="${safePortalUrl}" style="display: inline-block; padding: 11px 20px; border-radius: 10px; background: #ea7b12; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px;">
            Open Attendance Tracker
          </a>
        </div>
      </div>
    </div>
  `;
}

/**
 * Sends an Outlook attendance check-in reminder email from HR (hr@mangotreetechnology.com)
 * to a user who has not checked in by 10:30 AM IST.
 */
export async function sendCheckInReminderOutlookEmail(
  payload: CheckInReminderOutlookEmailPayload
): Promise<GraphMailResult> {
  if (!isMicrosoftGraphConfigured()) {
    return {
      sent: false,
      configured: false,
      error: 'Microsoft Graph is not configured.',
    };
  }

  const sender = (payload.senderEmail || 'hr@mangotreetechnology.com').trim();
  const toSet = new Map<string, string>();
  for (const addr of [payload.recipientEmail, ...(payload.extraToEmails || [])]) {
    const cleaned = addr.trim();
    if (cleaned && !toSet.has(cleaned.toLowerCase())) {
      toSet.set(cleaned.toLowerCase(), cleaned);
    }
  }
  const toRecipients = Array.from(toSet.values());
  if (!sender || toRecipients.length === 0) {
    return {
      sent: false,
      configured: true,
      error: 'Missing sender or recipient email address.',
    };
  }

  const ccSet = new Map<string, string>();
  for (const cc of payload.ccEmails || []) {
    const cleaned = cc.trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !toSet.has(key) && !ccSet.has(key)) {
      ccSet.set(key, cleaned);
    }
  }
  const ccRecipients = Array.from(ccSet.values());

  try {
    const accessToken = await getGraphAccessToken();
    const res = await postGraphSendMail(accessToken, sender, {
      message: {
        subject: payload.subjectOverride?.trim() || 'Reminder: Attendance Check-In Pending',
        body: {
          contentType: 'HTML',
          content: buildCheckInReminderEmailHtml(payload),
        },
        toRecipients: toRecipients.map((address) => ({ emailAddress: { address } })),
        ...(ccRecipients.length > 0
          ? { ccRecipients: ccRecipients.map((address) => ({ emailAddress: { address } })) }
          : {}),
      },
      saveToSentItems: true,
    });

    if (!res.ok) {
      return { sent: false, configured: true, error: res.error };
    }
    return { sent: true, configured: true };
  } catch (err: unknown) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Failed to send check-in reminder email',
    };
  }
}

function buildOverdueTaskEmailHtml(payload: OverdueTaskOutlookEmailPayload): string {
  const safeName = escapeHtml(payload.recipientName || 'Team Member');
  const safeTaskName = escapeHtml(payload.taskName || 'Assigned Task');
  const safeDueDate = escapeHtml(payload.dueDateFormatted);
  const safeStatus = escapeHtml(payload.currentStatus || 'PENDING');
  const safePortalUrl = payload.portalUrl ? escapeHtml(payload.portalUrl) : '';

  const customBodyHtml = payload.bodyTextOverride?.trim()
    ? `<div style="margin-bottom: 16px;">${renderParagraphsFromText(payload.bodyTextOverride)}</div>`
    : `
        <p style="margin: 0 0 14px;">Hi ${safeName},</p>
        <p style="margin: 0 0 16px;">
          This is to inform you that the due date for your assigned task has passed, and the task is still pending.
        </p>

        <div style="background: #fff7ed; border: 1px solid #fed7aa; border-radius: 10px; padding: 14px 18px; margin-bottom: 18px; font-size: 13.5px;">
          <p style="margin: 0 0 8px; font-weight: 800; color: #9a3412;">Task Details:</p>
          <p style="margin: 0 0 6px;"><strong>Task Name:</strong> ${safeTaskName}</p>
          <p style="margin: 0 0 6px;"><strong>Due Date:</strong> ${safeDueDate}</p>
          <p style="margin: 0;"><strong>Current Status:</strong> <span style="color: #b91c1c; font-weight: 700;">${safeStatus}</span></p>
        </div>

        <p style="margin: 0 0 14px;">
          Please review the task and complete it as soon as possible. If you are facing any challenges or delays, kindly inform your reporting manager.
        </p>
        <p style="margin: 0 0 18px;">
          Please ensure that all pending tasks are completed within the revised timeline.
        </p>
        <p style="margin: 0;">
          Regards,<br />
          <strong>Admin Team</strong><br />
          Mango Tree Technology LLP
        </p>`;

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #fffdf8; border: 1px solid #e6d5b8; border-radius: 14px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #7c2d12, #ea580c); padding: 18px 24px; color: #ffffff;">
        <p style="margin: 0; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; opacity: 0.9;">Mango Tree Daily Work Portal</p>
        <h2 style="margin: 6px 0 0; font-size: 19px;">Overdue Task Alert: ${safeTaskName}</h2>
      </div>
      <div style="padding: 24px; color: #1f2421; font-size: 14px; line-height: 1.65;">
        ${customBodyHtml}
        ${safePortalUrl ? `
        <div style="margin: 16px 0 0;">
          <a href="${safePortalUrl}" style="display: inline-block; padding: 10px 18px; border-radius: 10px; background: #ea580c; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13.5px;">
            View Task in Portal
          </a>
        </div>` : ''}
      </div>
    </div>
  `;
}

/**
 * Sends an Outlook overdue task notification from hr@mangotreetechnology.com
 * to the task assignee with configured CC recipients.
 */
export async function sendOverdueTaskOutlookEmail(
  payload: OverdueTaskOutlookEmailPayload
): Promise<GraphMailResult> {
  if (!isMicrosoftGraphConfigured()) {
    return {
      sent: false,
      configured: false,
      error: 'Microsoft Graph is not configured.',
    };
  }

  const sender = (payload.senderEmail || 'hr@mangotreetechnology.com').trim();
  const toSet = new Map<string, string>();
  for (const addr of [payload.recipientEmail, ...(payload.extraToEmails || [])]) {
    const cleaned = addr.trim();
    if (cleaned && !toSet.has(cleaned.toLowerCase())) {
      toSet.set(cleaned.toLowerCase(), cleaned);
    }
  }
  const toRecipients = Array.from(toSet.values());
  if (!sender || toRecipients.length === 0) {
    return {
      sent: false,
      configured: true,
      error: 'Missing sender or recipient email address.',
    };
  }

  const ccSet = new Map<string, string>();
  const rawCcList = payload.ccEmails !== undefined ? payload.ccEmails : ['garvit@mangotreetechnology.com'];
  for (const cc of rawCcList) {
    const cleaned = cc.trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !toSet.has(key) && !ccSet.has(key)) {
      ccSet.set(key, cleaned);
    }
  }
  const ccRecipients = Array.from(ccSet.values());

  try {
    const accessToken = await getGraphAccessToken();
    const res = await postGraphSendMail(accessToken, sender, {
      message: {
        subject: payload.subjectOverride?.trim() || `Due Task Alert: ${payload.taskName} (Due Date Passed)`,
        body: {
          contentType: 'HTML',
          content: buildOverdueTaskEmailHtml(payload),
        },
        toRecipients: toRecipients.map((address) => ({ emailAddress: { address } })),
        ...(ccRecipients.length > 0
          ? { ccRecipients: ccRecipients.map((address) => ({ emailAddress: { address } })) }
          : {}),
      },
      saveToSentItems: true,
    });

    if (!res.ok) {
      return { sent: false, configured: true, error: res.error };
    }
    return { sent: true, configured: true };
  } catch (err: unknown) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Failed to send overdue task alert email',
    };
  }
}

function buildTaskAssignedEmailHtml(payload: TaskAssignedOutlookEmailPayload): string {
  const safeName = escapeHtml(payload.recipientName || 'Team Member');
  const safeAssigner = escapeHtml(payload.assignerName || 'Manager');
  const safeAssignerEmail = escapeHtml(payload.assignerEmail || payload.senderEmail);
  const safeTaskName = escapeHtml(payload.taskName || 'Assigned Task');
  const safeDept = escapeHtml(payload.departmentName || 'General');
  const safeTimeline = escapeHtml(payload.timeline || 'TASK');
  const safeStart = escapeHtml(payload.startDateFormatted || 'Immediate');
  const safeDue = escapeHtml(payload.dueDateFormatted || 'No Fixed Due Date');
  const safeDetails = payload.details?.trim() ? escapeHtml(payload.details.trim()) : '';
  const safePortalUrl = escapeHtml(payload.portalUrl);

  const customBodyHtml = payload.bodyTextOverride?.trim()
    ? `<div style="margin-bottom: 16px;">${renderParagraphsFromText(payload.bodyTextOverride)}</div>`
    : `
        <p style="margin: 0 0 14px;">Dear ${safeName},</p>
        <p style="margin: 0 0 16px;">
          ${payload.isReassignment ? 'A task has been reassigned to you' : 'You have been assigned a new task'} by <strong>${safeAssigner}</strong>.
        </p>

        <div style="background: #fff8ee; border: 1px solid #f2d5a7; border-radius: 10px; padding: 14px 18px; margin-bottom: 18px; font-size: 13.5px;">
          <p style="margin: 0 0 8px; font-weight: 800; color: #9a3412;">Task Details:</p>
          <p style="margin: 0 0 6px;"><strong>Task Name:</strong> ${safeTaskName}</p>
          <p style="margin: 0 0 6px;"><strong>Assigned By:</strong> ${safeAssigner} (${safeAssignerEmail})</p>
          <p style="margin: 0 0 6px;"><strong>Department:</strong> ${safeDept}</p>
          <p style="margin: 0 0 6px;"><strong>Timeline:</strong> ${safeTimeline}</p>
          <p style="margin: 0 0 6px;"><strong>Start Date:</strong> ${safeStart}</p>
          <p style="margin: 0${safeDetails ? ' 0 6px' : ''};"><strong>Due Date:</strong> ${safeDue}</p>
          ${safeDetails ? `<p style="margin: 0;"><strong>Details:</strong> ${safeDetails}</p>` : ''}
        </div>

        <p style="margin: 0 0 18px;">
          Please review the task and start tracking it on the Daily Work Portal.
        </p>
        <p style="margin: 0;">
          Regards,<br />
          <strong>${safeAssigner}</strong><br />
          Mango Tree Technology LLP
        </p>`;

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #fffdf8; border: 1px solid #e6d5b8; border-radius: 14px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #4b260e, #ea7b12); padding: 18px 24px; color: #ffffff;">
        <p style="margin: 0; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; opacity: 0.9;">Mango Tree Daily Work Portal</p>
        <h2 style="margin: 6px 0 0; font-size: 19px;">${escapeHtml(payload.subjectOverride?.trim() || `New Task Assigned: ${payload.taskName}`)}</h2>
      </div>
      <div style="padding: 24px; color: #1f2421; font-size: 14px; line-height: 1.65;">
        ${customBodyHtml}
        <div style="margin: 18px 0 0;">
          <a href="${safePortalUrl}" style="display: inline-block; padding: 10px 18px; border-radius: 10px; background: #ea7b12; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13.5px;">
            Open Task in Portal
          </a>
        </div>
      </div>
      <div style="background: #f5efe4; padding: 12px 24px; font-size: 11px; color: #7a6852;">
        Assigned by ${safeAssigner} (${safeAssignerEmail}) via Mango Tree Daily Work Portal
      </div>
    </div>
  `;
}

/**
 * Sends an Outlook email when a task is assigned/reassigned to an employee,
 * sent from the assigner's mailbox (with optional fallback), To the assignee,
 * and CC to HR + Garvit (and any Settings -> Mail CC recipients).
 */
export async function sendTaskAssignedOutlookEmail(
  payload: TaskAssignedOutlookEmailPayload
): Promise<GraphMailResult> {
  if (!isMicrosoftGraphConfigured()) {
    return {
      sent: false,
      configured: false,
      error: 'Microsoft Graph is not configured.',
    };
  }

  const primarySender = payload.senderEmail.trim();
  const fallbackSender = payload.fallbackSenderEmail?.trim();
  const toSet = new Map<string, string>();
  for (const addr of [payload.recipientEmail, ...(payload.extraToEmails || [])]) {
    const cleaned = addr.trim();
    if (cleaned && !toSet.has(cleaned.toLowerCase())) {
      toSet.set(cleaned.toLowerCase(), cleaned);
    }
  }
  const toRecipients = Array.from(toSet.values());
  if (!primarySender || toRecipients.length === 0) {
    return {
      sent: false,
      configured: true,
      error: 'Missing sender or recipient email address.',
    };
  }

  const ccSet = new Map<string, string>();
  const rawCcList =
    payload.ccEmails !== undefined
      ? payload.ccEmails
      : ['hr@mangotreetechnology.com', 'garvit@mangotreetechnology.com'];
  for (const cc of rawCcList) {
    const cleaned = cc.trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !toSet.has(key) && !ccSet.has(key)) {
      ccSet.set(key, cleaned);
    }
  }
  const ccRecipients = Array.from(ccSet.values());
  const replyToAddr = (payload.assignerEmail || primarySender).trim();

  const messageBody = {
    message: {
      subject:
        payload.subjectOverride?.trim() ||
        `New Task Assigned: ${payload.taskName} (Assigned by ${payload.assignerName})`,
      body: {
        contentType: 'HTML',
        content: buildTaskAssignedEmailHtml(payload),
      },
      toRecipients: toRecipients.map((address) => ({ emailAddress: { address } })),
      ...(ccRecipients.length > 0
        ? { ccRecipients: ccRecipients.map((address) => ({ emailAddress: { address } })) }
        : {}),
      ...(replyToAddr
        ? { replyTo: [{ emailAddress: { address: replyToAddr, name: payload.assignerName } }] }
        : {}),
    },
    saveToSentItems: true,
  };

  try {
    const accessToken = await getGraphAccessToken();
    let res = await postGraphSendMail(accessToken, primarySender, messageBody);
    if (!res.ok && fallbackSender && fallbackSender.toLowerCase() !== primarySender.toLowerCase()) {
      res = await postGraphSendMail(accessToken, fallbackSender, messageBody);
    }

    if (!res.ok) {
      return { sent: false, configured: true, error: res.error };
    }
    return { sent: true, configured: true };
  } catch (err: unknown) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Failed to send task assignment email',
    };
  }
}

function buildTaskBlockerEmailHtml(payload: TaskBlockerOutlookEmailPayload): string {
  const safeTaggedName = escapeHtml(payload.recipientName || payload.recipientEmail);
  const safeTaggedEmail = escapeHtml(payload.recipientEmail || '');
  const safeReporter = escapeHtml(payload.reporterName || 'Team Member');
  const safeReporterEmail = escapeHtml(payload.reporterEmail || payload.senderEmail);
  const safeClassification = escapeHtml(payload.classification || 'TASK BLOCKER');
  const safeTaskName = escapeHtml(payload.taskName || 'Task');
  const safeDept = escapeHtml(payload.departmentName || 'General');
  const safeAssignee = escapeHtml(payload.assignedToName || 'Unassigned');
  const safeDue = escapeHtml(payload.dueDateFormatted || 'No Due Date');
  const safeReason = escapeHtml(payload.reason || '');
  const safePortalUrl = escapeHtml(payload.portalUrl);

  const headerGradient = payload.isResolved
    ? 'linear-gradient(135deg, #065f46, #059669)'
    : 'linear-gradient(135deg, #881337, #e11d48)';

  const customBodyHtml = payload.bodyTextOverride?.trim()
    ? `<div style="margin-bottom: 16px;">${renderParagraphsFromText(payload.bodyTextOverride)}</div>`
    : `
        <p style="margin: 0 0 14px;">Dear ${safeTaggedName},</p>
        <p style="margin: 0 0 16px;">
          ${payload.isResolved ? 'A flagged' : 'A new'} <strong>${safeClassification}</strong> has been ${payload.isResolved ? 'marked as resolved' : 'flagged'} by <strong>${safeReporter}</strong> (${safeReporterEmail}).
        </p>

        <div style="background: #fff7f7; border: 1px solid #fecdd3; border-radius: 10px; padding: 14px 18px; margin-bottom: 18px; font-size: 13.5px;">
          <p style="margin: 0 0 8px; font-weight: 800; color: #9f1239;">Task &amp; Blocker Details:</p>
          <p style="margin: 0 0 6px;"><strong>Task Name:</strong> ${safeTaskName}</p>
          <p style="margin: 0 0 6px;"><strong>Department:</strong> ${safeDept}</p>
          <p style="margin: 0 0 6px;"><strong>Assigned To:</strong> ${safeAssignee}</p>
          <p style="margin: 0 0 6px;"><strong>Due Date:</strong> ${safeDue}</p>
          <p style="margin: 0 0 6px;"><strong>Tagged Member:</strong> ${safeTaggedName}${safeTaggedEmail ? ` (${safeTaggedEmail})` : ''}</p>
          <p style="margin: 0;"><strong>Reason / Notes:</strong> &ldquo;${safeReason}&rdquo;</p>
        </div>

        <p style="margin: 0 0 18px;">
          Please coordinate with <strong>${safeReporter}</strong> to help resolve this at the earliest.
        </p>
        <p style="margin: 0;">
          Regards,<br />
          <strong>${safeReporter}</strong><br />
          Mango Tree Technology LLP
        </p>`;

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #fffdf8; border: 1px solid #e6d5b8; border-radius: 14px; overflow: hidden;">
      <div style="background: ${headerGradient}; padding: 18px 24px; color: #ffffff;">
        <p style="margin: 0; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; opacity: 0.9;">Mango Tree Daily Work Portal</p>
        <h2 style="margin: 6px 0 0; font-size: 19px;">${escapeHtml(payload.subjectOverride?.trim() || `[${payload.classification}] ${payload.taskName}`)}</h2>
      </div>
      <div style="padding: 24px; color: #1f2421; font-size: 14px; line-height: 1.65;">
        ${customBodyHtml}
        <div style="margin: 18px 0 0;">
          <a href="${safePortalUrl}" style="display: inline-block; padding: 10px 18px; border-radius: 10px; background: #e11d48; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13.5px;">
            Open Task in Portal
          </a>
        </div>
      </div>
      <div style="background: #f5efe4; padding: 12px 24px; font-size: 11px; color: #7a6852;">
        Reported by ${safeReporter} (${safeReporterEmail}) via Mango Tree Daily Work Portal
      </div>
    </div>
  `;
}

/**
 * Sends an Outlook email when someone flags or resolves a Task Blocker / Dependency,
 * sent from the reporter's email (with optional fallback), To the tagged user/custom email,
 * and CC to HR + Garvit (and any Settings -> Mail CC recipients).
 */
export async function sendTaskBlockerOutlookEmail(
  payload: TaskBlockerOutlookEmailPayload
): Promise<GraphMailResult> {
  if (!isMicrosoftGraphConfigured()) {
    return {
      sent: false,
      configured: false,
      error: 'Microsoft Graph is not configured.',
    };
  }

  const primarySender = payload.senderEmail.trim();
  const fallbackSender = payload.fallbackSenderEmail?.trim();
  const toSet = new Map<string, string>();
  for (const addr of [payload.recipientEmail, ...(payload.extraToEmails || [])]) {
    const cleaned = addr.trim();
    if (cleaned && !toSet.has(cleaned.toLowerCase())) {
      toSet.set(cleaned.toLowerCase(), cleaned);
    }
  }
  const toRecipients = Array.from(toSet.values());
  if (!primarySender || toRecipients.length === 0) {
    return {
      sent: false,
      configured: true,
      error: 'Missing sender or recipient email address.',
    };
  }

  const ccSet = new Map<string, string>();
  const rawCcList =
    payload.ccEmails !== undefined
      ? payload.ccEmails
      : ['hr@mangotreetechnology.com', 'garvit@mangotreetechnology.com'];
  for (const cc of rawCcList) {
    const cleaned = cc.trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !toSet.has(key) && !ccSet.has(key)) {
      ccSet.set(key, cleaned);
    }
  }
  const ccRecipients = Array.from(ccSet.values());
  const replyToAddr = (payload.reporterEmail || primarySender).trim();

  const messageBody = {
    message: {
      subject:
        payload.subjectOverride?.trim() ||
        `[${payload.classification}] ${payload.taskName} (Tagged: ${payload.recipientName})`,
      body: {
        contentType: 'HTML',
        content: buildTaskBlockerEmailHtml(payload),
      },
      toRecipients: toRecipients.map((address) => ({ emailAddress: { address } })),
      ...(ccRecipients.length > 0
        ? { ccRecipients: ccRecipients.map((address) => ({ emailAddress: { address } })) }
        : {}),
      ...(replyToAddr
        ? { replyTo: [{ emailAddress: { address: replyToAddr, name: payload.reporterName } }] }
        : {}),
    },
    saveToSentItems: true,
  };

  try {
    const accessToken = await getGraphAccessToken();
    let res = await postGraphSendMail(accessToken, primarySender, messageBody);
    if (!res.ok && fallbackSender && fallbackSender.toLowerCase() !== primarySender.toLowerCase()) {
      res = await postGraphSendMail(accessToken, fallbackSender, messageBody);
    }

    if (!res.ok) {
      return { sent: false, configured: true, error: res.error };
    }
    return { sent: true, configured: true };
  } catch (err: unknown) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Failed to send task blocker email',
    };
  }
}

function buildPointDeductionEmailHtml(payload: PointDeductionOutlookEmailPayload): string {
  const safeName = escapeHtml(payload.recipientName || 'Team Member');
  const safePoints = escapeHtml(String(payload.pointsDeducted));
  const safeReason = escapeHtml(payload.reason || '');
  const safeDate = escapeHtml(payload.deductionDate || '');
  const safeRecordedBy = escapeHtml(payload.recordedByName || 'Manager');
  const safeApprovedBy = escapeHtml(payload.approvedByName || 'Admin');
  const safePortalUrl = escapeHtml(payload.portalUrl);

  const customBodyHtml = payload.bodyTextOverride?.trim()
    ? `<div style="margin-bottom: 16px;">${renderParagraphsFromText(payload.bodyTextOverride)}</div>`
    : `
        <p style="margin: 0 0 14px;">Dear ${safeName},</p>
        <p style="margin: 0 0 16px;">
          This is to inform you that your point deduction has been approved by <strong>${safeApprovedBy}</strong>.
        </p>

        <div style="background: #fff5f5; border: 1px solid #fecaca; border-radius: 10px; padding: 14px 18px; margin-bottom: 18px; font-size: 13.5px;">
          <p style="margin: 0 0 8px; font-weight: 800; color: #991b1b;">Point Deduction Details:</p>
          <p style="margin: 0 0 6px;"><strong>Points Cut:</strong> <span style="color: #b91c1c; font-weight: 800;">-${safePoints} Points</span></p>
          <p style="margin: 0 0 6px;"><strong>Reason:</strong> ${safeReason}</p>
          <p style="margin: 0 0 6px;"><strong>Date:</strong> ${safeDate}</p>
          <p style="margin: 0 0 6px;"><strong>Submitted By:</strong> ${safeRecordedBy}</p>
          <p style="margin: 0;"><strong>Approved By:</strong> ${safeApprovedBy}</p>
        </div>

        <p style="margin: 0 0 18px;">
          You can review your updated points and deduction history on the Daily Work Portal.
        </p>
        <p style="margin: 0;">
          Regards,<br />
          <strong>HR / Admin Team</strong><br />
          Mango Tree Technology LLP
        </p>`;

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #fffdf8; border: 1px solid #e6d5b8; border-radius: 14px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #7f1d1d, #dc2626); padding: 18px 24px; color: #ffffff;">
        <p style="margin: 0; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; opacity: 0.9;">Mango Tree Daily Work Portal</p>
        <h2 style="margin: 6px 0 0; font-size: 19px;">${escapeHtml(payload.subjectOverride?.trim() || `Point Deduction Notice: -${payload.pointsDeducted} Points Approved`)}</h2>
      </div>
      <div style="padding: 24px; color: #1f2421; font-size: 14px; line-height: 1.65;">
        ${customBodyHtml}
        <div style="margin: 18px 0 0;">
          <a href="${safePortalUrl}" style="display: inline-block; padding: 10px 18px; border-radius: 10px; background: #dc2626; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13.5px;">
            View Points History
          </a>
        </div>
      </div>
      <div style="background: #f5efe4; padding: 12px 24px; font-size: 11px; color: #7a6852;">
        Sent via Microsoft 365 Outlook from ${escapeHtml(payload.senderEmail || 'hr@mangotreetechnology.com')}
      </div>
    </div>
  `;
}

/**
 * Sends an Outlook email from hr@mangotreetechnology.com to the employee whose points
 * were deducted (with their Reporting Manager in CC) once approved by Admin / Super Admin / CEO.
 */
export async function sendPointDeductionOutlookEmail(
  payload: PointDeductionOutlookEmailPayload
): Promise<GraphMailResult> {
  if (!isMicrosoftGraphConfigured()) {
    return {
      sent: false,
      configured: false,
      error: 'Microsoft Graph is not configured.',
    };
  }

  const sender = (payload.senderEmail || 'hr@mangotreetechnology.com').trim();
  const toSet = new Map<string, string>();
  for (const addr of [payload.recipientEmail, ...(payload.extraToEmails || [])]) {
    const cleaned = addr.trim();
    if (cleaned && !toSet.has(cleaned.toLowerCase())) {
      toSet.set(cleaned.toLowerCase(), cleaned);
    }
  }
  const toRecipients = Array.from(toSet.values());
  if (!sender || toRecipients.length === 0) {
    return {
      sent: false,
      configured: true,
      error: 'Missing sender or recipient email address.',
    };
  }

  const ccSet = new Map<string, string>();
  for (const cc of payload.ccEmails || []) {
    const cleaned = cc.trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !toSet.has(key) && !ccSet.has(key)) {
      ccSet.set(key, cleaned);
    }
  }
  const ccRecipients = Array.from(ccSet.values());

  try {
    const accessToken = await getGraphAccessToken();
    const res = await postGraphSendMail(accessToken, sender, {
      message: {
        subject:
          payload.subjectOverride?.trim() ||
          `Point Deduction Notice: -${payload.pointsDeducted} Points Approved`,
        body: {
          contentType: 'HTML',
          content: buildPointDeductionEmailHtml(payload),
        },
        toRecipients: toRecipients.map((address) => ({ emailAddress: { address } })),
        ...(ccRecipients.length > 0
          ? { ccRecipients: ccRecipients.map((address) => ({ emailAddress: { address } })) }
          : {}),
      },
      saveToSentItems: true,
    });

    if (!res.ok) {
      return { sent: false, configured: true, error: res.error };
    }
    return { sent: true, configured: true };
  } catch (err: unknown) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Failed to send point deduction email',
    };
  }
}

function buildMeetingMomEmailHtml(payload: MeetingMomOutlookEmailPayload): string {
  const safeManager = escapeHtml(payload.managerName || 'Reporting Manager');
  const safeEmployee = escapeHtml(payload.employeeName || 'Team Member');
  const safeDept = escapeHtml(payload.departmentName || 'General');
  const safeDate = escapeHtml(payload.meetingDate || '');
  const safeTime = escapeHtml(payload.meetingTimeRange || '');
  const safeDuration = escapeHtml(payload.meetingDurationLabel || '');
  const safeMomHtml = escapeHtml(payload.mom || '').replace(/\r?\n/g, '<br />');
  const safePortalUrl = escapeHtml(payload.portalUrl);

  const customBodyHtml = payload.bodyTextOverride?.trim()
    ? `<div style="margin-bottom: 16px;">${renderParagraphsFromText(payload.bodyTextOverride)}</div>`
    : `
        <p style="margin: 0 0 14px;">Dear ${safeManager},</p>
        <p style="margin: 0 0 16px;">
          <strong>${safeEmployee}</strong> has completed a meeting session and submitted the Minutes of Meeting (MOM) on the Daily Work Portal.
        </p>

        <div style="background: #f3f7ff; border: 1px solid #bfdbfe; border-radius: 10px; padding: 14px 18px; margin-bottom: 16px; font-size: 13.5px;">
          <p style="margin: 0 0 8px; font-weight: 800; color: #1e3a8a;">Meeting Summary:</p>
          <p style="margin: 0 0 6px;"><strong>Team Member:</strong> ${safeEmployee} (${safeDept})</p>
          <p style="margin: 0 0 6px;"><strong>Date:</strong> ${safeDate}</p>
          <p style="margin: 0 0 6px;"><strong>Time:</strong> ${safeTime}</p>
          <p style="margin: 0;"><strong>Duration:</strong> ${safeDuration} <span style="color: #059669; font-weight: 700;">(Counted in Working Hours)</span></p>
        </div>

        <div style="background: #fff9ef; border: 1px solid #f5deb3; border-radius: 10px; padding: 14px 18px; margin-bottom: 18px; font-size: 13.5px;">
          <p style="margin: 0 0 8px; font-weight: 800; color: #7c2d12;">Minutes of Meeting (MOM):</p>
          <p style="margin: 0; color: #1f2421; line-height: 1.6;">${safeMomHtml}</p>
        </div>

        <p style="margin: 0;">
          Regards,<br />
          <strong>${safeEmployee}</strong><br />
          Mango Tree Technology LLP
        </p>`;

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #fffdf8; border: 1px solid #e6d5b8; border-radius: 14px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #1e3a8a, #2563eb); padding: 18px 24px; color: #ffffff;">
        <p style="margin: 0; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; opacity: 0.9;">Mango Tree Daily Work Portal</p>
        <h2 style="margin: 6px 0 0; font-size: 19px;">${escapeHtml(payload.subjectOverride?.trim() || `Meeting MOM — ${payload.employeeName} (${payload.meetingDate})`)}</h2>
      </div>
      <div style="padding: 24px; color: #1f2421; font-size: 14px; line-height: 1.65;">
        ${customBodyHtml}
        <div style="margin: 18px 0 0;">
          <a href="${safePortalUrl}" style="display: inline-block; padding: 10px 18px; border-radius: 10px; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13.5px;">
            Open Attendance Tracker
          </a>
        </div>
      </div>
      <div style="background: #f5efe4; padding: 12px 24px; font-size: 11px; color: #7a6852;">
        Submitted by ${safeEmployee} (${escapeHtml(payload.employeeEmail)}) via Mango Tree Daily Work Portal
      </div>
    </div>
  `;
}

/**
 * Sends an Outlook email to the employee's Reporting Manager containing the submitted
 * Minutes of Meeting (MOM) when ending a Meeting break.
 */
export async function sendMeetingMomOutlookEmail(
  payload: MeetingMomOutlookEmailPayload
): Promise<GraphMailResult> {
  if (!isMicrosoftGraphConfigured()) {
    return {
      sent: false,
      configured: false,
      error: 'Microsoft Graph is not configured.',
    };
  }

  const primarySender = payload.senderEmail.trim();
  const fallbackSender = payload.fallbackSenderEmail?.trim();
  const toSet = new Map<string, string>();
  for (const addr of [payload.managerEmail, ...(payload.extraToEmails || [])]) {
    const cleaned = addr.trim();
    if (cleaned && !toSet.has(cleaned.toLowerCase())) {
      toSet.set(cleaned.toLowerCase(), cleaned);
    }
  }
  const toRecipients = Array.from(toSet.values());
  if (!primarySender || toRecipients.length === 0) {
    return {
      sent: false,
      configured: true,
      error: 'Missing sender or reporting manager email address.',
    };
  }

  const ccSet = new Map<string, string>();
  for (const cc of payload.ccEmails || []) {
    const cleaned = cc.trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !toSet.has(key) && !ccSet.has(key)) {
      ccSet.set(key, cleaned);
    }
  }
  const ccRecipients = Array.from(ccSet.values());
  const replyToAddr = (payload.employeeEmail || primarySender).trim();

  const messageBody = {
    message: {
      subject:
        payload.subjectOverride?.trim() ||
        `Meeting MOM — ${payload.employeeName} (${payload.meetingDate})`,
      body: {
        contentType: 'HTML',
        content: buildMeetingMomEmailHtml(payload),
      },
      toRecipients: toRecipients.map((address) => ({ emailAddress: { address } })),
      ...(ccRecipients.length > 0
        ? { ccRecipients: ccRecipients.map((address) => ({ emailAddress: { address } })) }
        : {}),
      ...(replyToAddr
        ? { replyTo: [{ emailAddress: { address: replyToAddr, name: payload.employeeName } }] }
        : {}),
    },
    saveToSentItems: true,
  };

  try {
    const accessToken = await getGraphAccessToken();
    let res = await postGraphSendMail(accessToken, primarySender, messageBody);
    if (!res.ok && fallbackSender && fallbackSender.toLowerCase() !== primarySender.toLowerCase()) {
      res = await postGraphSendMail(accessToken, fallbackSender, messageBody);
    }

    if (!res.ok) {
      return { sent: false, configured: true, error: res.error };
    }
    return { sent: true, configured: true };
  } catch (err: unknown) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Failed to send meeting MOM email',
    };
  }
}

function buildWebinarOwnerEmailHtml(payload: WebinarOwnerOutlookEmailPayload): string {
  const isAdv = payload.eventType === 'ADVANCE_CLASS';
  const isAuto = payload.eventType === 'AUTOMATION';
  const badgeLabel = isAdv ? 'Advance Class' : isAuto ? 'Automation Checklist' : 'Webinar (3 Days)';
  const safeTitle = escapeHtml(payload.title);
  const safeSender = escapeHtml(payload.senderName || 'Portal Admin');
  const safeSenderEmail = escapeHtml(payload.senderEmail);
  const safePortalUrl = escapeHtml(payload.portalUrl);

  const checklistHtml =
    isAuto && payload.checklistItems && payload.checklistItems.length > 0
      ? `<div style="margin: 8px 0 0;"><strong>Checklist Items:</strong><ul style="margin: 6px 0 0 18px; padding: 0;">${payload.checklistItems
          .map((item) => `<li style="margin-bottom: 4px;">${escapeHtml(item)}</li>`)
          .join('')}</ul></div>`
      : null;

  const detailRows = [
    `<p style="margin: 0 0 8px;"><strong>Category:</strong> ${escapeHtml(badgeLabel)}</p>`,
    `<p style="margin: 0 0 8px;"><strong>${isAdv ? 'Batch Name' : isAuto ? 'Automation Title' : 'Webinar'}:</strong> ${safeTitle}</p>`,
    `<p style="margin: 0 0 8px;"><strong>${isAuto ? 'Automation Date' : 'Date'}:</strong> ${escapeHtml(payload.dateLabel)}</p>`,
    `<p style="margin: 0 0 8px;"><strong>${isAuto ? 'Checklist Time' : 'Time'}:</strong> ${escapeHtml(payload.timeLabel)}</p>`,
    !isAdv && !isAuto && payload.leadSource
      ? `<p style="margin: 0 0 8px;"><strong>Lead Source:</strong> ${escapeHtml(payload.leadSource)}</p>`
      : null,
    payload.hostOrTrainer
      ? `<p style="margin: 0 0 8px;"><strong>${isAdv ? 'Host Name' : 'Trainer / Speaker'}:</strong> ${escapeHtml(payload.hostOrTrainer)}</p>`
      : null,
    payload.ownerLabels && payload.ownerLabels.length > 0
      ? `<p style="margin: 0 0 8px;"><strong>Task Owners:</strong> ${escapeHtml(payload.ownerLabels.join(', '))}</p>`
      : null,
    payload.meetingLink
      ? `<p style="margin: 0 0 8px;"><strong>Meeting Link:</strong> <a href="${escapeHtml(payload.meetingLink)}" style="color: #b45309; font-weight: 700;">${escapeHtml(payload.meetingLink)}</a></p>`
      : null,
    isAdv && payload.recordingLink
      ? `<p style="margin: 0 0 8px;"><strong>Recording Link:</strong> <a href="${escapeHtml(payload.recordingLink)}" style="color: #6d28d9; font-weight: 700;">${escapeHtml(payload.recordingLink)}</a></p>`
      : null,
    checklistHtml,
    payload.notes
      ? `<p style="margin: 8px 0 0;"><strong>Notes / Batch Details:</strong><br />${escapeHtml(payload.notes).replace(/\n/g, '<br />')}</p>`
      : null,
  ]
    .filter(Boolean)
    .join('\n');

  const headerGrad = isAdv
    ? 'linear-gradient(135deg, #5b21b6, #7c3aed)'
    : isAuto
      ? 'linear-gradient(135deg, #047857, #10b981)'
      : 'linear-gradient(135deg, #b45309, #de5b49)';
  const btnBg = isAdv ? '#6d28d9' : isAuto ? '#059669' : '#de5b49';
  const kindNoun = isAdv ? 'Advance Class' : isAuto ? 'Automation Checklist' : 'Webinar';

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 620px; margin: 0 auto; background: #fffdf8; border: 1px solid #e6d5b8; border-radius: 14px; overflow: hidden;">
      <div style="background: ${headerGrad}; padding: 18px 24px; color: #ffffff;">
        <p style="margin: 0; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; opacity: 0.9;">Mango Tree Webinar &amp; Advance Class Calendar</p>
        <h2 style="margin: 6px 0 0; font-size: 19px;">${escapeHtml(badgeLabel)}: ${safeTitle}</h2>
      </div>
      <div style="padding: 24px; color: #1f2421; font-size: 14px; line-height: 1.65;">
        <p style="margin: 0 0 14px;">Hello,</p>
        <p style="margin: 0 0 16px;">
          You have been added as a <strong>Task Owner</strong> by <strong>${safeSender}</strong> for the following scheduled ${kindNoun}:
        </p>
        <div style="background: #fff9ef; border: 1px solid #f5deb3; border-radius: 10px; padding: 14px 18px; margin-bottom: 18px; font-size: 13.5px;">
          ${detailRows}
        </div>
        <div style="margin: 18px 0 0;">
          <a href="${safePortalUrl}" style="display: inline-block; padding: 10px 18px; border-radius: 10px; background: ${btnBg}; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13.5px;">
            Open Webinar &amp; Advance Class Calendar
          </a>
        </div>
      </div>
      <div style="background: #f5efe4; padding: 12px 24px; font-size: 11px; color: #7a6852;">
        Sent by ${safeSender} (${safeSenderEmail}) via Mango Tree Daily Work Portal
      </div>
    </div>
  `;
}

/**
 * Sends an Outlook email to Webinar / Advance Class Task Owners (both portal users and external emails)
 * from the creator's own Outlook address (with fallback only if Graph mailbox send isn't enabled).
 */
export async function sendWebinarOwnerOutlookEmail(
  payload: WebinarOwnerOutlookEmailPayload
): Promise<GraphMailResult> {
  if (!isMicrosoftGraphConfigured()) {
    return {
      sent: false,
      configured: false,
      error: 'Microsoft Graph is not configured.',
    };
  }

  const toSet = new Map<string, string>();
  for (const addr of payload.recipientEmails) {
    const cleaned = (addr || '').trim();
    if (cleaned && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned) && !toSet.has(cleaned.toLowerCase())) {
      toSet.set(cleaned.toLowerCase(), cleaned);
    }
  }
  const toRecipients = Array.from(toSet.values());
  const primarySender = (payload.senderEmail || '').trim();
  const fallbackSender = (payload.fallbackSenderEmail || '').trim();
  const effectiveSender = primarySender || fallbackSender;

  if (!effectiveSender || toRecipients.length === 0) {
    return {
      sent: false,
      configured: true,
      error: 'Missing sender or task owner recipient email address.',
    };
  }

  const prefix =
    payload.eventType === 'ADVANCE_CLASS'
      ? 'Advance Class'
      : payload.eventType === 'AUTOMATION'
        ? 'Automation'
        : 'Webinar';
  const subject = `${prefix} Task Assignment: ${payload.title} (${payload.dateLabel})`;

  const messageBody = {
    message: {
      subject,
      body: {
        contentType: 'HTML',
        content: buildWebinarOwnerEmailHtml(payload),
      },
      toRecipients: toRecipients.map((address) => ({ emailAddress: { address } })),
      ...(primarySender
        ? { replyTo: [{ emailAddress: { address: primarySender, name: payload.senderName } }] }
        : {}),
    },
    saveToSentItems: true,
  };

  try {
    const accessToken = await getGraphAccessToken();
    let res = await postGraphSendMail(accessToken, effectiveSender, messageBody);
    if (!res.ok && fallbackSender && fallbackSender.toLowerCase() !== effectiveSender.toLowerCase()) {
      res = await postGraphSendMail(accessToken, fallbackSender, messageBody);
    }

    if (!res.ok) {
      return { sent: false, configured: true, error: res.error };
    }
    return { sent: true, configured: true };
  } catch (err: unknown) {
    return {
      sent: false,
      configured: true,
      error: err instanceof Error ? err.message : 'Failed to send task owner email',
    };
  }
}
