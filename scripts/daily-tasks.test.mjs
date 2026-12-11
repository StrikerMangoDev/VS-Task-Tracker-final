import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildFreshRecurringOccurrenceDescription,
  isDateScheduledForRecurringTask,
} from '../src/lib/daily-tasks-helpers.ts';
import { encodeChecklistIntoDesc, parseChecklistFromDesc } from '../src/lib/task-checklist.ts';

test('resets achieved calls, amounts, remarks, and checklist items on new occurrence without losing config', () => {
  const prevDesc = encodeChecklistIntoDesc(
    'TYPE:Calling | NAME:Outbound Calls | START_DATE:2026-12-11T04:30:00.000Z | TIMELINE:DAILY | TARGET:200 | MODULE:mod-1 | CHANNEL:call | ACHIEVED:200 | ACHIEVED_CALL:200 | ACHIEVED_AMOUNT:55000 | IS_ACHIEVED_SAVED:true | REMARK:All done | OCCURRENCE_DATE:2026-12-11',
    [{ id: 'c1', text: 'Call leads', completed: true, completedById: 'u1', completedByName: 'Sam' }]
  );

  const nextDesc = buildFreshRecurringOccurrenceDescription(prevDesc, {
    seriesRootId: 'task-root-1',
    seriesStartDateStr: '2026-12-11',
    occurrenceDateStr: '2026-12-12',
    startDateIso: '2026-12-12T04:30:00.000Z',
    checklistCodec: {
      parse: parseChecklistFromDesc,
      encode: encodeChecklistIntoDesc,
    },
  });

  assert.match(nextDesc, /TARGET:200/);
  assert.match(nextDesc, /CHANNEL:call/);
  assert.match(nextDesc, /RECURRING_PARENT:task-root-1/);
  assert.match(nextDesc, /SERIES_START_DATE:2026-12-11/);
  assert.match(nextDesc, /OCCURRENCE_DATE:2026-12-12/);
  assert.doesNotMatch(nextDesc, /ACHIEVED:/);
  assert.doesNotMatch(nextDesc, /ACHIEVED_CALL:/);
  assert.doesNotMatch(nextDesc, /ACHIEVED_AMOUNT:/);
  assert.doesNotMatch(nextDesc, /IS_ACHIEVED_SAVED/);
  assert.doesNotMatch(nextDesc, /REMARK:/);

  const nextChecklist = parseChecklistFromDesc(nextDesc);
  assert.equal(nextChecklist.length, 1);
  assert.equal(nextChecklist[0].completed, false);
  assert.equal(nextChecklist[0].completedById, undefined);
});

test('checks DAILY, WEEKLY, and MONTHLY schedule rules accurately in IST', () => {
  // 2026-12-12 is Saturday, 2026-12-13 is Sunday, 2026-12-14 is Monday
  assert.equal(isDateScheduledForRecurringTask({ frequency: 'DAILY', description: null }, '2026-12-12'), true);
  assert.equal(isDateScheduledForRecurringTask({ frequency: 'DAILY', description: null }, '2026-12-13'), false);

  const weekly = { frequency: 'WEEKLY', description: 'WEEK_DAYS:MON,WED,FRI' };
  assert.equal(isDateScheduledForRecurringTask(weekly, '2026-12-14'), true);
  assert.equal(isDateScheduledForRecurringTask(weekly, '2026-12-12'), false);

  const monthly = { frequency: 'MONTHLY', description: 'MONTH_START_DAY:10 | MONTH_END_DAY:15' };
  assert.equal(isDateScheduledForRecurringTask(monthly, '2026-12-12'), true);
  assert.equal(isDateScheduledForRecurringTask(monthly, '2026-12-16'), false);
});
