import type { PdfReportData } from './monthly-report-pdf';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatShortDate(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!m) return dateStr || '';
  const year = m[1];
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const monthLabel = SHORT_MONTHS[monthIdx] || m[2];
  return `${day} ${monthLabel} ${year}`;
}

function formatCompactHours(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
}

function sanitizeCellText(value: string): string {
  return (value || '—')
    .replace(/\r?\n+/g, ' ')
    .replace(/\t+/g, ' ')
    .trim();
}

function escapeHtml(value: string): string {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTsvTable(headers: string[], rows: string[][]): string[] {
  const safeHeaders = headers.map(sanitizeCellText);
  const lines = [safeHeaders.join('\t')];
  for (const row of rows) {
    lines.push(row.map(sanitizeCellText).join('\t'));
  }
  return lines;
}

function renderHtmlTable(headers: string[], rows: string[][]): string {
  const thStyle =
    'border:1px solid #d1d5db;background-color:#f8f3eb;color:#1f2937;font-weight:700;text-align:left;padding:7px 10px;font-size:12px;white-space:nowrap;';
  const tdStyle =
    'border:1px solid #e5e7eb;color:#111827;text-align:left;padding:6px 10px;font-size:12px;vertical-align:top;';

  const thead = `<tr>${headers.map((h) => `<th style="${thStyle}">${escapeHtml(h)}</th>`).join('')}</tr>`;
  const tbody = rows
    .map(
      (r) =>
        `<tr>${r.map((cell) => `<td style="${tdStyle}">${escapeHtml(cell || '—')}</td>`).join('')}</tr>`
    )
    .join('');
  return `<table style="border-collapse:collapse;width:100%;max-width:860px;font-family:Arial,sans-serif;margin:6px 0 14px 0;"><thead>${thead}</thead><tbody>${tbody}</tbody></table>`;
}

interface ReportTableDataset {
  title: string;
  overviewHeaders: string[];
  overviewRows: string[][];
  memberHeaders: string[];
  memberRows: string[][];
  taskHeaders: string[];
  taskRows: string[][];
  pendingHeaders: string[];
  pendingRows: string[][];
}

function buildTodayReportDataset(data: PdfReportData): ReportTableDataset {
  const dateLabel = formatShortDate(data.fromDate || data.generatedAt);
  const kpis = data.kpis;
  const doneCount = (kpis.completedTasks || 0) + (kpis.dueCompletedTasks || 0);
  const inProgressCount = kpis.inProgressTasks || 0;
  const overdueCount = kpis.dueTasks || 0;
  const pendingTodayCount = kpis.pendingTasks || 0;

  const totalMembers = data.memberRows.length;
  const presentCount = data.attendanceBrief?.presentCount || 0;
  const halfDayCount = data.attendanceBrief?.halfDayCount || 0;
  const absentCount = data.attendanceBrief?.absentCount || Math.max(0, totalMembers - presentCount - halfDayCount);

  const attendanceParts = [`${presentCount}/${totalMembers} Present`];
  if (halfDayCount > 0) attendanceParts.push(`${halfDayCount} Half Day`);
  if (absentCount > 0) attendanceParts.push(`${absentCount} Absent`);

  const taskBreakdownParts = [`${doneCount} Completed`];
  if (inProgressCount > 0) taskBreakdownParts.push(`${inProgressCount} In Progress`);
  if (pendingTodayCount > 0) taskBreakdownParts.push(`${pendingTodayCount} Pending`);
  if (overdueCount > 0) taskBreakdownParts.push(`${overdueCount} Overdue`);

  const isSales =
    data.reportMode === 'SALES' ||
    kpis.totalCallsTarget > 0 ||
    kpis.totalSalesTarget > 0 ||
    kpis.totalCalls > 0 ||
    kpis.totalSalesAmount > 0;
  const isSocial = !isSales && data.reportMode === 'SOCIAL_MEDIA';

  const overviewRows: string[][] = [
    ['Attendance', attendanceParts.join(', ')],
    ['Tasks', `${kpis.totalTasks} Total (${taskBreakdownParts.join(', ')}) — ${kpis.completionRate}% Done`],
  ];
  if (kpis.totalTarget > 0) {
    overviewRows.push(['Task Target Output', `${kpis.totalAchieved} / ${kpis.totalTarget} (${kpis.targetRate}%)`]);
  }
  if (isSocial) {
    overviewRows.push(['Changes', String(kpis.totalChanges ?? 0)]);
  }
  if (isSales) {
    const callsText = kpis.totalCallsTarget > 0 ? `${kpis.totalCalls}/${kpis.totalCallsTarget}` : `${kpis.totalCalls}`;
    const amtText =
      kpis.totalSalesTarget > 0
        ? `₹${kpis.totalSalesAmount.toLocaleString('en-IN')} / ₹${kpis.totalSalesTarget.toLocaleString('en-IN')}`
        : `₹${kpis.totalSalesAmount.toLocaleString('en-IN')}`;
    overviewRows.push(['Sales Summary', `${callsText} Calls, ${amtText}`]);
  }

  const memberHeaders = isSales
    ? ['S. No.', 'Team Member', 'Attendance', 'Tasks Done', 'Target', 'Calls', 'Amount']
    : isSocial
      ? ['S. No.', 'Team Member', 'Attendance', 'Tasks Done', 'Target', 'Changes']
      : ['S. No.', 'Team Member', 'Attendance', 'Tasks Done', 'Target'];

  const memberRows: string[][] =
    data.memberRows.length === 0
      ? [
          isSales
            ? ['—', 'No active members', '—', '—', '—', '—', '—']
            : isSocial
              ? ['—', 'No active members', '—', '—', '—', '—']
              : ['—', 'No active members', '—', '—', '—'],
        ]
      : data.memberRows.map((m, idx) => {
          const mDone = (m.completedTasks || 0) + (m.dueCompletedTasks || 0);
          const statusText =
            m.presentDays > 0
              ? `Present (${formatCompactHours(m.workSeconds)})`
              : m.halfDays > 0
                ? `Half Day (${formatCompactHours(m.workSeconds)})`
                : m.workSeconds > 0
                  ? `Active (${formatCompactHours(m.workSeconds)})`
                  : 'Absent';
          const targetCell =
            m.target > 0 ? `${m.achieved}/${m.target} (${Math.round((m.achieved / m.target) * 100)}%)` : '—';
          const row = [String(idx + 1), m.name, statusText, `${mDone}/${m.assignedTasks}`, targetCell];
          if (isSales) {
            row.push(String(m.callsAchieved), `₹${m.amountAchieved.toLocaleString('en-IN')}`);
          } else if (isSocial) {
            row.push(String(m.changesCount ?? 0));
          }
          return row;
        });

  const detailItems =
    Array.isArray(data.dailyTaskItems) && data.dailyTaskItems.length > 0
      ? data.dailyTaskItems
      : data.keyTasks || [];

  const taskHeaders = isSocial
    ? ['S. No.', 'Team Member', 'Task', 'Status', 'Achievement', 'Changes', 'Remark']
    : ['S. No.', 'Team Member', 'Task', 'Status', 'Achievement', 'Remark'];
  const taskRows: string[][] =
    detailItems.length === 0
      ? [
          isSocial
            ? ['—', '—', 'No tasks scheduled for today', '—', '—', '—', '—']
            : ['—', '—', 'No tasks scheduled for today', '—', '—', '—'],
        ]
      : detailItems.map((item, idx) => {
          const taskLabel =
            item.taskType &&
            item.title &&
            item.taskType.trim().toLowerCase() !== item.title.trim().toLowerCase()
              ? `${item.taskType} — ${item.title}`
              : item.title || item.taskType || 'Task';
          const st = (item.status || '').toUpperCase();
          const statusLabel =
            st === 'COMPLETED' || st === 'VERIFIED'
              ? 'Completed'
              : st === 'DUE COMPLETE'
                ? 'Due Complete'
                : st.includes('OVERDUE')
                  ? 'Overdue'
                  : st.includes('IN PROGRESS')
                    ? 'In Progress'
                    : 'Pending';
          const achievementCell =
            item.countLabel && item.countLabel !== '-' && item.countLabel !== '0 / 0'
              ? item.countLabel.replace(/\s*\|\s*/g, ', ')
              : '—';
          const remarkCell =
            item.remark && item.remark.trim() && item.remark.trim() !== '-'
              ? item.remark.trim()
              : 'No remark';
          return isSocial
            ? [String(idx + 1), item.assignees, taskLabel, statusLabel, achievementCell, String(item.changesCount ?? 0), remarkCell]
            : [String(idx + 1), item.assignees, taskLabel, statusLabel, achievementCell, remarkCell];
        });

  const pendingRows: string[][] = [];
  for (const kt of detailItems) {
    const st = (kt.status || '').toUpperCase();
    if (st === 'COMPLETED' || st === 'DUE COMPLETE' || st === 'VERIFIED') continue;
    const statusLabel = st.includes('OVERDUE')
      ? 'Overdue'
      : st.includes('IN PROGRESS')
        ? 'In Progress'
        : 'Pending';
    pendingRows.push([kt.assignees, kt.title, statusLabel]);
    if (pendingRows.length >= 6) break;
  }

  return {
    title: `${data.departmentName} — Daily Report (${dateLabel})`,
    overviewHeaders: ['Metric', 'Details'],
    overviewRows,
    memberHeaders,
    memberRows,
    taskHeaders,
    taskRows,
    pendingHeaders: ['Team Member', 'Task', 'Status'],
    pendingRows,
  };
}

/**
 * Formats today's PdfReportData into clean tab-separated tables for plain-text clipboard targets.
 */
export function buildTodayShortReportText(data: PdfReportData): string {
  const ds = buildTodayReportDataset(data);
  const lines: string[] = [
    ds.title,
    '',
    'Overview',
    ...formatTsvTable(ds.overviewHeaders, ds.overviewRows),
    '',
    'Team Members',
    ...formatTsvTable(ds.memberHeaders, ds.memberRows),
    '',
    'Task Details',
    ...formatTsvTable(ds.taskHeaders, ds.taskRows),
    '',
    'Pending / Overdue Tasks',
    ...(ds.pendingRows.length > 0
      ? formatTsvTable(ds.pendingHeaders, ds.pendingRows)
      : ['None — all tasks completed!']),
  ];
  return lines.join('\n');
}

/**
 * Formats today's PdfReportData into HTML tables for rich-text clipboard targets (Outlook, Gmail, Teams, Docs, Excel).
 */
export function buildTodayShortReportHtml(data: PdfReportData): string {
  const ds = buildTodayReportDataset(data);
  const hStyle = 'font-family:Arial,sans-serif;font-size:13px;font-weight:700;color:#111827;margin:12px 0 4px 0;';
  const pendingHtml =
    ds.pendingRows.length > 0
      ? renderHtmlTable(ds.pendingHeaders, ds.pendingRows)
      : '<p style="font-family:Arial,sans-serif;font-size:12px;color:#059669;margin:4px 0;">None — all tasks completed!</p>';

  return [
    `<div style="font-family:Arial,sans-serif;color:#111827;">`,
    `<h3 style="margin:0 0 8px 0;font-size:15px;">${escapeHtml(ds.title)}</h3>`,
    `<div style="${hStyle}">Overview</div>`,
    renderHtmlTable(ds.overviewHeaders, ds.overviewRows),
    `<div style="${hStyle}">Team Members</div>`,
    renderHtmlTable(ds.memberHeaders, ds.memberRows),
    `<div style="${hStyle}">Task Details</div>`,
    renderHtmlTable(ds.taskHeaders, ds.taskRows),
    `<div style="${hStyle}">Pending / Overdue Tasks</div>`,
    pendingHtml,
    `</div>`,
  ].join('');
}
