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

function buildLeaveApprovalEmailHtml(payload: LeaveOutlookEmailPayload): string {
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

        <div style="background: #faf4e8; border: 1px solid #ead8b8; border-radius: 10px; padding: 12px 16px; margin-bottom: 18px; font-size: 13px;">
          <strong>Leave Summary:</strong> ${typeLabel} &nbsp;|&nbsp; <strong>Date:</strong> ${safeDate}
        </div>

        <p style="margin: 0 0 12px; font-size: 13px; color: #4a4a4a;">Click one of the buttons below directly from Outlook to respond:</p>
        <div style="margin: 14px 0 6px;">
          <a href="${escapeHtml(payload.approveUrl)}" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 11px 22px; border-radius: 8px; margin-right: 10px;">
            &#10004; Approve Leave
          </a>
          <a href="${escapeHtml(payload.rejectUrl)}" style="display: inline-block; background: #e11d48; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 11px 22px; border-radius: 8px;">
            &#10006; Not Approved / Reject
          </a>
        </div>
      </div>
      <div style="background: #f5efe4; padding: 12px 24px; font-size: 11px; color: #7a6852;">
        Sent via Microsoft 365 Outlook from ${safeEmail}
      </div>
    </div>
  `;
}

/**
 * Sends a Leave Request approval email directly from the employee's Microsoft 365 Outlook mailbox
 * using Microsoft Graph application permissions (Mail.Send).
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
    const subject = `Leave Application: ${payload.senderName} - ${formatLeaveDisplayDate(payload.leaveDate)} (${typeLabel})`;

    const graphBody = {
      message: {
        subject,
        body: {
          contentType: 'HTML',
          content: buildLeaveApprovalEmailHtml(payload),
        },
        toRecipients: recipients.map((address) => ({
          emailAddress: { address },
        })),
        ...(ccRecipients.length > 0
          ? {
              ccRecipients: ccRecipients.map((address) => ({
                emailAddress: { address },
              })),
            }
          : {}),
        replyTo: [
          {
            emailAddress: {
              address: payload.senderEmail,
              name: payload.senderName,
            },
          },
        ],
      },
      saveToSentItems: true,
    };

    const res = await fetch(
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(payload.senderEmail)}/sendMail`,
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
        error: `Microsoft Graph sendMail failed (${res.status}): ${errText.slice(0, 200)}`,
      };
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
