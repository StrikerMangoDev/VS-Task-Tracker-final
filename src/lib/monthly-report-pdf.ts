import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export type ReportPeriodType = 'weekly' | '15days' | 'monthly' | 'custom';
export type ReportDepartmentMode = 'SOCIAL_MEDIA' | 'SALES' | 'STANDARD';

export interface PdfMemberSummaryRow {
  id: string;
  name: string;
  role: string;
  presentDays: number;
  halfDays: number;
  absentDays: number;
  assignedTasks: number;
  completedTasks: number;
  dueCompletedTasks?: number;
  inProgressTasks?: number;
  pendingTasks: number;
  target: number;
  achieved: number;
  callsTarget: number;
  callsAchieved: number;
  amountTarget: number;
  amountAchieved: number;
  changesCount?: number;
  workSeconds: number;
  scorePct: number;
}

export interface PdfModuleSummaryRow {
  name: string;
  target: number;
  achieved: number;
  pct: number;
  inProgress?: number;
  pending: number;
}

export interface PdfCategoryCard {
  label: string;
  achieved: number;
  target: number;
  subText: string;
  isCurrency?: boolean;
}

export interface PdfMatrixColumn {
  id: string;
  name: string;
  role: string;
}

export interface PdfMatrixRow {
  label: string;
  values: string[];
  teamTotal: string;
  isTotal?: boolean;
}

export interface PdfKeyTaskRow {
  title: string;
  taskType: string;
  timeline: string;
  assignees: string;
  status: string;
  countLabel: string;
  changesCount?: number;
  checklistLines: string[];
  remark: string;
}

export interface PdfReportData {
  departmentName: string;
  reportMode: ReportDepartmentMode;
  periodType: ReportPeriodType;
  periodLabel: string;
  fromDate: string;
  toDate: string;
  generatedAt: string;
  generatedBy: string;
  kpis: {
    totalTasks: number;
    recurringTasks: number;
    customTasks: number;
    completedTasks: number;
    dueCompletedTasks?: number;
    inProgressTasks?: number;
    pendingTasks: number;
    dueTasks: number;
    completionRate: number;
    totalTarget: number;
    totalAchieved: number;
    targetRate: number;
    attendanceRate: number;
    totalCalls: number;
    totalCallsTarget: number;
    totalSalesAmount: number;
    totalSalesTarget: number;
    totalChanges?: number;
  };
  memberRows: PdfMemberSummaryRow[];
  moduleRows: PdfModuleSummaryRow[];
  highlights: {
    completed: string[];
    pending: string[];
    notes: string[];
  };
  categoryCards: PdfCategoryCard[];
  matrix: {
    columns: PdfMatrixColumn[];
    rows: PdfMatrixRow[];
  };
  keyTasks: PdfKeyTaskRow[];
  dailyTaskItems?: PdfKeyTaskRow[];
  attendanceBrief: {
    workingDays: number;
    holidaysCount: number;
    presentCount: number;
    halfDayCount: number;
    absentCount: number;
    totalWorkLabel: string;
  };
  blockers: string[];
  actionNotes: string[];
}

