import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isMeetingBreakType,
  sumNonWorkingBreakSeconds,
  sumMeetingBreakSeconds,
  sanitizeBreaksForDate,
} from '../src/lib/date/ist.ts';
import { extractMeetingMomEntries } from '../src/lib/meeting-moms.ts';

test('isMeetingBreakType detects Meeting breaks regardless of case or flag', () => {
  assert.equal(isMeetingBreakType('Meeting'), true);
  assert.equal(isMeetingBreakType('meeting'), true);
  assert.equal(isMeetingBreakType('  Meeting  '), true);
  assert.equal(isMeetingBreakType('Custom Sync', true), true);
  assert.equal(isMeetingBreakType('Lunch Break'), false);
  assert.equal(isMeetingBreakType('Short Break'), false);
  assert.equal(isMeetingBreakType('Tea Break'), false);
  assert.equal(isMeetingBreakType('Auto Break'), false);
  assert.equal(isMeetingBreakType(null), false);
});

test('sumNonWorkingBreakSeconds excludes Meeting duration so Meeting counts in working hours', () => {
  const breaks = [
    { type: 'Lunch Break', durationSeconds: 1800 },
    { type: 'Short Break', durationSeconds: 600 },
    { type: 'Tea Break', durationSeconds: 600 },
    { type: 'Meeting', durationSeconds: 3600, countsAsWorkingTime: true, mom: 'Sprint sync' },
    { type: 'Auto Break', durationSeconds: 120 },
  ];

  // Only Lunch (1800) + Short (600) + Tea (600) + Auto (120) = 3120s should be deducted
  assert.equal(sumNonWorkingBreakSeconds(breaks), 3120);
  // Meeting seconds tracked separately = 3600s
  assert.equal(sumMeetingBreakSeconds(breaks), 3600);
});

test('sanitizeBreaksForDate preserves same-IST-day breaks with MOM metadata and drops stale breaks', () => {
  const istStart = Date.parse('2026-12-12T06:00:00.000Z'); // 11:30 AM IST on 2026-12-12
  const prevDayStart = Date.parse('2026-12-11T10:00:00.000Z'); // 3:30 PM IST on 2026-12-11

  const filtered = sanitizeBreaksForDate(
    [
      { type: 'Meeting', startTime: istStart, durationSeconds: 900, mom: 'Reviewed OKRs', countsAsWorkingTime: true },
      { type: 'Tea Break', startTime: prevDayStart, durationSeconds: 600 },
    ],
    '2026-12-12'
  );

  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].type, 'Meeting');
  assert.equal(filtered[0].mom, 'Reviewed OKRs');
  assert.equal(sumNonWorkingBreakSeconds(filtered), 0);
});

test('extractMeetingMomEntries extracts only Meeting breaks with MOM sorted newest first', () => {
  const olderMs = Date.parse('2026-12-11T05:30:00.000Z'); // 11:00 AM IST Dec 11
  const newerMs = Date.parse('2026-12-12T06:00:00.000Z'); // 11:30 AM IST Dec 12

  const result = extractMeetingMomEntries([
    {
      id: 'att-1',
      date: '2026-12-11',
      breaks: [
        { type: 'Lunch Break', startTime: olderMs, durationSeconds: 1800 },
        { type: 'Meeting', startTime: olderMs + 3600_000, endTime: olderMs + 5400_000, durationSeconds: 1800, mom: 'Client onboarding sync', countsAsWorkingTime: true },
        { type: 'Meeting', startTime: olderMs + 7200_000, durationSeconds: 300 }, // no MOM
      ],
      user: {
        id: 'u-1',
        name: 'Asha',
        email: 'asha@mangotreetechnology.com',
        departmentId: 'd-sales',
        role: { name: 'USER' },
        department: { id: 'd-sales', name: 'Sales', parentId: null, parent: null },
        manager: { id: 'u-mgr', name: 'Rohan', email: 'rohan@mangotreetechnology.com' },
      },
    },
    {
      id: 'att-2',
      date: '2026-12-12',
      breaks: [
        { type: 'Meeting', startTime: newerMs, endTime: newerMs + 900_000, durationSeconds: 900, mom: 'Sprint planning & blockers' },
      ],
      user: {
        id: 'u-2',
        name: 'Vikram',
        email: 'vikram@mangotreetechnology.com',
        departmentId: 'd-seo',
        role: { name: 'DEPARTMENT_MANAGER' },
        department: { id: 'd-seo', name: 'SEO', parentId: null, parent: null },
        manager: null,
      },
    },
  ], { isMeetingBreakType, sanitizeBreaksForDate });

  assert.equal(result.length, 2);
  assert.equal(result[0].userName, 'Vikram');
  assert.equal(result[0].mom, 'Sprint planning & blockers');
  assert.equal(result[0].durationSeconds, 900);
  assert.equal(result[1].userName, 'Asha');
  assert.equal(result[1].managerName, 'Rohan');
  assert.equal(result[1].departmentName, 'Sales');
});
