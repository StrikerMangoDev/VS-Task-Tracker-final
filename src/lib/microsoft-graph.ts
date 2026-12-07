import { formatLeaveDisplayDate } from '@/lib/leave-requests';

export interface LeaveOutlookEmailPayload {
  senderEmail: string;
  senderName: string;
  departmentName: string;
  recipientEmails: string[];
  ccEmails?: string[];
  leaveDate: string;
  leaveType: 'ABSENT' | 'HALF_DAY';
  reason?: string | null;
  approveUrl: string;
  rejectUrl: string;
}

export interface LeaveDecisionOutlookEmailPayload {
  senderEmail: string;
  applicantEmail: string;
  applicantName: string;
  ccEmails?: string[];
  decision: 'APPROVED' | 'REJECTED';
  approverName: string;
  leaveDate: string;
  leaveType: 'ABSENT' | 'HALF_DAY';
  decisionNote?: string | null;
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

function buildLeaveCardShellHtml(
  payload: LeaveOutlookEmailPayload,
  actionSectionHtml: string,
  footerText: string
): string {
  const typeLabel = payload.leaveType === 'HALF_DAY' ? 'Half Day Leave' : 'Full Day Leave';
  const leavePhrase = payload.leaveType === 'HALF_DAY' ? 'half-day leave' : 'leave';
  const safeName = escapeHtml(payload.senderName);
  const safeEmail = escapeHtml(payload.senderEmail);
  const safeDept = escapeHtml(payload.departmentName || 'General');
  const safeDate = escapeHtml(formatLeaveDisplayDate(payload.leaveDate));
  const trimmedReason = payload.reason?.trim() || '';
  const reasonSentence = trimmedReason ? ` due to <strong>${escapeHtml(trimmedReason)}</strong>` : '';

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #fffdf8; border: 1px solid #e6d5b8; border-radius: 14px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #4b260e, #a47148); padding: 18px 24px; color: #ffffff;">
        <p style="margin: 0; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; opacity: 0.9;">Mango Tree Daily Work Portal</p>
        <h2 style="margin: 6px 0 0; font-size: 19px;">Leave Application — ${safeName}</h2>
      </div>
      <div style="padding: 24px; color: #1f2421; font-size: 14px; line-height: 1.65;">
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
        </p>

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
    const subject = `Leave Application: ${payload.senderName} - ${readableDate} (${typeLabel})`;

    // 1. Clean application email from the employee's own Outlook (no Approve/Reject buttons in Sent Items)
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
        replyTo: [{ emailAddress: { address: payload.senderEmail, name: payload.senderName } }],
      },
      saveToSentItems: true,
    });

    if (!letterRes.ok) {
      return { sent: false, configured: true, error: letterRes.error };
    }

    // 2. Action buttons email sent ONLY to To & CC approvers (excluding the applicant, with saveToSentItems: false)
    const senderLower = payload.senderEmail.trim().toLowerCase();
    const actionTo = recipients.filter((e) => e.toLowerCase() !== senderLower);
    const actionCc = ccRecipients.filter((e) => e.toLowerCase() !== senderLower);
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
          replyTo: [{ emailAddress: { address: payload.senderEmail, name: payload.senderName } }],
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

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #fffdf8; border: 1px solid #e6d5b8; border-radius: 14px; overflow: hidden;">
      <div style="background: ${accentBg}; padding: 18px 24px; color: #ffffff;">
        <div style="display: inline-block; background: rgba(255,255,255,0.22); padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; letter-spacing: 0.8px;">
          ${badgeText}
        </div>
        <h2 style="margin: 8px 0 0; font-size: 19px;">Leave Request ${isApproved ? 'Approved' : 'Rejected'} — ${safeName}</h2>
      </div>
      <div style="padding: 24px; color: #1f2421; font-size: 14px; line-height: 1.65;">
        <p style="margin: 0 0 14px;">Dear ${safeName},</p>
        <p style="margin: 0 0 14px;">
          Your ${leavePhrase} request for <strong>${safeDate}</strong> has been <strong>${isApproved ? 'Approved' : 'Rejected'}</strong> by <strong>${safeApprover}</strong>.
        </p>
        ${safeNote ? `<p style="margin: 0 0 14px;"><strong>Remarks:</strong> ${safeNote}</p>` : ''}
        <div style="background: ${statusBoxBg}; border: 1px solid ${statusBoxBorder}; color: ${statusBoxText}; border-radius: 10px; padding: 14px 16px; margin: 16px 0; font-size: 13px;">
          <strong>Status: ${isApproved ? '&#10004; APPROVED' : '&#10006; REJECTED'}</strong> (${typeLabel} on ${safeDate})<br />
          <span style="font-size: 12px;">This request is now finalized &amp; locked. It cannot be approved or rejected again.</span>
        </div>
        <p style="margin: 0;">Best Regards,<br /><strong>${safeApprover}</strong></p>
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

  const toEmail = payload.applicantEmail.trim();
  const sender = payload.senderEmail.trim() || toEmail;
  if (!toEmail || !sender) {
    return { sent: false, configured: true, error: 'Missing email address for confirmation mail.' };
  }

  const toKey = toEmail.toLowerCase();
  const ccSet = new Map<string, string>();
  for (const e of payload.ccEmails || []) {
    const cleaned = e.trim();
    const key = cleaned.toLowerCase();
    if (cleaned && key !== toKey && !ccSet.has(key)) {
      ccSet.set(key, cleaned);
    }
  }
  const ccRecipients = Array.from(ccSet.values());

  try {
    const accessToken = await getGraphAccessToken();
    const typeLabel = payload.leaveType === 'HALF_DAY' ? 'Half Day Leave' : 'Full Day Leave';
    const isApproved = payload.decision === 'APPROVED';
    const subject = `Leave ${isApproved ? 'Approved' : 'Rejected'}: ${payload.applicantName} - ${formatLeaveDisplayDate(payload.leaveDate)} (${typeLabel})`;

    const graphBody = {
      message: {
        subject,
        body: {
          contentType: 'HTML',
          content: buildLeaveDecisionEmailHtml(payload),
        },
        toRecipients: [{ emailAddress: { address: toEmail } }],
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
