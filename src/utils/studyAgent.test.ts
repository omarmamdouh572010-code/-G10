import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSyncPreview,
  computeBufferDateRange,
  computeBufferDays,
  computeReplanCandidates,
  computeTaskStatusSummary,
  enforceReplanOverdueGuard,
  ensureCompleteCurriculumCoverage,
  formatArabicDayLabel,
  formatCleanTaskTitle,
  formatDurationAr,
  formatTaskCountAr,
  groupItemsByDay,
  isValidIsoDate,
  parseAndValidateAgentOutput,
  STEM_G10_CURRICULUM,
  validateManualTaskInput,
  type StudyTaskRecord,
} from './studyAgent.ts';

const SAMPLE_VALID_RESPONSE = JSON.stringify({
  plan_meta: {
    uid: 'uid_student_1',
    target_date: '2027-01-01',
    daily_hours: 3,
    buffer_days: 18,
    assumptions: ['لم تُسجَّل درجة سابقة في مادة Geology فتم البدء بـ ES.1.01'],
  },
  task_updates: [
    {
      id: 'ph_1_01_d1',
      action: 'create',
      title: 'Day 1 Learn: Measurements, Errors & Dimensions (PH.1.01)',
      subject: 'Physics',
      lo: 'PH.1.01',
      due_date: '2026-12-20',
      duration_min: 45,
      priority: 'high',
      reason: 'بداية دورة التكرار المتباعد لفيزياء G10 — اليوم الأول (Learn)',
    },
    {
      id: 'ch_1_02_d3',
      action: 'update',
      title: 'Day 3 Recall: Atomic Structure & Radiation (CH.1.02)',
      subject: 'Chemistry',
      lo: 'CH.1.02',
      due_date: '2026-12-22',
      duration_min: 40,
      priority: 'medium',
      reason: 'استرجاع نشط بعد 3 أيام من مذاكرة Zumdahl Ch.2',
    },
  ],
  checkpoints: [
    {
      lo: 'PH.1.01',
      quiz_target_pct: 85,
      recommended_format: 'Midterm Past-Exam MCQ (15 Questions)',
    },
  ],
  summary_ar: 'تم إعداد خطة مذاكرة متوازنة تعتمد على نواتج التعلم والتكرار المتباعد مع 18 يوم احتياطي للمراجعة النهائية.',
});

