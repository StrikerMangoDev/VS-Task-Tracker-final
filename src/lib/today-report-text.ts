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

/**
 * Formats today's PdfReportData into the short shareable Daily Report text
 * copied by the Data Analyst's "Copy Today's Report" action.
 */
export function buildTodayShortReportText(data: PdfReportData): string {
  const dateLabel = formatShortDate(data.fromDate || data.generatedAt);
  const kpis = data.kpis;
  const doneCount = (kpis.completedTasks || 0) + (kpis.dueCompletedTasks || 0);
  const inProgressCount =
    kpis.inProgressTasks ??
    Math.max(0, (kpis.totalTasks || 0) - doneCount - (kpis.pendingTasks || 0) - (kpis.dueTasks || 0));

  const totalMembers = data.memberRows.length;
  const presentCount = data.attendanceBrief?.presentCount || 0;
  const halfDayCount = data.attendanceBrief?.halfDayCount || 0;

  const targetText =
    kpis.totalTarget > 0
      ? `${kpis.totalAchieved} / ${kpis.totalTarget} (${kpis.targetRate}%)`
      : `${kpis.completionRate}%`;

  const attendanceParts = [`${presentCount}/${totalMembers} Present`];
  if (halfDayCount > 0) attendanceParts.push(`${halfDayCount} Half Day`);

  const lines: string[] = [
    `📊 ${data.departmentName} — Daily Report (${dateLabel})`,
    '',
    '📌 Overview:',
    `• Tasks: ${kpis.totalTasks} Total | ✅ ${doneCount} Done | 🔄 ${inProgressCount} In Progress | ⚠️ ${kpis.dueTasks} Due | ⏳ ${kpis.pendingTasks} Pending`,
    `• Target: ${targetText} | Attendance: ${attendanceParts.join(', ')}`,
  ];

  if (
    data.reportMode === 'SALES' ||
    kpis.totalCallsTarget > 0 ||
    kpis.totalSalesTarget > 0 ||
    kpis.totalCalls > 0 ||
    kpis.totalSalesAmount > 0
  ) {
    const callsText = kpis.totalCallsTarget > 0 ? `${kpis.totalCalls}/${kpis.totalCallsTarget}` : `${kpis.totalCalls}`;
    const amtText =
      kpis.totalSalesTarget > 0
        ? `₹${kpis.totalSalesAmount.toLocaleString('en-IN')}/₹${kpis.totalSalesTarget.toLocaleString('en-IN')}`
        : `₹${kpis.totalSalesAmount.toLocaleString('en-IN')}`;
    lines.push(`• Sales: 📞 Calls Reached: ${callsText} | 💰 Amount Received: ${amtText}`);
  }

  lines.push('', '👥 Team Summary:');
  if (data.memberRows.length === 0) {
    lines.push('• No active team members found.');
  } else {
    data.memberRows.forEach((m, idx) => {
      const mDone = (m.completedTasks || 0) + (m.dueCompletedTasks || 0);
      const statusText =
        m.presentDays > 0
          ? `Present (${formatCompactHours(m.workSeconds)})`
          : m.halfDays > 0
            ? `Half Day (${formatCompactHours(m.workSeconds)})`
            : m.workSeconds > 0
              ? `Active (${formatCompactHours(m.workSeconds)})`
              : 'Absent';
      const targetPart =
        m.target > 0 ? ` | Target: ${m.achieved}/${m.target} (${m.scorePct}%)` : '';
      lines.push(
        `${idx + 1}. ${m.name} — ${statusText} | Tasks: ${mDone}/${m.assignedTasks}${targetPart}`
      );
    });
  }

  const pendingOrDueItems: string[] = [];
  for (const kt of data.keyTasks || []) {
    const st = (kt.status || '').toUpperCase();
    if (st.includes('DUE') || st.includes('ASSIGNED') || st.includes('PENDING') || st.includes('PAUSED')) {
      const tag = st.includes('DUE') ? ' (Due)' : '';
      pendingOrDueItems.push(`• ${kt.assignees}: ${kt.title}${tag}`);
      if (pendingOrDueItems.length >= 6) break;
    }
  }
  if (pendingOrDueItems.length === 0 && Array.isArray(data.highlights?.pending)) {
    for (const item of data.highlights.pending.slice(0, 5)) {
      pendingOrDueItems.push(`• ${item}`);
    }
  }

  lines.push('', '⚠️ Pending / Due:');
  if (pendingOrDueItems.length === 0) {
    lines.push('• None — all tasks completed or on track!');
  } else {
    lines.push(...pendingOrDueItems);
  }

  return lines.join('\n');
}