function formatWorkHours(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function formatCompactMoney(amount: number): string {
  if (amount >= 100000) {
    return `Rs.${(amount / 100000).toFixed(2)}L`;
  }
  return `Rs.${amount.toLocaleString('en-IN')}`;
}

function toAsciiSafe(text: string): string {
  return (text || '')
    .replace(/₹/g, 'Rs.')
    .replace(/✓/g, '[Done]')
    .replace(/○/g, '[Pending]')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/•/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function loadLogoDataUrl(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await fetch('/mango-tree-brand-logo.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function drawHeaderBanner(
  doc: jsPDF,
  logoDataUrl: string | null,
  title: string,
  subtitle: string,
  badgeText: string,
  metaRight: string
): number {
  const pageW = doc.internal.pageSize.getWidth();
  const x = 10;
  const y = 8;
  const w = pageW - 20;
  const h = 21;

  // Dark slate-charcoal header card with gold bottom accent
  doc.setFillColor(42, 43, 46);
  doc.roundedRect(x, y, w, h, 3, 3, 'F');
  doc.setFillColor(204, 150, 48);
  doc.rect(x, y + h - 1.2, w, 1.2, 'F');

  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x + 4, y + 3.2, 14, 14, 2, 2, 'F');
    doc.addImage(logoDataUrl, 'PNG', x + 4.8, y + 4, 12.4, 12.4);
  }

  const textStartX = logoDataUrl ? x + 22 : x + 5;
  doc.setTextColor(243, 210, 138);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(toAsciiSafe(subtitle.toUpperCase()), textStartX, y + 7.5);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text(toAsciiSafe(title), textStartX, y + 14.5);

  // Right badge & period meta
  doc.setFillColor(82, 62, 26);
  doc.setDrawColor(204, 150, 48);
  doc.roundedRect(x + w - 58, y + 3.2, 54, 5.2, 1.5, 1.5, 'FD');
  doc.setTextColor(251, 229, 178);
  doc.setFontSize(6.8);
  doc.text(toAsciiSafe(badgeText), x + w - 31, y + 6.8, { align: 'center' });

  doc.setTextColor(229, 231, 235);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(toAsciiSafe(metaRight), x + w - 4, y + 14.8, { align: 'right' });

  return y + h + 5;
}

function drawSectionHeading(doc: jsPDF, label: string, y: number): number {
  doc.setFillColor(204, 150, 48);
  doc.roundedRect(10, y - 3.2, 1.6, 4.2, 0.6, 0.6, 'F');
  doc.setTextColor(42, 43, 46);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text(toAsciiSafe(label.toUpperCase()), 13.5, y);
  return y + 3;
}

function drawFooter(doc: jsPDF, leftText: string, pageNum: number) {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const y = pageH - 7;
  doc.setDrawColor(229, 231, 235);
  doc.line(10, y - 3.5, pageW - 10, y - 3.5);
  doc.setTextColor(107, 114, 128);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.text(toAsciiSafe(leftText), 10, y);
  doc.text(`Page ${pageNum} of 2`, pageW - 10, y, { align: 'right' });
}

function getLastTableFinalY(doc: jsPDF, fallbackY: number): number {
  const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  return docWithTable.lastAutoTable?.finalY ?? fallbackY;
}

export async function buildDepartmentReportPdfDoc(data: PdfReportData): Promise<jsPDF> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const logoDataUrl = await loadLogoDataUrl();
  const pageW = doc.internal.pageSize.getWidth();
  const contentW = pageW - 20;

  // ==================== PAGE 1: SUMMARY ====================
  let curY = drawHeaderBanner(
    doc,
    logoDataUrl,
    `${data.periodLabel} Team Report - ${data.departmentName}`,
    'Mango Tree Technology | Daily Work Portal',
    'PAGE 1 : EXECUTIVE SUMMARY',
    `${data.fromDate} to ${data.toDate} | By ${data.generatedBy}`
  );

  // 4 KPI Cards
  curY = drawSectionHeading(doc, `${data.periodLabel} Performance Snapshot`, curY + 1);
  const kpiGap = 3.5;
  const kpiW = (contentW - kpiGap * 3) / 4;
  const kpiH = 18.5;

  const isSales = data.reportMode === 'SALES';
  const kpiCards = isSales
    ? [
        {
          label: 'TOTAL CALLING CALLS',
          val: `${data.kpis.totalCalls.toLocaleString('en-IN')}`,
          sub: `Target: ${data.kpis.totalCallsTarget.toLocaleString('en-IN')}`,
          topColor: [204, 150, 48] as [number, number, number],
          bgColor: [250, 250, 250] as [number, number, number],
        },
        {
          label: 'SALES REVENUE',
          val: formatCompactMoney(data.kpis.totalSalesAmount),
          sub: `Target: ${formatCompactMoney(data.kpis.totalSalesTarget)}`,
          topColor: [22, 163, 74] as [number, number, number],
          bgColor: [243, 250, 246] as [number, number, number],
        },
        {
          label: 'TASKS COMPLETED',
          val: `${data.kpis.completedTasks} / ${data.kpis.totalTasks}`,
          sub: `${data.kpis.dueCompletedTasks ?? 0} Due Complete | ${data.kpis.inProgressTasks ?? 0} InProg | ${data.kpis.pendingTasks} Pend`,
          topColor: [217, 119, 6] as [number, number, number],
          bgColor: [255, 250, 240] as [number, number, number],
        },
        {
          label: 'ATTENDANCE & TARGET',
          val: `${data.kpis.attendanceRate}%`,
          sub: `Target Met: ${data.kpis.targetRate}%`,
          topColor: [37, 99, 235] as [number, number, number],
          bgColor: [244, 248, 255] as [number, number, number],
        },
      ]
    : [
        {
          label: 'TOTAL PLANNED TASKS',
          val: `${data.kpis.totalTasks}`,
          sub: `${data.kpis.recurringTasks} Recurring | ${data.kpis.customTasks} Custom`,
          topColor: [204, 150, 48] as [number, number, number],
          bgColor: [250, 250, 250] as [number, number, number],
        },
        {
          label: 'COMPLETED & VERIFIED',
          val: `${data.kpis.completedTasks}`,
          sub: `${data.kpis.completionRate}% Done | ${data.kpis.dueCompletedTasks ?? 0} Due Complete`,
          topColor: [22, 163, 74] as [number, number, number],
          bgColor: [243, 250, 246] as [number, number, number],
        },
        {
          label: 'IN PROGRESS / PENDING',
          val: `${data.kpis.inProgressTasks ?? 0} / ${data.kpis.pendingTasks}`,
          sub: `${data.kpis.inProgressTasks ?? 0} In Progress | ${data.kpis.pendingTasks} Pending | ${data.kpis.dueTasks} Due`,
          topColor: [217, 119, 6] as [number, number, number],
          bgColor: [255, 250, 240] as [number, number, number],
        },
        {
          label: 'TARGET & ATTENDANCE',
          val: `${data.kpis.targetRate}%`,
          sub:
            data.reportMode === 'SOCIAL_MEDIA'
              ? `${data.kpis.totalAchieved}/${data.kpis.totalTarget} Output | Changes: ${data.kpis.totalChanges ?? 0}`
              : `${data.kpis.totalAchieved}/${data.kpis.totalTarget} Output | ${data.kpis.attendanceRate}% Present`,
          topColor: [37, 99, 235] as [number, number, number],
          bgColor: [244, 248, 255] as [number, number, number],
        },
      ];

  kpiCards.forEach((c, idx) => {
    const cx = 10 + idx * (kpiW + kpiGap);
    doc.setFillColor(...c.bgColor);
    doc.setDrawColor(229, 231, 235);
    doc.roundedRect(cx, curY, kpiW, kpiH, 2, 2, 'FD');
    doc.setFillColor(...c.topColor);
    doc.rect(cx, curY, kpiW, 1.3, 'F');

    doc.setTextColor(107, 114, 128);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.text(toAsciiSafe(c.label), cx + 3, curY + 5);

    doc.setTextColor(17, 24, 39);
    doc.setFontSize(12.5);
    doc.text(toAsciiSafe(c.val), cx + 3, curY + 11.8);

    doc.setTextColor(75, 85, 99);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.text(toAsciiSafe(c.sub).slice(0, 42), cx + 3, curY + 16);
  });

  curY += kpiH + 6;

  // Team-Wise Summary Table
  curY = drawSectionHeading(doc, 'Team-Wise Summary', curY);
  const isSocial = data.reportMode === 'SOCIAL_MEDIA';
  const memberHead = isSales
    ? [['Member', 'Role', 'P/HD/AB', 'Done (Due)', 'InProg / Pend', 'Calls (Ach/Tgt)', 'Sales Amt', 'Work Hrs', 'Score']]
    : isSocial
      ? [['Team Member', 'Role', 'P/HD/AB', 'Asg', 'Done (Due)', 'In Prog', 'Pend', 'Output', 'Changes', 'Work Hrs', 'Score']]
      : [['Team Member', 'Role', 'P/HD/AB', 'Asg', 'Done (Due)', 'In Progress', 'Pending', 'Output', 'Work Hrs', 'Score']];

  const memberBody = data.memberRows.slice(0, 10).map((m) => {
    const dueComp = m.dueCompletedTasks ?? 0;
    const doneLabel = dueComp > 0 ? `${m.completedTasks} (${dueComp} Due)` : `${m.completedTasks}`;
    const inProg = m.inProgressTasks ?? 0;
    return isSales
      ? [
          toAsciiSafe(m.name),
          toAsciiSafe(m.role),
          `${m.presentDays}/${m.halfDays}/${m.absentDays}`,
          `${doneLabel}/${m.assignedTasks}`,
          `${inProg} / ${m.pendingTasks}`,
          `${m.callsAchieved}/${m.callsTarget}`,
          `${formatCompactMoney(m.amountAchieved)}`,
          formatWorkHours(m.workSeconds),
          `${m.scorePct}%`,
        ]
      : isSocial
        ? [
            toAsciiSafe(m.name),
            toAsciiSafe(m.role),
            `${m.presentDays}/${m.halfDays}/${m.absentDays}`,
            `${m.assignedTasks}`,
            doneLabel,
            `${inProg}`,
            `${m.pendingTasks}`,
            `${m.achieved}/${m.target}`,
            `${m.changesCount ?? 0}`,
            formatWorkHours(m.workSeconds),
            `${m.scorePct}%`,
          ]
        : [
            toAsciiSafe(m.name),
            toAsciiSafe(m.role),
            `${m.presentDays}/${m.halfDays}/${m.absentDays}`,
            `${m.assignedTasks}`,
            doneLabel,
            `${inProg}`,
            `${m.pendingTasks}`,
            `${m.achieved}/${m.target}`,
            formatWorkHours(m.workSeconds),
            `${m.scorePct}%`,
          ];
  });

  if (memberBody.length === 0) {
    memberBody.push(
      isSales
        ? ['No member activity in range', '-', '0/0/0', '0/0', '0 / 0', '0/0', 'Rs.0', '0h 00m', '0%']
        : isSocial
          ? ['No member activity in range', '-', '0/0/0', '0', '0', '0', '0', '0/0', '0', '0h 00m', '0%']
          : ['No member activity in range', '-', '0/0/0', '0', '0', '0', '0', '0/0', '0h 00m', '0%']
    );
  }

  autoTable(doc, {
    startY: curY,
    head: memberHead,
    body: memberBody,
    margin: { left: 10, right: 10 },
    theme: 'grid',
    styles: { fontSize: 6.9, cellPadding: 1.5, textColor: [31, 41, 55], lineColor: [229, 231, 235] },
    headStyles: { fillColor: [243, 239, 230], textColor: [63, 47, 18], fontStyle: 'bold', fontSize: 6.7 },
    alternateRowStyles: { fillColor: [252, 252, 253] },
  });

  curY = getLastTableFinalY(doc, curY + 25) + 5;

  // Module Performance Overview (up to 3 modules cleanly)
  if (data.moduleRows.length > 0 && curY < 210) {
    curY = drawSectionHeading(doc, 'Module Performance Overview', curY);
    for (const mod of data.moduleRows.slice(0, 3)) {
      if (curY > 218) break;
      doc.setFillColor(250, 248, 244);
      doc.setDrawColor(229, 231, 235);
      doc.roundedRect(10, curY, contentW, 10.5, 2, 2, 'FD');

      doc.setTextColor(17, 24, 39);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(toAsciiSafe(mod.name), 13, curY + 4.3);

      doc.setTextColor(107, 114, 128);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      doc.text(`Target: ${mod.target} | Achieved: ${mod.achieved} | In Progress: ${mod.inProgress ?? 0} | Pending: ${mod.pending}`, 13, curY + 8.3);

      doc.setTextColor(mod.pct >= 80 ? 22 : 180, mod.pct >= 80 ? 101 : 83, mod.pct >= 80 ? 52 : 9);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text(`${mod.pct}% Achieved`, pageW - 13, curY + 4.3, { align: 'right' });

      const barW = 40;
      const barX = pageW - 13 - barW;
      doc.setFillColor(229, 231, 235);
      doc.roundedRect(barX, curY + 6.2, barW, 2.2, 1, 1, 'F');
      doc.setFillColor(mod.pct >= 80 ? 22 : 217, mod.pct >= 80 ? 163 : 119, mod.pct >= 80 ? 74 : 6);
      doc.roundedRect(barX, curY + 6.2, Math.max(1.5, (barW * Math.min(100, mod.pct)) / 100), 2.2, 1, 1, 'F');

      curY += 12;
    }
    curY += 2;
  }

  // 3-Column Highlights on remaining Page 1 space
  const remainingH = Math.max(28, 280 - curY);
  if (remainingH >= 28) {
    curY = drawSectionHeading(doc, 'Department Summary Highlights', curY);
    const boxGap = 3.5;
    const boxW = (contentW - boxGap * 2) / 3;
    const boxH = Math.min(48, Math.max(28, 281 - curY));

    const boxes = [
      {
        title: 'Key Completed Work',
        items: data.highlights.completed.length > 0 ? data.highlights.completed : ['No completed work in selected range.'],
        bg: [240, 253, 244] as [number, number, number],
        border: [187, 247, 208] as [number, number, number],
        titleCol: [22, 101, 52] as [number, number, number],
      },
      {
        title: 'In Progress / Pending',
        items: data.highlights.pending.length > 0 ? data.highlights.pending : ['No in-progress or pending tasks in selected range.'],
        bg: [255, 251, 235] as [number, number, number],
        border: [253, 230, 138] as [number, number, number],
        titleCol: [146, 64, 14] as [number, number, number],
      },
      {
        title: 'Important Notes',
        items: data.highlights.notes.length > 0 ? data.highlights.notes : ['All team records tracked cleanly.'],
        bg: [255, 241, 242] as [number, number, number],
        border: [254, 205, 211] as [number, number, number],
        titleCol: [159, 18, 57] as [number, number, number],
      },
    ];

    boxes.forEach((b, idx) => {
      const bx = 10 + idx * (boxW + boxGap);
      doc.setFillColor(...b.bg);
      doc.setDrawColor(...b.border);
      doc.roundedRect(bx, curY, boxW, boxH, 2.2, 2.2, 'FD');

      doc.setTextColor(...b.titleCol);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(toAsciiSafe(b.title), bx + 3, curY + 5);

      doc.setTextColor(55, 65, 81);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.9);
      let lineY = curY + 9.5;
      for (const item of b.items.slice(0, 4)) {
        if (lineY > curY + boxH - 3) break;
        const wrapped = doc.splitTextToSize(`- ${toAsciiSafe(item)}`, boxW - 6) as string[];
        for (const wLine of wrapped.slice(0, 2)) {
          if (lineY > curY + boxH - 2.5) break;
          doc.text(wLine, bx + 3, lineY);
          lineY += 3.3;
        }
        lineY += 0.8;
      }
    });
  }

  drawFooter(doc, `Mango Tree Technology | ${data.departmentName} (${data.periodLabel} Summary)`, 1);

  // ==================== PAGE 2: BRIEF BREAKDOWN ====================
  doc.addPage();
  let p2Y = drawHeaderBanner(
    doc,
    logoDataUrl,
    `${data.departmentName} - Task Counts & Detailed Brief`,
    `${data.periodLabel} Report | Page 2 Breakdown`,
    'PAGE 2 : BRIEF BREAKDOWN',
    `${data.fromDate} to ${data.toDate}`
  );

  // 1. Category / Deliverable Count Cards (Video / Creative / Calling / Task Type)
  const catHeading =
    data.reportMode === 'SOCIAL_MEDIA'
      ? 'Deliverable Output Counts (Video / Creative / Ads)'
      : data.reportMode === 'SALES'
        ? 'Calling & Conversion Output Summary'
        : 'Task Count Breakdown by Task Type';
  p2Y = drawSectionHeading(doc, catHeading, p2Y + 1);

  const cards = data.categoryCards.slice(0, 6);
  if (cards.length > 0) {
    const cCount = cards.length;
    const cGap = 2.5;
    const cW = (contentW - cGap * (cCount - 1)) / cCount;
    const cH = 16;

    cards.forEach((c, idx) => {
      const cx = 10 + idx * (cW + cGap);
      doc.setFillColor(252, 250, 245);
      doc.setDrawColor(229, 231, 235);
      doc.roundedRect(cx, p2Y, cW, cH, 2, 2, 'FD');
      doc.setFillColor(204, 150, 48);
      doc.rect(cx, p2Y + cH - 1, cW, 1, 'F');

      doc.setTextColor(107, 114, 128);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.1);
      doc.text(toAsciiSafe(c.label).toUpperCase().slice(0, 18), cx + cW / 2, p2Y + 4.3, { align: 'center' });

      const mainVal = c.isCurrency
        ? `${formatCompactMoney(c.achieved)}/${formatCompactMoney(c.target)}`
        : `${c.achieved}/${c.target}`;
      doc.setTextColor(17, 24, 39);
      doc.setFontSize(9.5);
      doc.text(toAsciiSafe(mainVal), cx + cW / 2, p2Y + 9.8, { align: 'center' });

      doc.setTextColor(22, 101, 52);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.text(toAsciiSafe(c.subText).slice(0, 20), cx + cW / 2, p2Y + 13.6, { align: 'center' });
    });

    p2Y += cH + 5;
  }

  // 2. Transposed Matrix: Task Types (Rows) x Team Members (Columns)
  p2Y = drawSectionHeading(doc, 'Member-Wise Task / Output Count Matrix (Task Type vs Members)', p2Y);
  const matrixCols = data.matrix.columns;
  const matrixHead = [
    [
      'Task Type / Deliverable',
      ...matrixCols.map((c) => toAsciiSafe(c.name)),
      'Team Total',
    ],
  ];
  const matrixBody = data.matrix.rows.slice(0, 8).map((r) => [
    toAsciiSafe(r.label),
    ...r.values.map((v) => toAsciiSafe(v)),
    toAsciiSafe(r.teamTotal),
  ]);
  if (matrixBody.length === 0) {
    matrixBody.push(['No task types logged', ...matrixCols.map(() => '-'), '0 / 0']);
  }

  autoTable(doc, {
    startY: p2Y,
    head: matrixHead,
    body: matrixBody,
    margin: { left: 10, right: 10 },
    theme: 'grid',
    styles: { fontSize: 7.2, cellPadding: 1.7, textColor: [31, 41, 55], halign: 'center', lineColor: [229, 231, 235] },
    columnStyles: { 0: { halign: 'left', fontStyle: 'bold' } },
    headStyles: { fillColor: [243, 239, 230], textColor: [63, 47, 18], fontStyle: 'bold', fontSize: 7 },
    didParseCell: (hookData) => {
      const rowMeta = data.matrix.rows[hookData.row.index];
      if (hookData.section === 'body' && rowMeta?.isTotal) {
        hookData.cell.styles.fillColor = [243, 239, 230];
        hookData.cell.styles.fontStyle = 'bold';
      }
    },
  });

  p2Y = getLastTableFinalY(doc, p2Y + 25) + 5;

  // 3. Key Tasks, Shared Checklists & Remarks Brief
  if (p2Y < 228) {
    p2Y = drawSectionHeading(doc, 'Key Tasks, Shared Checklists (Who Ticked) & Remarks Brief', p2Y);
    const keyTaskRows = data.keyTasks.slice(0, 5).map((kt) =>
      isSocial
        ? [
            `${toAsciiSafe(kt.title)}\n(${toAsciiSafe(kt.taskType)})`,
            toAsciiSafe(kt.timeline),
            toAsciiSafe(kt.assignees),
            toAsciiSafe(kt.status),
            toAsciiSafe(kt.countLabel),
            String(kt.changesCount ?? 0),
            kt.checklistLines.length > 0
              ? kt.checklistLines.slice(0, 3).map((l) => toAsciiSafe(l)).join('\n')
              : 'No checklist',
            toAsciiSafe(kt.remark || '-').slice(0, 60),
          ]
        : [
            `${toAsciiSafe(kt.title)}\n(${toAsciiSafe(kt.taskType)})`,
            toAsciiSafe(kt.timeline),
            toAsciiSafe(kt.assignees),
            toAsciiSafe(kt.status),
            toAsciiSafe(kt.countLabel),
            kt.checklistLines.length > 0
              ? kt.checklistLines.slice(0, 3).map((l) => toAsciiSafe(l)).join('\n')
              : 'No checklist',
            toAsciiSafe(kt.remark || '-').slice(0, 60),
          ]
    );

    if (keyTaskRows.length === 0) {
      keyTaskRows.push(
        isSocial
          ? ['No tasks recorded in period', '-', '-', '-', '0/0', '0', '-', '-']
          : ['No tasks recorded in period', '-', '-', '-', '0/0', '-', '-']
      );
    }

    autoTable(doc, {
      startY: p2Y,
      head: isSocial
        ? [['Task & Type', 'Timeline', 'Assigned To', 'Status', 'Count', 'Changes', 'Checklist & Who Ticked', 'Remark']]
        : [['Task & Type', 'Timeline', 'Assigned To', 'Status', 'Count', 'Checklist & Who Ticked', 'Remark']],
      body: keyTaskRows,
      margin: { left: 10, right: 10 },
      theme: 'grid',
      styles: { fontSize: 6.7, cellPadding: 1.6, textColor: [31, 41, 55], overflow: 'linebreak', lineColor: [229, 231, 235] },
      headStyles: { fillColor: [243, 239, 230], textColor: [63, 47, 18], fontStyle: 'bold', fontSize: 6.8 },
      columnStyles: {
        0: { cellWidth: 36 },
        1: { cellWidth: 16 },
        2: { cellWidth: 25 },
        3: { cellWidth: 19 },
        4: { cellWidth: 18, halign: 'center' },
        5: { cellWidth: 46 },
        6: { cellWidth: 30 },
      },
    });

    p2Y = getLastTableFinalY(doc, p2Y + 30) + 4;
  }

  // 4. Bottom 2 Brief Boxes (Attendance 6.5h Rule + Blockers/Next Focus)
  const bottomBoxH = Math.min(34, Math.max(22, 281 - p2Y));
  if (bottomBoxH >= 20) {
    const bGap = 4;
    const bW = (contentW - bGap) / 2;
    const leftItems = [
      `Present: ${data.attendanceBrief.presentCount} | Half Day (<6.5h): ${data.attendanceBrief.halfDayCount} | Absent: ${data.attendanceBrief.absentCount}`,
      `Working Days: ${data.attendanceBrief.workingDays} | Off/Holidays: ${data.attendanceBrief.holidaysCount}`,
      `Total Logged Work Time: ${data.attendanceBrief.totalWorkLabel}`,
    ];
    const rightItems = [
      ...(data.blockers.length > 0 ? data.blockers.slice(0, 2) : ['No active blockers reported in this range.']),
      ...(data.actionNotes.length > 0 ? data.actionNotes.slice(0, 2) : []),
    ];

    const panels = [
      { title: 'Attendance & Working Hours Brief (6.5h Rule)', items: leftItems },
      { title: 'Blockers & Next Steps Brief', items: rightItems },
    ];

    panels.forEach((p, idx) => {
      const px = 10 + idx * (bW + bGap);
      doc.setFillColor(250, 250, 250);
      doc.setDrawColor(229, 231, 235);
      doc.roundedRect(px, p2Y, bW, bottomBoxH, 2, 2, 'FD');

      doc.setTextColor(42, 43, 46);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text(toAsciiSafe(p.title), px + 3, p2Y + 4.8);
      doc.setDrawColor(229, 231, 235);
      doc.line(px + 3, p2Y + 6.3, px + bW - 3, p2Y + 6.3);

      doc.setTextColor(55, 65, 81);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      let iy = p2Y + 10.2;
      for (const item of p.items.slice(0, 3)) {
        if (iy > p2Y + bottomBoxH - 2) break;
        const lines = doc.splitTextToSize(`- ${toAsciiSafe(item)}`, bW - 6) as string[];
        for (const line of lines.slice(0, 2)) {
          if (iy > p2Y + bottomBoxH - 2) break;
          doc.text(line, px + 3, iy);
          iy += 3.3;
        }
        iy += 0.6;
      }
    });
  }

  drawFooter(doc, `Mango Tree Technology | ${data.departmentName} (${data.periodLabel} Brief)`, 2);
  return doc;
}

export async function downloadDepartmentReportPdf(data: PdfReportData): Promise<void> {
  const doc = await buildDepartmentReportPdfDoc(data);
  const safeDept = data.departmentName.replace(/[^A-Za-z0-9]+/g, '_');
  const safePeriod = data.periodLabel.replace(/[^A-Za-z0-9]+/g, '_');
  doc.save(`${safeDept}_${safePeriod}_Report_${data.fromDate}_to_${data.toDate}.pdf`);
}