describe('STEM G10 Study Agent Pure Logic & Contract Validator', () => {
  it('covers all core STEM G10 subjects including Physics 7 LOs', () => {
    const physics = STEM_G10_CURRICULUM.find((s) => s.id === 'physics');
    assert.ok(physics);
    assert.equal(physics.los.length, 7);

    const requiredIds = [
      'physics',
      'chemistry',
      'biology',
      'geology',
      'math',
      'mechanics',
      'cs',
      'capstone',
      'arabic',
      'english',
      'german',
      'french',
    ];
    for (const id of requiredIds) {
      assert.ok(
        STEM_G10_CURRICULUM.some((s) => s.id === id),
        `Missing required curriculum subject: ${id}`,
      );
    }
  });

  it('validates ISO dates strictly and computes 15-20% revision buffer days', () => {
    assert.equal(isValidIsoDate('2027-01-01'), true);
    assert.equal(isValidIsoDate('2026-02-30'), false);
    assert.equal(isValidIsoDate('2027/01/01'), false);

    // 100 days -> 17.5% = 18 buffer days (within 15-20%)
    const buffer = computeBufferDays('2026-09-23', '2027-01-01');
    assert.ok(buffer >= 15 && buffer <= 20, `Expected 15-20 buffer days, got ${buffer}`);
  });

  it('parses valid strict JSON output and extracts markdown-fenced JSON safely', () => {
    const res1 = parseAndValidateAgentOutput(SAMPLE_VALID_RESPONSE, 'uid_student_1');
    assert.equal(res1.ok, true);
    if (res1.ok) {
      assert.equal(res1.data.plan_meta.uid, 'uid_student_1');
      assert.equal(res1.data.plan_meta.target_date, '2027-01-01');
      assert.equal(res1.data.task_updates.length, 2);
      assert.equal(res1.data.checkpoints[0].quiz_target_pct, 85);
    }

    const fenced = '```json\n' + SAMPLE_VALID_RESPONSE + '\n```';
    const res2 = parseAndValidateAgentOutput(fenced, 'uid_student_1');
    assert.equal(res2.ok, true);
  });

  it('returns clear Arabic error banner text on malformed or incomplete JSON output', () => {
    const malformed = parseAndValidateAgentOutput('{ broken json !!!', 'uid_1');
    assert.equal(malformed.ok, false);
    if (!malformed.ok) {
      assert.match(malformed.errorAr, /JSON/);
    }

    const missingTasks = parseAndValidateAgentOutput(
      JSON.stringify({
        plan_meta: { uid: 'uid_1', target_date: '2027-01-01', daily_hours: 3, buffer_days: 15, assumptions: [] },
        task_updates: [],
        checkpoints: [],
        summary_ar: 'ملخص',
      }),
      'uid_1',
    );
    assert.equal(missingTasks.ok, false);

    const badDate = parseAndValidateAgentOutput(
      JSON.stringify({
        plan_meta: { uid: 'uid_1', target_date: 'not-a-date', daily_hours: 3, buffer_days: 15, assumptions: [] },
        task_updates: [
          {
            id: 't1',
            action: 'create',
            title: 'Test Task',
            subject: 'Physics',
            lo: 'PH.1.01',
            due_date: '2026-12-20',
            duration_min: 45,
            priority: 'high',
            reason: 'test',
          },
        ],
        checkpoints: [],
        summary_ar: 'ملخص قصير للتجربة.',
      }),
      'uid_1',
    );
    assert.equal(badDate.ok, false);
  });

  it('protects completed tasks during Re-plan Overdue and builds accurate sync preview diff', () => {
    const existingTasks: StudyTaskRecord[] = [
      {
        id: 'completed_task_1',
        ownerId: 'uid_student_1',
        title: 'Completed Physics LO 1',
        subject: 'Physics',
        lo: 'PH.1.01',
        due_date: '2026-12-10',
        duration_min: 45,
        priority: 'high',
        reason: 'Done already',
        status: 'completed',
        source: 'agent',
      },
      {
        id: 'overdue_task_2',
        ownerId: 'uid_student_1',
        title: 'Overdue Chemistry LO 2',
        subject: 'Chemistry',
        lo: 'CH.1.02',
        due_date: '2026-12-12',
        duration_min: 40,
        priority: 'high',
        reason: 'Overdue',
        status: 'pending',
        source: 'agent',
      },
      {
        id: 'upcoming_task_3',
        ownerId: 'uid_student_1',
        title: 'Upcoming Biology LO 1',
        subject: 'Biology',
        lo: 'BI.1.01',
        due_date: '2026-12-28',
        duration_min: 50,
        priority: 'medium',
        reason: 'Upcoming',
        status: 'pending',
        source: 'manual',
      },
    ];

    const summary = computeTaskStatusSummary(existingTasks, '2026-12-18');
    assert.equal(summary.completed, 1);
    assert.equal(summary.overdue, 1);
    assert.equal(summary.upcoming, 1);

    const candidates = computeReplanCandidates(existingTasks, '2026-12-18');
    assert.equal(candidates.completedTasks.length, 1);
    assert.equal(candidates.overdueTasks.length, 1);
    assert.equal(candidates.eligibleTasks.length, 2);
    assert.equal(
      candidates.eligibleTasks.some((t) => t.id === 'completed_task_1'),
      false,
    );

    // Even if AI tried to "update" a completed task, the guard forces action='keep' and preserves it untouched
    const parsed = parseAndValidateAgentOutput(
      JSON.stringify({
        plan_meta: { uid: 'uid_student_1', target_date: '2027-01-01', daily_hours: 3, buffer_days: 5, assumptions: [] },
        task_updates: [
          {
            id: 'completed_task_1',
            action: 'update',
            title: 'Attempted Overwrite',
            subject: 'Physics',
            lo: 'PH.1.01',
            due_date: '2026-12-25',
            duration_min: 60,
            priority: 'low',
            reason: 'Should be blocked',
          },
          {
            id: 'overdue_task_2',
            action: 'update',
            title: 'Rescheduled Chemistry LO 2',
            subject: 'Chemistry',
            lo: 'CH.1.02',
            due_date: '2026-12-21',
            duration_min: 40,
            priority: 'high',
            reason: 'إعادة جدولة مهمة متأخرة',
          },
          {
            id: 'new_task_4',
            action: 'create',
            title: 'Day 3 Recall: Chemistry LO 2',
            subject: 'Chemistry',
            lo: 'CH.1.02',
            due_date: '2026-12-24',
            duration_min: 30,
            priority: 'medium',
            reason: 'مراجعة تكرار متباعد',
          },
        ],
        checkpoints: [{ lo: 'CH.1.02', quiz_target_pct: 85, recommended_format: 'Past-Exam MCQ' }],
        summary_ar: 'تمت إعادة جدولة المهام المتأخرة مع الحفاظ الكامل على المهام المكتملة.',
      }),
      'uid_student_1',
    );
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      const guarded = enforceReplanOverdueGuard(parsed.data, existingTasks);
      const completedEntry = guarded.task_updates.find((u) => u.id === 'completed_task_1');
      assert.equal(completedEntry?.action, 'keep');
      assert.equal(completedEntry?.title, 'Completed Physics LO 1');

      const preview = buildSyncPreview(existingTasks, guarded.task_updates);
      assert.equal(preview.toCreate.length, 1);
      assert.equal(preview.toUpdate.length, 1);
      assert.equal(preview.toKeep.length, 1);
      assert.equal(preview.preservedCompletedCount, 1);
      assert.equal(preview.totalWrites, 2);
    }
  });

  it('validates manual task edits against blueprint rules', () => {
    const bad = validateManualTaskInput({
      title: 'A',
      subject: '',
      lo: '',
      due_date: 'invalid',
      duration_min: 2,
    });
    assert.ok(bad.title && bad.subject && bad.lo && bad.due_date && bad.duration_min);

    const good = validateManualTaskInput({
      title: 'مراجعة Hooke Law (PH.1.06)',
      subject: 'Physics',
      lo: 'PH.1.06',
      due_date: '2026-12-26',
      duration_min: 45,
    });
    assert.equal(Object.keys(good).length, 0);
  });

  it('groups tasks chronologically day-by-day with Arabic labels, totals, and buffer dates', () => {
    const today = '2026-12-19';
    const labelToday = formatArabicDayLabel('2026-12-19', today);
    assert.equal(labelToday.weekdayAr, 'السبت');
    assert.equal(labelToday.relativeLabel, 'اليوم');

    const labelTomorrow = formatArabicDayLabel('2026-12-20', today);
    assert.equal(labelTomorrow.relativeLabel, 'غداً');
    assert.equal(formatDurationAr(90), 'ساعة و30 د');
    assert.equal(formatDurationAr(45), '45 دقيقة');
    assert.equal(formatTaskCountAr(1), 'مهمة واحدة');
    assert.equal(formatTaskCountAr(2), 'مهمتان');
    assert.equal(formatTaskCountAr(5), '5 مهام');
    assert.equal(formatTaskCountAr(12), '12 مهمة');
    assert.equal(
      formatCleanTaskTitle('Day 1 Learn: BI.1.03 Cell Membrane & Transport (Fluid Mosaic Model)'),
      'شرح وتأسيس: BI.1.03 Cell Membrane & Transport (Fluid Mosaic Model)',
    );
    assert.equal(
      formatCleanTaskTitle('Day 3 Recall: PH.1.01 Measurements & Dimensions'),
      'استرجاع وحل: PH.1.01 Measurements & Dimensions',
    );
    assert.equal(
      formatCleanTaskTitle('Day 7 Mixed Practice: CH.1.03 Quantum Numbers'),
      'تدريب امتحانات: CH.1.03 Quantum Numbers',
    );
    assert.equal(
      formatCleanTaskTitle('مراجعة متأخرة (Day 1 Learn): Physics PH.1.01'),
      'مراجعة متأخرة: Physics PH.1.01',
    );

    const grouped = groupItemsByDay(
      [
        { id: 't3', due_date: '2026-12-21', duration_min: 60, status: 'pending' as const },
        { id: 't1', due_date: '2026-12-19', duration_min: 45, status: 'pending' as const },
        { id: 't0', due_date: '2026-12-15', duration_min: 30, status: 'pending' as const },
        { id: 't2', due_date: '2026-12-19', duration_min: 45, status: 'completed' as const },
      ],
      today,
      { separateOverdue: true },
    );

    assert.equal(grouped.overdueItems.length, 1);
    assert.equal(grouped.overdueItems[0].id, 't0');
    assert.equal(grouped.dayGroups.length, 2);
    assert.equal(grouped.dayGroups[0].dateIso, '2026-12-19');
    assert.equal(grouped.dayGroups[0].dayNumber, 1);
    assert.equal(grouped.dayGroups[0].totalMinutes, 90);
    assert.equal(grouped.dayGroups[0].completedCount, 1);
    assert.equal(grouped.dayGroups[1].dateIso, '2026-12-21');
    assert.equal(grouped.dayGroups[1].dayNumber, 2);

    const bufferRange = computeBufferDateRange('2027-01-01', 3, today);
    assert.ok(bufferRange);
    assert.equal(bufferRange.startIso, '2026-12-29');
    assert.equal(bufferRange.endIso, '2026-12-31');
  });

  it('guarantees 100% coverage of ALL 70 STEM G10 LOs sorted chronologically before buffer days', () => {
    const totalCurriculumLos = STEM_G10_CURRICULUM.reduce((sum, s) => sum + s.los.length, 0);
    assert.equal(totalCurriculumLos, 70);

    const parsed = parseAndValidateAgentOutput(SAMPLE_VALID_RESPONSE, 'uid_student_1');
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const fullPlan = ensureCompleteCurriculumCoverage(parsed.data, {
      mode: 'generate',
      targetDate: '2027-01-25',
      dailyHours: 3,
      focusSubjects: [],
      todayIso: '2026-12-19',
      existingTasks: [
        {
          id: 'done_ph1',
          ownerId: 'uid_student_1',
          title: 'Completed PH.1.07',
          subject: 'Physics',
          lo: 'PH.1.07',
          due_date: '2026-12-18',
          duration_min: 45,
          priority: 'medium',
          reason: 'Done',
          status: 'completed',
          source: 'manual',
        },
      ],
      quizScores: [],
    });

    const coveredLos = new Set(fullPlan.task_updates.map((t) => t.lo.toUpperCase()));
    // Every single LO except the already-completed PH.1.07 must be covered (69 LOs)
    assert.equal(coveredLos.has('PH.1.07'), false);
    assert.equal(coveredLos.has('CS.1.01'), true);
    assert.equal(coveredLos.has('CAP.1.01'), true);
    assert.equal(coveredLos.size, 69);

    // Strictly chronological ascending order
    for (let i = 1; i < fullPlan.task_updates.length; i++) {
      assert.ok(fullPlan.task_updates[i - 1].due_date <= fullPlan.task_updates[i].due_date);
    }

    // All 14 subjects have at least one exam checkpoint
    assert.ok(fullPlan.checkpoints.length >= 14);
  });
});
