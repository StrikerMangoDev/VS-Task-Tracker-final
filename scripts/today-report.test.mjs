import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTodayShortReportText } from '../src/lib/today-report-text.ts';

test('buildTodayShortReportText produces compact daily summary with sales and pending items', () => {
  const sample = {
    departmentName: 'Sales',
    reportMode: 'SALES',
    periodType: 'custom',
    periodLabel: 'Custom',
    fromDate: '2026-12-14',
    toDate: '2026-12-14',
    generatedAt: '2026-12-14',
    generatedBy: 'Data Analyst',
    kpis: {
      totalTasks: 5,
      recurringTasks: 2,
      customTasks: 3,
      completedTasks: 3,
      dueCompletedTasks: 0,
      inProgressTasks: 1,
      pendingTasks: 0,
      dueTasks: 1,
      completionRate: 60,
      totalTarget: 200,
      totalAchieved: 150,
      targetRate: 75,
      attendanceRate: 100,
      totalCalls: 150,
      totalCallsTarget: 200,
      totalSalesAmount: 55000,
      totalSalesTarget: 80000,
    },
    memberRows: [
      {
        id: 'u1',
        name: 'Rohit Sharma',
        role: 'USER',
        presentDays: 1,
        halfDays: 0,
        absentDays: 0,
        assignedTasks: 3,
        completedTasks: 2,
        dueCompletedTasks: 0,
        inProgressTasks: 1,
        pendingTasks: 0,
        target: 100,
        achieved: 90,
        callsTarget: 100,
        callsAchieved: 90,
        amountTarget: 40000,
        amountAchieved: 35000,
        workSeconds: 24300, // 06h 45m
        scorePct: 90,
      },
    ],
    moduleRows: [],
    highlights: { completed: [], pending: [], notes: [] },
    categoryCards: [],
    matrix: { columns: [], rows: [] },
    keyTasks: [
      {
        title: 'Client Follow-ups',
        taskType: 'Calling',
        timeline: 'DAILY',
        assignees: 'Rohit Sharma',
        status: 'DUE',
        countLabel: '60 / 100',
        checklistLines: [],
        remark: '-',
      },
    ],
    attendanceBrief: {
      workingDays: 1,
      holidaysCount: 0,
      presentCount: 1,
      halfDayCount: 0,
      absentCount: 0,
      totalWorkLabel: '06h 45m',
    },
    blockers: [],
    actionNotes: [],
  };

  const out = buildTodayShortReportText(sample);
  assert.match(out, /📊 Sales — Daily Report \(14 Dec 2026\)/);
  assert.match(out, /Tasks: 5 Total \| ✅ 3 Done \| 🔄 1 In Progress \| ⚠️ 1 Due \| ⏳ 0 Pending/);
  assert.match(out, /Target: 150 \/ 200 \(75%\) \| Attendance: 1\/1 Present/);
  assert.match(out, /Calls: 150\/200 \| 💰 Sales: ₹55,000\/₹80,000/);
  assert.match(out, /1\. Rohit Sharma — Present \(06h 45m\) \| Tasks: 2\/3 \| Target: 90\/100 \(90%\)/);
  assert.match(out, /• Rohit Sharma: Client Follow-ups \(Due\)/);
});
