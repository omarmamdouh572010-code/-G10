import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  CloudUpload,
  FileText,
  Loader2,
  PlayCircle,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  buildSyncPreview,
  computeBufferDateRange,
  computeBufferDays,
  computeReplanCandidates,
  computeTaskStatusSummary,
  DEFAULT_DAILY_HOURS,
  DEFAULT_TARGET_DATE,
  findSubjectIdForLabel,
  formatArabicDayLabel,
  formatCleanTaskTitle,
  formatDurationAr,
  formatTaskCountAr,
  getTargetCurriculumSubjects,
  getTodayIsoDate,
  groupItemsByDay,
  inferSubjectIdFromLo,
  isValidIsoDate,
  parseAndValidateAgentOutput,
  sanitizeTaskId,
  STEM_G10_CURRICULUM,
  STUDY_TASK_CONSTRAINTS,
  validateManualTaskInput,
  type ManualTaskErrors,
  type PlatformProgressSnapshot,
  type StudyAgentMode,
  type StudyAgentOutput,
  type StudyPlanLogRecord,
  type StudyTaskPriority,
  type StudyTaskRecord,
} from '../utils/studyAgent';
import { SubjectLogoBadge } from './SubjectLogoBadge';
import { useAppLanguage } from '../hooks/useAppLanguage';

export interface PlatformNavigateTarget {
  tab: 'notes' | 'videos' | 'exams';
  subjectId: string;
  lo?: string;
}

interface StudyAgentViewProps {
  firebaseUser: User | null;
  serverUserId: string | null;
  profileReady: boolean;
  progressSnapshot: PlatformProgressSnapshot | null;
  getBearerToken: () => Promise<string | null | undefined>;
  onNavigatePlatform: (target: PlatformNavigateTarget) => void;
}

interface QuizScoreEntry {
  subject: string;
  scorePercent: number;
  examLabel?: string;
}

const ACTION_LABEL_EN: Record<'create' | 'update' | 'keep', string> = {
  create: 'New',
  update: 'Update',
  keep: 'Saved',
};

const ACTION_LABEL_AR: Record<'create' | 'update' | 'keep', string> = {
  create: 'جديدة',
  update: 'تحديث',
  keep: 'محفوظة',
};

const PRIORITY_LABEL_EN: Record<StudyTaskPriority, string> = {
  high: 'High Priority',
  medium: 'Medium',
  low: 'Normal',
};

const PRIORITY_LABEL_AR: Record<StudyTaskPriority, string> = {
  high: 'أولوية عالية',
  medium: 'متوسطة',
  low: 'عادية',
};

type SectionTab = 'schedule' | 'proposal' | 'history';
type TaskFilter = 'all' | 'pending' | 'overdue' | 'completed';

export const StudyAgentView: React.FC<StudyAgentViewProps> = ({
  firebaseUser,
  serverUserId,
  profileReady,
  progressSnapshot,
  getBearerToken,
  onNavigatePlatform,
}) => {
  const { lang, t } = useAppLanguage();
  const actionLabel = lang === 'ar' ? ACTION_LABEL_AR : ACTION_LABEL_EN;
  const priorityLabel = lang === 'ar' ? PRIORITY_LABEL_AR : PRIORITY_LABEL_EN;

  const formatDuration = (minutes: number): string => {
    if (lang === 'ar') return formatDurationAr(minutes);
    const mins = Math.max(0, Math.round(minutes));
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
  };

  const formatTaskCount = (count: number): string => {
    if (lang === 'ar') return formatTaskCountAr(count);
    return count === 1 ? '1 task' : `${count} tasks`;
  };

  const formatDayDisplay = (dateIso: string): { short: string; full: string; relative: string | null } => {
    const ar = formatArabicDayLabel(dateIso, todayIso);
    if (lang === 'ar') {
      return { short: ar.dayMonthAr, full: ar.fullLabelAr, relative: ar.relativeLabel };
    }
    const parsed = new Date(`${dateIso}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) {
      return { short: dateIso, full: dateIso, relative: null };
    }
    const short = parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const full = parsed.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    const relative =
      ar.relativeLabel === 'اليوم'
        ? 'Today'
        : ar.relativeLabel === 'غداً'
          ? 'Tomorrow'
          : ar.relativeLabel === 'أمس'
            ? 'Yesterday'
            : null;
    return { short, full, relative };
  };

  const uid = firebaseUser?.uid ?? serverUserId ?? 'student';
  const useFirestoreMode = Boolean(firebaseUser && profileReady);
  const todayIso = useMemo(() => getTodayIsoDate(), []);

  // Planner configuration
  const [targetDate, setTargetDate] = useState<string>(
    progressSnapshot?.checklistDeadline && isValidIsoDate(progressSnapshot.checklistDeadline)
      ? progressSnapshot.checklistDeadline
      : DEFAULT_TARGET_DATE,
  );
  const [dailyHours, setDailyHours] = useState<number>(DEFAULT_DAILY_HOURS);
  const [focusSubjects, setFocusSubjects] = useState<string[]>([]);
  const [studentGoalNote, setStudentGoalNote] = useState<string>('');
  const [showSettings, setShowSettings] = useState<boolean>(false);

  // Clean navigation state
  const [sectionTab, setSectionTab] = useState<SectionTab>('schedule');
  const [taskFilter, setTaskFilter] = useState<TaskFilter>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [showAllDaysSchedule, setShowAllDaysSchedule] = useState<boolean>(false);
  const [showAllDaysProposal, setShowAllDaysProposal] = useState<boolean>(false);
  const [expandedDayKeys, setExpandedDayKeys] = useState<Record<string, boolean>>({});
  const [editingDateTaskId, setEditingDateTaskId] = useState<string | null>(null);
  const [showAllPreviewItems, setShowAllPreviewItems] = useState<boolean>(false);

  // Synced tasks & plan logs
  const [tasks, setTasks] = useState<StudyTaskRecord[]>([]);
  const [tasksLoading, setTasksLoading] = useState<boolean>(true);
  const [planLogs, setPlanLogs] = useState<StudyPlanLogRecord[]>([]);
  const [quizScores, setQuizScores] = useState<QuizScoreEntry[]>([]);

  // Agent generation state
  const [agentLoadingMode, setAgentLoadingMode] = useState<StudyAgentMode | null>(null);
  const [lastAgentMode, setLastAgentMode] = useState<StudyAgentMode>('generate');
  const [agentOutput, setAgentOutput] = useState<StudyAgentOutput | null>(null);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [showNotesDrawer, setShowNotesDrawer] = useState<boolean>(false);

  // Preview & sync state
  const [showSyncPreview, setShowSyncPreview] = useState<boolean>(false);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [syncSuccessBanner, setSyncSuccessBanner] = useState<string | null>(null);

  // Manual task add form
  const [newTitle, setNewTitle] = useState('');
  const [newSubjectId, setNewSubjectId] = useState<string>('physics');
  const [newLo, setNewLo] = useState<string>('PH.1.01');
  const [newDueDate, setNewDueDate] = useState<string>(todayIso);
  const [newDurationMin, setNewDurationMin] = useState<number>(45);
  const [newPriority, setNewPriority] = useState<StudyTaskPriority>('medium');
  const [manualErrors, setManualErrors] = useState<ManualTaskErrors>({});
  const [addingTask, setAddingTask] = useState(false);

  // Row-level busy state
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const selectedAddSubject = useMemo(
    () => STEM_G10_CURRICULUM.find((s) => s.id === newSubjectId) ?? STEM_G10_CURRICULUM[0],
    [newSubjectId],
  );

  const targetSubjectsInScope = useMemo(
    () => getTargetCurriculumSubjects(focusSubjects),
    [focusSubjects],
  );

  const totalScopeLosCount = useMemo(
    () => targetSubjectsInScope.reduce((sum, s) => sum + s.los.length, 0),
    [targetSubjectsInScope],
  );

  useEffect(() => {
    if (selectedAddSubject && !selectedAddSubject.los.some((l) => l.code === newLo)) {
      setNewLo(selectedAddSubject.los[0]?.code ?? '');
    }
  }, [selectedAddSubject, newLo]);

  // Fetch quiz scores for live student context
  useEffect(() => {
    let active = true;
    const loadScores = async () => {
      try {
        const headers: Record<string, string> = {};
        const token = await getBearerToken();
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch('/api/leaderboard/my-attempts', {
          credentials: 'include',
          headers,
        });
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data.attempts)) {
          setQuizScores(
            data.attempts.slice(0, 25).map((a: Record<string, unknown>) => ({
              subject: String(a.subject ?? ''),
              scorePercent: Number(a.scorePercent ?? 0),
              examLabel: typeof a.examLabel === 'string' ? a.examLabel : undefined,
            })),
          );
        }
      } catch {
        // Non-blocking context fetch
      }
    };
    loadScores();
    return () => {
      active = false;
    };
  }, [getBearerToken]);

  // Subscribe to tasks & study_plans under users/{uid} (Firestore) or Express SQLite (server session)
  useEffect(() => {
    let active = true;

    if (useFirestoreMode && firebaseUser) {
      setTasksLoading(true);
      const tasksPath = `users/${uid}/tasks`;
      const plansPath = `users/${uid}/study_plans`;

      const tasksQuery = query(
        collection(db, 'users', uid, 'tasks'),
        where('ownerId', '==', uid),
        orderBy('due_date', 'asc'),
        limit(300),
      );
      const plansQuery = query(
        collection(db, 'users', uid, 'study_plans'),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(15),
      );

      const unsubTasks = onSnapshot(
        tasksQuery,
        (snap) => {
          if (!active) return;
          const items: StudyTaskRecord[] = snap.docs.map((dSnap) => {
            const d = dSnap.data();
            return {
              id: dSnap.id,
              ownerId: String(d.ownerId ?? uid),
              title: String(d.title ?? ''),
              subject: String(d.subject ?? ''),
              lo: String(d.lo ?? ''),
              due_date: String(d.due_date ?? todayIso),
              duration_min: Number(d.duration_min ?? 45),
              priority: (d.priority === 'high' || d.priority === 'low' ? d.priority : 'medium') as StudyTaskPriority,
              reason: String(d.reason ?? ''),
              status: d.status === 'completed' ? 'completed' : 'pending',
              source: d.source === 'manual' ? 'manual' : 'agent',
              updatedAtMs:
                d.updatedAt && typeof d.updatedAt.toMillis === 'function'
                  ? d.updatedAt.toMillis()
                  : Date.now(),
            };
          });
          setTasks(items);
          setTasksLoading(false);
        },
        (error) => {
          setTasksLoading(false);
          handleFirestoreError(error, OperationType.LIST, tasksPath);
        },
      );

      const unsubPlans = onSnapshot(
        plansQuery,
        (snap) => {
          if (!active) return;
          const items: StudyPlanLogRecord[] = snap.docs.map((dSnap) => {
            const d = dSnap.data();
            return {
              id: dSnap.id,
              ownerId: String(d.ownerId ?? uid),
              mode: d.mode === 'replan_overdue' ? 'replan_overdue' : 'generate',
              target_date: String(d.target_date ?? DEFAULT_TARGET_DATE),
              daily_hours: Number(d.daily_hours ?? DEFAULT_DAILY_HOURS),
              buffer_days: Number(d.buffer_days ?? 0),
              summary_ar: String(d.summary_ar ?? ''),
              assumptions: Array.isArray(d.assumptions) ? d.assumptions.map(String) : [],
              task_updates_count: Number(d.task_updates_count ?? 0),
              checkpoints_count: Number(d.checkpoints_count ?? 0),
              createdAtMs:
                d.createdAt && typeof d.createdAt.toMillis === 'function'
                  ? d.createdAt.toMillis()
                  : Date.now(),
            };
          });
          setPlanLogs(items);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, plansPath);
        },
      );

      return () => {
        active = false;
        unsubTasks();
        unsubPlans();
      };
    }

    // Server-session SQLite fallback
    const loadServerData = async () => {
      setTasksLoading(true);
      try {
        const [tRes, pRes] = await Promise.all([
          fetch('/api/tasks', { credentials: 'include' }),
          fetch('/api/study-plans', { credentials: 'include' }),
        ]);
        if (active && tRes.ok) {
          const tData = await tRes.json();
          setTasks(Array.isArray(tData.tasks) ? tData.tasks : []);
        }
        if (active && pRes.ok) {
          const pData = await pRes.json();
          setPlanLogs(Array.isArray(pData.plans) ? pData.plans : []);
        }
      } catch {
        // Ignore transient offline error
      } finally {
        if (active) setTasksLoading(false);
      }
    };
    loadServerData();
    return () => {
      active = false;
    };
  }, [firebaseUser, uid, useFirestoreMode, todayIso]);

  const taskSummary = useMemo(() => computeTaskStatusSummary(tasks, todayIso), [tasks, todayIso]);
  const replanCandidates = useMemo(() => computeReplanCandidates(tasks, todayIso), [tasks, todayIso]);
  const estimatedBufferDays = useMemo(
    () => computeBufferDays(todayIso, targetDate),
    [todayIso, targetDate],
  );
  const bufferRange = useMemo(
    () => computeBufferDateRange(targetDate, agentOutput?.plan_meta.buffer_days ?? estimatedBufferDays, todayIso),
    [targetDate, agentOutput, estimatedBufferDays, todayIso],
  );

  // Subjects currently present in tasks for quiet subject filtering
  const presentScheduleSubjects = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tasks) {
      const sId = findSubjectIdForLabel(t.subject);
      counts.set(sId, (counts.get(sId) ?? 0) + 1);
    }
    return STEM_G10_CURRICULUM.filter((s) => (counts.get(s.id) ?? 0) > 0).map((s) => ({
      ...s,
      count: counts.get(s.id) ?? 0,
    }));
  }, [tasks]);

  // Filtered live tasks grouped chronologically by day
  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (subjectFilter !== 'all' && findSubjectIdForLabel(task.subject) !== subjectFilter) {
        return false;
      }
      if (taskFilter === 'completed') return task.status === 'completed';
      if (taskFilter === 'pending') return task.status !== 'completed';
      if (taskFilter === 'overdue') return task.status !== 'completed' && task.due_date < todayIso;
      return true;
    });
  }, [tasks, taskFilter, subjectFilter, todayIso]);

  const groupedSchedule = useMemo(
    () =>
      groupItemsByDay(filteredTasks, todayIso, {
        separateOverdue: taskFilter !== 'completed',
      }),
    [filteredTasks, todayIso, taskFilter],
  );

  // Agent proposed tasks grouped chronologically by day
  const groupedProposal = useMemo(
    () =>
      agentOutput
        ? groupItemsByDay(agentOutput.task_updates, todayIso, { separateOverdue: false })
        : { overdueItems: [], dayGroups: [] },
    [agentOutput, todayIso],
  );

  const proposalUniqueLoCount = useMemo(() => {
    if (!agentOutput) return 0;
    return new Set(agentOutput.task_updates.map((u) => u.lo.trim().toUpperCase()).filter(Boolean)).size;
  }, [agentOutput]);

  const syncPreview = useMemo(() => {
    if (!agentOutput) return null;
    return buildSyncPreview(tasks, agentOutput.task_updates);
  }, [agentOutput, tasks]);

  const toggleFocusSubject = (subjectId: string) => {
    setFocusSubjects((prev) =>
      prev.includes(subjectId) ? prev.filter((id) => id !== subjectId) : [...prev, subjectId],
    );
  };

  const toggleDayOpen = (key: string, defaultOpen: boolean) => {
    setExpandedDayKeys((prev) => {
      const current = prev[key] !== undefined ? prev[key] : defaultOpen;
      return { ...prev, [key]: !current };
    });
  };

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    const token = await getBearerToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  };

  // Run Study Agent ("Generate Plan" or "Re-plan Overdue")
  const handleRunAgent = async (mode: StudyAgentMode) => {
    setAgentError(null);
    setSyncSuccessBanner(null);

    if (!isValidIsoDate(targetDate)) {
      setAgentError(
        t(
          'Please enter a valid target date (YYYY-MM-DD) before generating your plan.',
          'يرجى إدخال تاريخ هدف صحيح بصيغة YYYY-MM-DD قبل توليد الخطة.',
        ),
      );
      return;
    }

    if (mode === 'replan_overdue' && replanCandidates.eligibleTasks.length === 0) {
      setAgentError(
        t(
          'There are no pending or overdue tasks to reschedule right now. Click "Generate All-LO Plan" to build your schedule.',
          'لا توجد مهام معلّقة أو متأخرة لإعادة جدولتها حالياً. اضغط "توليد الخطة" لإنشاء جدولك.',
        ),
      );
      return;
    }

    setAgentLoadingMode(mode);
    setLastAgentMode(mode);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/study-agent/plan', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          mode,
          targetDate,
          dailyHours,
          focusSubjects,
          studentGoalNote,
          todayIso,
          existingTasks: tasks,
          quizScores: quizScores.slice(0, 25).map((q) => ({
            subject: q.subject,
            scorePercent: q.scorePercent,
            examLabel: q.examLabel,
          })),
          progressSnapshot,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setAgentError(
          data?.error ||
            t(
              'Unable to generate your study plan right now. Please try again.',
              'تعذّر توليد خطة المذاكرة حالياً. يرجى المحاولة مرة أخرى.',
            ),
        );
        return;
      }

      const validated = parseAndValidateAgentOutput(JSON.stringify(data?.plan ?? {}), uid);
      if (!validated.ok) {
        setAgentError(validated.errorAr);
        return;
      }

      setAgentOutput(validated.data);
      setSectionTab('proposal');
      setShowSyncPreview(false);
      setShowAllDaysProposal(false);
      setExpandedDayKeys({});
    } catch {
      setAgentError(
        t(
          'Could not connect to the Study Planner service. Check your connection and try again.',
          'تعذّر الاتصال بخدمة المساعد الدراسي. تحقق من الاتصال وحاول مجدداً.',
        ),
      );
    } finally {
      setAgentLoadingMode(null);
    }
  };

  // Confirm & Sync previewed changes to Firestore or SQLite
  const handleConfirmSync = async () => {
    if (!agentOutput || !syncPreview) return;
    setSyncing(true);
    setAgentError(null);
    setSyncSuccessBanner(null);

    try {
      if (useFirestoreMode && firebaseUser) {
        const batch = writeBatch(db);

        for (const entry of syncPreview.toCreate) {
          const item = entry.update;
          const cleanId = sanitizeTaskId(item.id, 0);
          const taskRef = doc(db, 'users', uid, 'tasks', cleanId);
          batch.set(taskRef, {
            id: cleanId,
            ownerId: uid,
            title: formatCleanTaskTitle(item.title).slice(0, STUDY_TASK_CONSTRAINTS.title.maxLength),
            subject: item.subject.slice(0, STUDY_TASK_CONSTRAINTS.subject.maxLength),
            lo: item.lo.slice(0, STUDY_TASK_CONSTRAINTS.lo.maxLength),
            due_date: item.due_date,
            duration_min: Math.round(item.duration_min),
            priority: item.priority,
            reason: item.reason.slice(0, STUDY_TASK_CONSTRAINTS.reason.maxLength),
            status: 'pending',
            source: 'agent',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        for (const entry of syncPreview.toUpdate) {
          const item = entry.update;
          const taskRef = doc(db, 'users', uid, 'tasks', item.id);
          batch.update(taskRef, {
            title: formatCleanTaskTitle(item.title).slice(0, STUDY_TASK_CONSTRAINTS.title.maxLength),
            subject: item.subject.slice(0, STUDY_TASK_CONSTRAINTS.subject.maxLength),
            lo: item.lo.slice(0, STUDY_TASK_CONSTRAINTS.lo.maxLength),
            due_date: item.due_date,
            duration_min: Math.round(item.duration_min),
            priority: item.priority,
            reason: item.reason.slice(0, STUDY_TASK_CONSTRAINTS.reason.maxLength),
            source: 'agent',
            updatedAt: serverTimestamp(),
          });
        }

        const planId = `plan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
        const planRef = doc(db, 'users', uid, 'study_plans', planId);
        batch.set(planRef, {
          id: planId,
          ownerId: uid,
          mode: lastAgentMode,
          target_date: agentOutput.plan_meta.target_date,
          daily_hours: agentOutput.plan_meta.daily_hours,
          buffer_days: Math.round(agentOutput.plan_meta.buffer_days),
          summary_ar: agentOutput.summary_ar.slice(0, STUDY_TASK_CONSTRAINTS.summaryAr.maxLength),
          assumptions: agentOutput.plan_meta.assumptions
            .slice(0, STUDY_TASK_CONSTRAINTS.maxAssumptions)
            .map((a) => a.slice(0, STUDY_TASK_CONSTRAINTS.maxAssumptionLength)),
          task_updates_count: agentOutput.task_updates.length,
          checkpoints_count: agentOutput.checkpoints.length,
          createdAt: serverTimestamp(),
        });

        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `users/${uid}/study_plans/${planId}`);
          throw error;
        }
      } else {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/tasks/sync', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify({
            mode: lastAgentMode,
            plan: agentOutput,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(data?.error || 'تعذّرت مزامنة الخطة مع الخادم.');
        }
        if (Array.isArray(data.tasks)) setTasks(data.tasks);
        if (data.planLog) setPlanLogs((prev) => [data.planLog, ...prev].slice(0, 15));
      }

      setShowSyncPreview(false);
      setSectionTab('schedule');
      setShowAllDaysSchedule(false);
      setSyncSuccessBanner(
        t(
          `Saved ${formatTaskCount(syncPreview.totalWrites)} to your schedule${
            syncPreview.preservedCompletedCount > 0
              ? ` while preserving ${syncPreview.preservedCompletedCount} completed`
              : ''
          }.`,
          `تم حفظ ${formatTaskCountAr(syncPreview.totalWrites)} في جدولك بنجاح${
            syncPreview.preservedCompletedCount > 0
              ? ` مع الإبقاء على ${syncPreview.preservedCompletedCount} مكتملة`
              : ''
          }.`,
        ),
      );
    } catch (error) {
      setAgentError(error instanceof Error ? error.message : t('Failed to save schedule.', 'حدث خطأ أثناء حفظ الجدول.'));
    } finally {
      setSyncing(false);
    }
  };

  // Manual task creation
  const handleAddManualTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateManualTaskInput({
      title: newTitle,
      subject: selectedAddSubject.nameEn,
      lo: newLo,
      due_date: newDueDate,
      duration_min: newDurationMin,
    });
    setManualErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setAddingTask(true);
    setAgentError(null);
    try {
      if (useFirestoreMode && firebaseUser) {
        const taskId = `task_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
        const taskRef = doc(db, 'users', uid, 'tasks', taskId);
        try {
          await setDoc(taskRef, {
            id: taskId,
            ownerId: uid,
            title: newTitle.trim().slice(0, STUDY_TASK_CONSTRAINTS.title.maxLength),
            subject: selectedAddSubject.nameEn,
            lo: newLo.trim().slice(0, STUDY_TASK_CONSTRAINTS.lo.maxLength),
            due_date: newDueDate,
            duration_min: Math.round(newDurationMin),
            priority: newPriority,
            reason: 'مهمة مضافة يدوياً إلى جدول المذاكرة.',
            status: 'pending',
            source: 'manual',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `users/${uid}/tasks/${taskId}`);
          throw error;
        }
      } else {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/tasks', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify({
            title: newTitle.trim(),
            subject: selectedAddSubject.nameEn,
            lo: newLo.trim(),
            due_date: newDueDate,
            duration_min: Math.round(newDurationMin),
            priority: newPriority,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || 'تعذّرت إضافة المهمة.');
        if (data.task) setTasks((prev) => [...prev, data.task]);
      }

      setNewTitle('');
      setManualErrors({});
      setShowAddForm(false);
    } catch (error) {
      setAgentError(error instanceof Error ? error.message : 'تعذّرت إضافة المهمة.');
    } finally {
      setAddingTask(false);
    }
  };

  // Inline editable deadline handler
  const handleUpdateDueDate = async (task: StudyTaskRecord, nextDate: string) => {
    setEditingDateTaskId(null);
    if (task.status === 'completed' || !isValidIsoDate(nextDate) || nextDate === task.due_date) {
      return;
    }
    setBusyTaskId(task.id);
    setAgentError(null);
    try {
      if (useFirestoreMode && firebaseUser) {
        const taskRef = doc(db, 'users', uid, 'tasks', task.id);
        try {
          await updateDoc(taskRef, {
            due_date: nextDate,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/tasks/${task.id}`);
          throw error;
        }
      } else {
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
          method: 'PATCH',
          credentials: 'include',
          headers,
          body: JSON.stringify({ due_date: nextDate }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || 'تعذّر تحديث الموعد.');
        if (data.task) {
          setTasks((prev) => prev.map((t) => (t.id === task.id ? data.task : t)));
        }
      }
    } catch (error) {
      setAgentError(error instanceof Error ? error.message : 'تعذّر تعديل تاريخ المهمة.');
    } finally {
      setBusyTaskId(null);
    }
  };

  // Complete a task (terminal state protected from overwrite)
  const handleCompleteTask = async (task: StudyTaskRecord) => {
    if (task.status === 'completed') return;
    setBusyTaskId(task.id);
    setAgentError(null);
    try {
      if (useFirestoreMode && firebaseUser) {
        const taskRef = doc(db, 'users', uid, 'tasks', task.id);
        try {
          await updateDoc(taskRef, {
            status: 'completed',
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/tasks/${task.id}`);
          throw error;
        }
      } else {
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
          method: 'PATCH',
          credentials: 'include',
          headers,
          body: JSON.stringify({ status: 'completed' }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || 'تعذّر إكمال المهمة.');
        if (data.task) {
          setTasks((prev) => prev.map((t) => (t.id === task.id ? data.task : t)));
        }
      }
    } catch (error) {
      setAgentError(error instanceof Error ? error.message : 'تعذّر تحديث حالة المهمة.');
    } finally {
      setBusyTaskId(null);
    }
  };

  // Delete a pending task
  const handleDeleteTask = async (task: StudyTaskRecord) => {
    if (task.status === 'completed') return;
    setBusyTaskId(task.id);
    setAgentError(null);
    try {
      if (useFirestoreMode && firebaseUser) {
        const taskRef = doc(db, 'users', uid, 'tasks', task.id);
        try {
          await deleteDoc(taskRef);
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `users/${uid}/tasks/${task.id}`);
          throw error;
        }
      } else {
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}`, {
          method: 'DELETE',
          credentials: 'include',
          headers,
        });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          throw new Error(data?.error || 'تعذّر حذف المهمة.');
        }
        setTasks((prev) => prev.filter((t) => t.id !== task.id));
      }
    } catch (error) {
      setAgentError(error instanceof Error ? error.message : 'تعذّر حذف المهمة.');
    } finally {
      setBusyTaskId(null);
    }
  };

  // Serene, decluttered task row
  const renderTaskRow = (task: StudyTaskRecord, isOverdueRow = false) => {
    const isDone = task.status === 'completed';
    const isBusy = busyTaskId === task.id;
    const isEditingDate = editingDateTaskId === task.id;
    const subjId = findSubjectIdForLabel(task.subject);
    const displayTitle = formatCleanTaskTitle(task.title);
    const shortDate = formatDayDisplay(task.due_date).short;

    return (
      <li
        key={task.id}
        className={`group px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 transition-colors hover:bg-[var(--subtle)]/40 ${
          isDone ? 'opacity-55' : ''
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => handleCompleteTask(task)}
            disabled={isDone || isBusy}
            aria-label={
              isDone
                ? t(`Completed: ${displayTitle}`, `مكتملة: ${displayTitle}`)
                : t(`Mark "${displayTitle}" as completed`, `تحديد "${displayTitle}" كمكتملة`)
            }
            className={`shrink-0 cursor-pointer disabled:cursor-default transition-colors ${
              isDone ? 'text-[var(--ok)]' : 'text-[var(--ink-muted)] hover:text-[var(--ok)]'
            }`}
          >
            {isDone ? (
              <CheckCircle2 className="w-[18px] h-[18px]" strokeWidth={1.9} aria-hidden="true" />
            ) : (
              <Circle className="w-[18px] h-[18px]" strokeWidth={1.6} aria-hidden="true" />
            )}
          </button>

          <SubjectLogoBadge subjectKey={subjId} size="xs" />

          <div className="min-w-0">
            <p
              className={`text-sm font-semibold leading-snug truncate sm:whitespace-normal ${
                isDone ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink)]'
              }`}
            >
              {displayTitle}
            </p>
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--ink-muted)] mt-0.5">
              <span>{task.subject}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[var(--ink-sec)]" dir="ltr">{task.lo}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatDuration(task.duration_min)}</span>
              {isOverdueRow && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--err)] font-medium">
                    {t(`Overdue (${shortDate})`, `متأخرة (${shortDate})`)}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 ps-8 sm:ps-0">
          {!isDone && (
            isEditingDate ? (
              <input
                type="date"
                autoFocus
                defaultValue={task.due_date}
                disabled={isBusy}
                aria-label={t(`Edit date for "${displayTitle}"`, `تعديل تاريخ "${displayTitle}"`)}
                onBlur={(e) => handleUpdateDueDate(task, e.target.value)}
                onChange={(e) => handleUpdateDueDate(task, e.target.value)}
                className="px-2 py-1 text-xs font-mono bg-[var(--bg)] border border-[var(--accent)] rounded-[4px] text-[var(--ink)]"
              />
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setEditingDateTaskId(task.id)}
                aria-label={t(`Edit date for "${displayTitle}"`, `تعديل تاريخ "${displayTitle}"`)}
                title={t('Change date', 'تغيير اليوم')}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--subtle)] rounded-[4px] transition-colors cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{shortDate}</span>
              </button>
            )
          )}

          {/* Subtle study links */}
          <div className="flex items-center gap-1 text-xs text-[var(--ink-muted)]">
            <button
              type="button"
              onClick={() => onNavigatePlatform({ tab: 'notes', subjectId: subjId, lo: task.lo })}
              className="inline-flex items-center gap-1 px-2 py-1 hover:text-[var(--ink)] hover:bg-[var(--subtle)] rounded-[4px] transition-colors cursor-pointer"
              title={t('Open study notes', 'فتح الشرح المكتوب')}
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('Notes', 'شرح')}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigatePlatform({ tab: 'videos', subjectId: subjId, lo: task.lo })}
              className="inline-flex items-center gap-1 px-2 py-1 hover:text-[var(--ink)] hover:bg-[var(--subtle)] rounded-[4px] transition-colors cursor-pointer"
              title={t('Open video lessons', 'فتح فيديوهات الشرح')}
            >
              <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('Video', 'فيديو')}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigatePlatform({ tab: 'exams', subjectId: subjId, lo: task.lo })}
              className="inline-flex items-center gap-1 px-2 py-1 text-[var(--accent)] hover:bg-[var(--subtle)] rounded-[4px] font-medium transition-colors cursor-pointer"
              title={t('Practice past exam questions', 'بدء تدريب امتحانات سابقة')}
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('Exam', 'اختبار')}</span>
            </button>
            {!isDone && (
              <button
                type="button"
                onClick={() => handleDeleteTask(task)}
                disabled={isBusy}
                aria-label={t(`Delete task "${displayTitle}"`, `حذف المهمة "${displayTitle}"`)}
                title={t('Delete task', 'حذف المهمة')}
                className="p-1.5 text-[var(--ink-muted)] hover:text-[var(--err)] rounded-[4px] transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </li>
    );
  };

  const targetDateDisplay = formatDayDisplay(targetDate);
  const dailyCapacityMin = Math.round(dailyHours * 60);

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-7 space-y-6 overflow-x-hidden">
      {/* Calm, Focused Header */}
      <header className="space-y-4 pb-5 border-b border-[var(--border)]">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--ink)]">
              {t('Study Plan', 'خطة المذاكرة')}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--ink-muted)] tabular-nums">
              <span>{formatTaskCount(taskSummary.total)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--ok)] font-medium">
                {taskSummary.completed} {t('done', 'مكتملة')}
              </span>
              {taskSummary.overdue > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--err)] font-medium">
                    {taskSummary.overdue} {t('overdue', 'متأخرة')}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>
                {t(`${totalScopeLosCount} LOs`, `${totalScopeLosCount} LO`)}
              </span>
            </div>
          </div>

          {/* 3 Clean Action Controls (Single Primary CTA) */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleRunAgent('generate')}
              disabled={agentLoadingMode !== null}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-[#FFFFFF] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 rounded-[6px] whitespace-nowrap transition-colors duration-150 cursor-pointer"
            >
              {agentLoadingMode === 'generate' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
              )}
              <span>{t('Create Study Plan', 'إنشاء خطة مذاكرة')}</span>
            </button>

            <button
              type="button"
              onClick={() => handleRunAgent('replan_overdue')}
              disabled={agentLoadingMode !== null}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[var(--ink-sec)] hover:text-[var(--ink)] bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--ink-muted)] disabled:opacity-50 rounded-[6px] whitespace-nowrap transition-colors duration-150 cursor-pointer"
            >
              {agentLoadingMode === 'replan_overdue' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
              )}
              <span>
                {t('Reschedule Overdue', 'تأجيل المتأخر')}
                {replanCandidates.overdueTasks.length > 0 ? ` (${replanCandidates.overdueTasks.length})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (agentOutput) {
                  setShowSyncPreview((v) => !v);
                }
              }}
              disabled={!agentOutput || syncing}
              title={t('Save plan to your account', 'حفظ الخطة في حسابك')}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-[6px] whitespace-nowrap transition-colors duration-150 cursor-pointer disabled:opacity-40 ${
                agentOutput
                  ? 'text-[var(--accent)] bg-[var(--surface)] border border-[var(--accent)] hover:bg-[var(--accent)] hover:text-[#FFFFFF]'
                  : 'text-[var(--ink-muted)] bg-[var(--surface)] border border-[var(--border)]'
              }`}
            >
              <CloudUpload className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
              <span>{t('Save Plan', 'حفظ الخطة')}</span>
            </button>
          </div>
        </div>

        {/* Quiet 1-Line Settings Summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>
              {t('Target:', 'الهدف:')}{' '}
              <span className="text-[var(--ink-sec)] font-medium">{targetDateDisplay.short}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t('Pace:', 'المعدل:')}{' '}
              <span className="text-[var(--ink-sec)] font-medium tabular-nums">
                {t(`${dailyHours} hrs/day`, `${dailyHours} ساعات يومياً`)}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t('Subjects:', 'المواد:')}{' '}
              <span className="text-[var(--ink-sec)] font-medium">
                {focusSubjects.length === 0
                  ? t(`All (${totalScopeLosCount} LOs)`, `الكل (${totalScopeLosCount} LO)`)
                  : t(`${focusSubjects.length} selected (${totalScopeLosCount} LOs)`, `${focusSubjects.length} محددة (${totalScopeLosCount} LO)`)}
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{showSettings ? t('Hide Options', 'إخفاء الخيارات') : t('Customize', 'تخصيص')}</span>
          </button>
        </div>

        {/* Collapsible Settings Drawer */}
        {showSettings && (
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="min-w-0">
                <label htmlFor="agent-target-date" className="block text-xs font-medium text-[var(--ink-sec)] mb-1.5">
                  {t('Target Completion Date', 'تاريخ الإتمام المستهدف')}
                </label>
                <input
                  id="agent-target-date"
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="w-full max-w-full min-w-0 px-3 py-2 text-sm font-mono bg-[var(--bg)] border border-[var(--border)] focus:border-[var(--accent)] rounded-[6px]"
                />
              </div>

              <div className="min-w-0">
                <label htmlFor="agent-daily-hours" className="block text-xs font-medium text-[var(--ink-sec)] mb-1.5">
                  {t('Daily Study Hours', 'ساعات المذاكرة اليومية')}
                </label>
                <input
                  id="agent-daily-hours"
                  type="number"
                  min={0.5}
                  max={12}
                  step={0.5}
                  value={dailyHours}
                  onChange={(e) => setDailyHours(Math.max(0.5, Math.min(12, Number(e.target.value) || 3)))}
                  className="w-full max-w-full min-w-0 px-3 py-2 text-sm font-mono bg-[var(--bg)] border border-[var(--border)] focus:border-[var(--accent)] rounded-[6px]"
                />
              </div>

              <div className="min-w-0">
                <label htmlFor="agent-goal-note" className="block text-xs font-medium text-[var(--ink-sec)] mb-1.5">
                  {t('Optional Note', 'ملاحظة اختيارية')}
                </label>
                <input
                  id="agent-goal-note"
                  type="text"
                  maxLength={250}
                  value={studentGoalNote}
                  onChange={(e) => setStudentGoalNote(e.target.value)}
                  placeholder={t('e.g., Prioritize Physics and Chemistry first', 'مثال: ابدأ بالفيزياء والكيمياء')}
                  className="w-full max-w-full min-w-0 px-3 py-2 text-sm bg-[var(--bg)] border border-[var(--border)] focus:border-[var(--accent)] rounded-[6px]"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[var(--border)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--ink-sec)]">
                  {t(
                    'Select specific subjects (or leave empty to cover all 70 LOs)',
                    'اختر مواد محددة (أو اتركها غير محددة لتغطية جميع الـ 70 LO)',
                  )}
                </span>
                {focusSubjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFocusSubjects([])}
                    className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    {t('Select All', 'تحديد الكل')}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {STEM_G10_CURRICULUM.map((subj) => {
                  const selected = focusSubjects.includes(subj.id);
                  return (
                    <button
                      key={subj.id}
                      type="button"
                      onClick={() => toggleFocusSubject(subj.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-[6px] border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--accent)] text-[#FFFFFF] border-[var(--accent)] font-medium'
                          : 'bg-[var(--bg)] text-[var(--ink-sec)] border-[var(--border)] hover:border-[var(--ink-muted)]'
                      }`}
                    >
                      <SubjectLogoBadge subjectKey={subj.id} size="xs" />
                      <span>{lang === 'ar' ? subj.nameAr : subj.nameEn}</span>
                      <span className="opacity-70 tabular-nums">({subj.los.length})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Alerts */}
      {agentError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 bg-[var(--err)]/8 border border-[var(--err)]/30 rounded-[8px] text-sm text-[var(--err)]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">{agentError}</p>
        </div>
      )}

      {syncSuccessBanner && (
        <div
          role="status"
          className="flex items-center gap-2.5 p-3.5 bg-[var(--ok)]/8 border border-[var(--ok)]/30 rounded-[8px] text-sm text-[var(--ok)] font-medium"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{syncSuccessBanner}</span>
        </div>
      )}

      {/* Compact Sync Preview Drawer */}
      {showSyncPreview && agentOutput && syncPreview && (
        <section
          aria-label={t('Preview changes before saving', 'معاينة التغييرات قبل الحفظ')}
          className="bg-[var(--surface)] border border-[var(--accent)]/50 rounded-[8px] p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--ink)]">
                {t('Preview Before Saving', 'معاينة قبل الحفظ')}
              </h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5 tabular-nums">
                {t(
                  `${syncPreview.toCreate.length} new · ${syncPreview.toUpdate.length} updated · ${syncPreview.preservedCompletedCount} completed kept`,
                  `${syncPreview.toCreate.length} جديدة · ${syncPreview.toUpdate.length} محدّثة · ${syncPreview.preservedCompletedCount} مكتملة محفوظة`,
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSyncPreview(false)}
                className="px-3 py-2 text-xs font-medium text-[var(--ink-sec)] hover:text-[var(--ink)] cursor-pointer"
              >
                {t('Cancel', 'إلغاء')}
              </button>
              <button
                type="button"
                onClick={handleConfirmSync}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#FFFFFF] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 rounded-[6px] whitespace-nowrap cursor-pointer"
              >
                {syncing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {t(`Confirm Sync (${syncPreview.totalWrites})`, `تأكيد المزامنة (${syncPreview.totalWrites})`)}
                </span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-[6px] max-h-64 overflow-y-auto">
            {(showAllPreviewItems ? agentOutput.task_updates : agentOutput.task_updates.slice(0, 8)).map(
              (update) => {
                const existingTask = tasks.find((tItem) => tItem.id === update.id);
                return (
                  <div
                    key={update.id}
                    className="px-3 py-2 text-xs flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0 overflow-hidden">
                      <span
                        className={`font-medium shrink-0 ${
                          update.action === 'create'
                            ? 'text-[var(--ok)]'
                            : update.action === 'update'
                              ? 'text-[var(--accent)]'
                              : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {actionLabel[update.action]}
                      </span>
                      <span className="font-mono text-[var(--ink-muted)] shrink-0" dir="ltr">{update.lo}</span>
                      <span className="text-[var(--ink)] truncate block min-w-0">
                        {formatCleanTaskTitle(update.title)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[var(--ink-muted)] shrink-0 tabular-nums">
                      {existingTask && existingTask.due_date !== update.due_date && (
                        <span className="line-through opacity-60">
                          {formatDayDisplay(existingTask.due_date).short}
                        </span>
                      )}
                      <span className="text-[var(--ink-sec)]">
                        {formatDayDisplay(update.due_date).short}
                      </span>
                    </div>
                  </div>
                );
              },
            )}
          </div>

          {agentOutput.task_updates.length > 8 && (
            <button
              type="button"
              onClick={() => setShowAllPreviewItems((v) => !v)}
              className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
            >
              {showAllPreviewItems
                ? t('Show compact view', 'عرض مختصر')
                : t(`Show all tasks (${agentOutput.task_updates.length})`, `عرض كل المهام (${agentOutput.task_updates.length})`)}
            </button>
          )}
        </section>
      )}

      {/* Clean Navigation Tabs & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div
          role="tablist"
          aria-label={t('Study planner sections', 'أقسام جدول المذاكرة')}
          className="grid grid-cols-3 sm:inline-flex items-center p-1 bg-[var(--subtle)] border border-[var(--border)] rounded-[6px] w-full sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'schedule'}
            onClick={() => setSectionTab('schedule')}
            className={`px-2 sm:px-3.5 py-1.5 text-[11px] sm:text-sm font-medium rounded-[4px] transition-colors truncate cursor-pointer ${
              sectionTab === 'schedule'
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                : 'text-[var(--ink-sec)] hover:text-[var(--ink)]'
            }`}
          >
            {t(`Schedule (${tasks.length})`, `الجدول (${tasks.length})`)}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'proposal'}
            onClick={() => setSectionTab('proposal')}
            className={`px-2 sm:px-3.5 py-1.5 text-[11px] sm:text-sm font-medium rounded-[4px] transition-colors truncate cursor-pointer ${
              sectionTab === 'proposal'
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                : 'text-[var(--ink-sec)] hover:text-[var(--ink)]'
            }`}
          >
            {t('Preview', 'المقترح')}
            {agentOutput ? ` (${agentOutput.task_updates.length})` : ''}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'history'}
            onClick={() => setSectionTab('history')}
            className={`px-2 sm:px-3.5 py-1.5 text-[11px] sm:text-sm font-medium rounded-[4px] transition-colors truncate cursor-pointer ${
              sectionTab === 'history'
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                : 'text-[var(--ink-sec)] hover:text-[var(--ink)]'
            }`}
          >
            {t(`History (${planLogs.length})`, `السجل (${planLogs.length})`)}
          </button>
        </div>

        {sectionTab === 'schedule' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 text-xs">
              {(
                [
                  { id: 'all', label: t('All', 'الكل') },
                  { id: 'pending', label: t('Pending', 'قيد التنفيذ') },
                  { id: 'overdue', label: t(`Overdue (${taskSummary.overdue})`, `متأخرة (${taskSummary.overdue})`) },
                  { id: 'completed', label: t('Completed', 'مكتملة') },
                ] as Array<{ id: TaskFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTaskFilter(f.id)}
                  className={`px-2 py-1 rounded-[4px] transition-colors cursor-pointer ${
                    taskFilter === f.id
                      ? 'text-[var(--accent)] font-semibold bg-[var(--subtle)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {presentScheduleSubjects.length > 1 && (
              <select
                aria-label={t('Filter by subject', 'تصفية حسب المادة')}
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-[var(--surface)] border border-[var(--border)] rounded-[6px] text-[var(--ink-sec)] cursor-pointer"
              >
                <option value="all">{t('All Subjects', 'كل المواد')}</option>
                {presentScheduleSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {lang === 'ar' ? s.nameAr : s.nameEn} ({s.count})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[var(--ink-sec)] hover:text-[var(--ink)] bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--ink-muted)] rounded-[6px] transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('New Task', 'مهمة جديدة')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Collapsible Add Manual Task Form */}
      {showAddForm && sectionTab === 'schedule' && (
        <form
          onSubmit={handleAddManualTask}
          noValidate
          className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="min-w-0">
              <label htmlFor="manual-task-subject" className="block text-xs font-medium text-[var(--ink-sec)] mb-1">
                {t('Subject', 'المادة')}
              </label>
              <select
                id="manual-task-subject"
                value={newSubjectId}
                onChange={(e) => setNewSubjectId(e.target.value)}
                className="w-full max-w-full min-w-0 px-2.5 py-2 text-xs bg-[var(--bg)] border border-[var(--border)] focus:border-[var(--accent)] rounded-[6px]"
              >
                {STEM_G10_CURRICULUM.map((s) => (
                  <option key={s.id} value={s.id}>
                    {lang === 'ar' ? `${s.nameAr} (${s.nameEn})` : s.nameEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label htmlFor="manual-task-lo" className="block text-xs font-medium text-[var(--ink-sec)] mb-1">
                {t('Learning Outcome (LO)', 'ناتج التعلم (LO)')}
              </label>
              <select
                id="manual-task-lo"
                value={newLo}
                onChange={(e) => setNewLo(e.target.value)}
                dir="ltr"
                className="w-full max-w-full min-w-0 px-2.5 py-2 text-xs font-mono bg-[var(--bg)] border border-[var(--border)] focus:border-[var(--accent)] rounded-[6px]"
              >
                {selectedAddSubject.los.map((lo) => (
                  <option key={lo.code} value={lo.code}>
                    {lo.code} — {lo.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label htmlFor="manual-task-date" className="block text-xs font-medium text-[var(--ink-sec)] mb-1">
                {t('Scheduled Date', 'اليوم المحدد')}
              </label>
              <input
                id="manual-task-date"
                type="date"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                className="w-full max-w-full min-w-0 px-2.5 py-2 text-xs font-mono bg-[var(--bg)] border border-[var(--border)] focus:border-[var(--accent)] rounded-[6px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 min-w-0">
              <div className="min-w-0">
                <label htmlFor="manual-task-duration" className="block text-xs font-medium text-[var(--ink-sec)] mb-1">
                  {t('Duration (m)', 'المدة (د)')}
                </label>
                <input
                  id="manual-task-duration"
                  type="number"
                  min={5}
                  max={480}
                  step={5}
                  value={newDurationMin}
                  onChange={(e) => setNewDurationMin(Number(e.target.value) || 45)}
                  className="w-full max-w-full min-w-0 px-2.5 py-2 text-xs font-mono bg-[var(--bg)] border border-[var(--border)] focus:border-[var(--accent)] rounded-[6px]"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="manual-task-priority" className="block text-xs font-medium text-[var(--ink-sec)] mb-1">
                  {t('Priority', 'الأولوية')}
                </label>
                <select
                  id="manual-task-priority"
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as StudyTaskPriority)}
                  className="w-full max-w-full min-w-0 px-2 py-2 text-xs bg-[var(--bg)] border border-[var(--border)] focus:border-[var(--accent)] rounded-[6px]"
                >
                  <option value="high">{priorityLabel.high}</option>
                  <option value="medium">{priorityLabel.medium}</option>
                  <option value="low">{priorityLabel.low}</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
            <div className="flex-1">
              <label htmlFor="manual-task-title" className="block text-xs font-medium text-[var(--ink-sec)] mb-1">
                {t('Task Title', 'عنوان المهمة')}
              </label>
              <input
                id="manual-task-title"
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={t('e.g., Review Newton Laws & solve 15 MCQs (PH.1.03)', 'مثال: مراجعة قوانين نيوتن وحل 15 سؤالاً (PH.1.03)')}
                className="w-full px-3 py-2 text-sm bg-[var(--bg)] border border-[var(--border)] focus:border-[var(--accent)] rounded-[6px]"
              />
              {manualErrors.title && (
                <p role="alert" className="text-xs text-[var(--err)] mt-1">
                  {manualErrors.title}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3 py-2 text-xs font-medium text-[var(--ink-sec)] cursor-pointer"
              >
                {t('Cancel', 'إلغاء')}
              </button>
              <button
                type="submit"
                disabled={addingTask}
                className="px-4 py-2 text-xs font-semibold text-[#FFFFFF] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 rounded-[6px] whitespace-nowrap cursor-pointer"
              >
                {addingTask ? t('Saving...', 'جاري الحفظ...') : t('Save Task', 'حفظ المهمة')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 1: ORGANIZED DAY-BY-DAY SCHEDULE */}
      {sectionTab === 'schedule' && (
        <section className="space-y-4">
          {tasksLoading ? (
            <div className="py-12 text-center text-sm text-[var(--ink-muted)]">
              {t('Loading daily schedule...', 'جاري تحميل جدول الأيام...')}
            </div>
          ) : groupedSchedule.overdueItems.length === 0 && groupedSchedule.dayGroups.length === 0 ? (
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] py-12 px-6 text-center space-y-3">
              <Calendar className="w-8 h-8 mx-auto text-[var(--accent)]" strokeWidth={1.6} aria-hidden="true" />
              <h2 className="text-lg font-bold text-[var(--ink)]">
                {t('No study plan yet', 'لا توجد خطة مذاكرة بعد')}
              </h2>
              <p className="text-sm text-[var(--ink-sec)] max-w-md mx-auto leading-relaxed">
                {t(
                  `Create a balanced day-by-day plan covering all ${totalScopeLosCount} Grade 10 Learning Outcomes.`,
                  `أنشئ خطة متوازنة يوماً بيوم تغطي جميع نواتج التعلم (${totalScopeLosCount} LO) للصف الأول الثانوي.`,
                )}
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => handleRunAgent('generate')}
                  disabled={agentLoadingMode !== null}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-[#FFFFFF] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-[6px] cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>{t('Create Study Plan', 'إنشاء خطة مذاكرة')}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Dedicated Overdue Block */}
              {groupedSchedule.overdueItems.length > 0 && (
                <div className="bg-[var(--surface)] border border-[var(--err)]/35 rounded-[8px] overflow-hidden">
                  <div className="px-4 py-3 bg-[var(--err)]/6 border-b border-[var(--err)]/20 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--err)]">
                      {t(
                        `Overdue Tasks (${groupedSchedule.overdueItems.length})`,
                        `مهام متأخرة (${groupedSchedule.overdueItems.length})`,
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRunAgent('replan_overdue')}
                      disabled={agentLoadingMode !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#FFFFFF] bg-[var(--err)] hover:opacity-90 rounded-[6px] cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('Reschedule Now', 'إعادة جدولتها الآن')}</span>
                    </button>
                  </div>
                  <ul className="divide-y divide-[var(--border)]">
                    {groupedSchedule.overdueItems.map((task) => renderTaskRow(task, true))}
                  </ul>
                </div>
              )}

              {/* Day-by-Day Expand/Collapse Utility Bar when many days exist */}
              {groupedSchedule.dayGroups.length > 4 && (
                <div className="flex items-center justify-between text-xs text-[var(--ink-muted)] px-1">
                  <span>
                    {lang === 'ar' ? (
                      <>
                        موزّع على <strong className="text-[var(--ink-sec)]">{groupedSchedule.dayGroups.length} يوماً</strong> بالترتيب الزمني
                      </>
                    ) : (
                      <>
                        Distributed across <strong className="text-[var(--ink-sec)]">{groupedSchedule.dayGroups.length} days</strong> chronologically
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showAllDaysSchedule;
                      setShowAllDaysSchedule(next);
                      setExpandedDayKeys({});
                    }}
                    className="text-[var(--accent)] font-medium hover:underline cursor-pointer"
                  >
                    {showAllDaysSchedule
                      ? t('Compact view (first 3 days)', 'عرض مختصر (أول 3 أيام)')
                      : t(`Expand all days (${groupedSchedule.dayGroups.length})`, `فتح جميع الأيام (${groupedSchedule.dayGroups.length})`)}
                  </button>
                </div>
              )}

              {/* Chronological Day Cards */}
              {groupedSchedule.dayGroups.map((group, idx) => {
                const defaultOpen = showAllDaysSchedule || idx < 3 || groupedSchedule.dayGroups.length <= 4;
                const dayKey = `sched_${group.dateIso}`;
                const isOpen = expandedDayKeys[dayKey] !== undefined ? expandedDayKeys[dayKey] : defaultOpen;
                const fillPct = Math.min(100, Math.round((group.totalMinutes / Math.max(30, dailyCapacityMin)) * 100));
                const dayInfo = formatDayDisplay(group.dateIso);

                return (
                  <div
                    key={group.dateIso}
                    className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleDayOpen(dayKey, defaultOpen)}
                      aria-expanded={isOpen}
                      className="w-full px-4 py-3 bg-[var(--subtle)]/50 hover:bg-[var(--subtle)]/80 transition-colors flex flex-wrap items-center justify-between gap-2 text-start cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-semibold text-[var(--accent)] tabular-nums">
                          {t(`Day ${group.dayNumber}`, `اليوم ${group.dayNumber}`)}
                        </span>
                        <span aria-hidden="true" className="text-[var(--border)]">·</span>
                        <span className="text-sm font-bold text-[var(--ink)]">
                          {dayInfo.full}
                        </span>
                        {dayInfo.relative && (
                          <span
                            className={`text-xs font-medium ${
                              group.relativeLabel === 'اليوم'
                                ? 'text-[var(--accent)]'
                                : 'text-[var(--ok)]'
                            }`}
                          >
                            · {dayInfo.relative}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-xs text-[var(--ink-muted)] tabular-nums">
                        <span>{formatTaskCount(group.items.length)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[var(--ink-sec)]">
                          {formatDuration(group.totalMinutes)}
                        </span>
                        <div className="hidden sm:block w-14 h-1.5 bg-[var(--border)] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[var(--accent)] rounded-full"
                            style={{ width: `${fillPct}%` }}
                          />
                        </div>
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 text-[var(--ink-muted)]" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[var(--ink-muted)]" aria-hidden="true" />
                        )}
                      </div>
                    </button>

                    {isOpen && (
                      <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                        {group.items.map((task) => renderTaskRow(task, false))}
                      </ul>
                    )}
                  </div>
                );
              })}

              {/* Calm Revision Buffer Days Band */}
              {bufferRange && (
                <div className="px-4 py-3.5 bg-[var(--surface)] border border-dashed border-[var(--border)] rounded-[8px] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[var(--ok)]">
                      {t('Revision Buffer Days', 'أيام المراجعة الاحتياطية')}
                    </span>
                    <span aria-hidden="true" className="text-[var(--ink-muted)]">·</span>
                    <span className="text-[var(--ink-sec)]">
                      {lang === 'ar' ? bufferRange.labelAr : `${formatDayDisplay(bufferRange.startIso).short} – ${formatDayDisplay(bufferRange.endIso).short}`}
                    </span>
                  </div>
                  <span className="text-[var(--ink-muted)]">
                    {t(
                      `Reserved for full review and past exams before ${targetDateDisplay.short}`,
                      `مخصصة للمراجعة الشاملة وحل امتحانات سابقة قبل ${targetDateDisplay.short}`,
                    )}
                  </span>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* TAB 2: AI PROPOSAL VIEW (ALL LOs ORGANIZED DAY-BY-DAY) */}
      {sectionTab === 'proposal' && (
        <section className="space-y-4">
          {!agentOutput ? (
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] py-12 px-6 text-center space-y-3">
              <Sparkles className="w-8 h-8 mx-auto text-[var(--accent)]" strokeWidth={1.6} aria-hidden="true" />
              <h2 className="text-lg font-bold text-[var(--ink)]">
                {t('No draft plan yet', 'لا توجد خطة مقترحة بعد')}
              </h2>
              <p className="text-sm text-[var(--ink-sec)] max-w-md mx-auto leading-relaxed">
                {t(
                  'Generate a day-by-day draft here so you can review it before saving.',
                  'أنشئ مسودة خطة يومية هنا لتراجعها قبل حفظها.',
                )}
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => handleRunAgent('generate')}
                  disabled={agentLoadingMode !== null}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-[#FFFFFF] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-[6px] cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>{t('Create Study Plan', 'إنشاء خطة مذاكرة')}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Calm Proposal Summary Header */}
              <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                  <div className="space-y-1.5">
                    <h2 className="font-display text-lg font-bold text-[var(--ink)]">
                      {t(
                        `Complete Learning Outcomes Plan (${proposalUniqueLoCount} LOs)`,
                        `خطة كاملة لجميع نواتج التعلم (${proposalUniqueLoCount} LO)`,
                      )}
                    </h2>
                    <p className="text-sm text-[var(--ink-sec)] leading-relaxed">
                      {agentOutput.summary_ar}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSyncPreview(true)}
                    disabled={syncing}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#FFFFFF] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-[6px] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CloudUpload className="w-4 h-4" aria-hidden="true" />
                    <span>{t('Preview & Sync Now', 'معاينة ومزامنة الآن')}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border)] text-xs text-[var(--ink-muted)] tabular-nums">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>{t(`${groupedProposal.dayGroups.length} days`, `${groupedProposal.dayGroups.length} يوماً`)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTaskCount(agentOutput.task_updates.length)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t(`Covers ${proposalUniqueLoCount} LOs`, `تغطية ${proposalUniqueLoCount} ناتج تعلم`)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t(`Revision buffer: ${agentOutput.plan_meta.buffer_days}d`, `احتياطي المراجعة: ${agentOutput.plan_meta.buffer_days} يوم`)}</span>
                  </div>

                  {groupedProposal.dayGroups.length > 4 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showAllDaysProposal;
                        setShowAllDaysProposal(next);
                        setExpandedDayKeys({});
                      }}
                      className="text-[var(--accent)] font-medium hover:underline cursor-pointer"
                    >
                      {showAllDaysProposal
                        ? t('Compact view', 'عرض مختصر')
                        : t(`Expand all days (${groupedProposal.dayGroups.length})`, `فتح كل الأيام (${groupedProposal.dayGroups.length})`)}
                    </button>
                  )}
                </div>
              </div>

              {/* Proposed Tasks Grouped Cleanly Day-by-Day */}
              <div className="space-y-3">
                {groupedProposal.dayGroups.map((group, idx) => {
                  const defaultOpen = showAllDaysProposal || idx < 3 || groupedProposal.dayGroups.length <= 4;
                  const dayKey = `prop_${group.dateIso}`;
                  const isOpen = expandedDayKeys[dayKey] !== undefined ? expandedDayKeys[dayKey] : defaultOpen;
                  const dayInfo = formatDayDisplay(group.dateIso);

                  return (
                    <div
                      key={group.dateIso}
                      className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => toggleDayOpen(dayKey, defaultOpen)}
                        aria-expanded={isOpen}
                        className="w-full px-4 py-3 bg-[var(--subtle)]/50 hover:bg-[var(--subtle)]/80 transition-colors flex flex-wrap items-center justify-between gap-2 text-start cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="text-xs font-semibold text-[var(--accent)] tabular-nums">
                            {t(`Day ${group.dayNumber}`, `اليوم ${group.dayNumber}`)}
                          </span>
                          <span aria-hidden="true" className="text-[var(--border)]">·</span>
                          <span className="text-sm font-bold text-[var(--ink)]">{dayInfo.full}</span>
                          {dayInfo.relative && (
                            <span className="text-xs font-medium text-[var(--accent)]">
                              · {dayInfo.relative}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5 text-xs text-[var(--ink-muted)] tabular-nums">
                          <span>
                            {formatTaskCount(group.items.length)} · {formatDuration(group.totalMinutes)}
                          </span>
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-4 h-4" aria-hidden="true" />
                          )}
                        </div>
                      </button>

                      {isOpen && (
                        <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
                          {group.items.map((upd) => {
                            const subjId = findSubjectIdForLabel(upd.subject);
                            return (
                              <li
                                key={upd.id}
                                className="px-4 py-3 flex items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <SubjectLogoBadge subjectKey={subjId} size="xs" />
                                  <div className="min-w-0">
                                    <div className="text-sm font-semibold text-[var(--ink)] truncate sm:whitespace-normal">
                                      {formatCleanTaskTitle(upd.title)}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--ink-muted)] mt-0.5">
                                      <span>{upd.subject}</span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono text-[var(--ink-sec)]" dir="ltr">{upd.lo}</span>
                                      <span aria-hidden="true">·</span>
                                      <span className="tabular-nums">{formatDuration(upd.duration_min)}</span>
                                    </div>
                                  </div>
                                </div>

                                <span
                                  className={`text-xs shrink-0 ${
                                    upd.action === 'create'
                                      ? 'text-[var(--ok)]'
                                      : upd.action === 'update'
                                        ? 'text-[var(--accent)]'
                                        : 'text-[var(--ink-muted)]'
                                  }`}
                                >
                                  {actionLabel[upd.action]}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Revision Buffer Days Band */}
              {bufferRange && (
                <div className="px-4 py-3.5 bg-[var(--surface)] border border-dashed border-[var(--border)] rounded-[8px] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[var(--ok)]">
                      {t('Revision Buffer Days', 'أيام المراجعة الاحتياطية')}
                    </span>
                    <span aria-hidden="true" className="text-[var(--ink-muted)]">·</span>
                    <span className="text-[var(--ink-sec)]">
                      {lang === 'ar' ? bufferRange.labelAr : `${formatDayDisplay(bufferRange.startIso).short} – ${formatDayDisplay(bufferRange.endIso).short}`}
                    </span>
                  </div>
                  <span className="text-[var(--ink-muted)]">
                    {t(
                      `Reserved for comprehensive review before ${targetDateDisplay.short}`,
                      `محجوزة للمراجعة الشاملة قبل ${targetDateDisplay.short}`,
                    )}
                  </span>
                </div>
              )}

              {/* Exam Checkpoints */}
              {agentOutput.checkpoints.length > 0 && (
                <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] p-4 space-y-3">
                  <h3 className="text-sm font-bold text-[var(--ink)]">
                    {t(
                      `Past-Exam Checkpoints (${agentOutput.checkpoints.length})`,
                      `نقاط التحقق بالامتحانات السابقة (${agentOutput.checkpoints.length})`,
                    )}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {agentOutput.checkpoints.map((cp, idx) => {
                      const subjId = inferSubjectIdFromLo(cp.lo) ?? 'physics';
                      return (
                        <button
                          key={`${cp.lo}_${idx}`}
                          type="button"
                          onClick={() => onNavigatePlatform({ tab: 'exams', subjectId: subjId, lo: cp.lo })}
                          className="p-3 bg-[var(--bg)] border border-[var(--border)] hover:border-[var(--accent)] rounded-[6px] flex items-center justify-between gap-2 text-start transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <SubjectLogoBadge subjectKey={subjId} size="xs" />
                            <div className="min-w-0">
                              <div className="font-mono text-xs font-semibold text-[var(--ink)]" dir="ltr">{cp.lo}</div>
                              <div className="text-[11px] text-[var(--ink-muted)] truncate">
                                {cp.recommended_format}
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-[var(--ok)] tabular-nums shrink-0">
                            {cp.quiz_target_pct}%
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quiet Collapsible Notes / Assumptions Drawer */}
              {agentOutput.plan_meta.assumptions.length > 0 && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowNotesDrawer((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    {showNotesDrawer ? (
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {t(
                        `Plan Notes (${agentOutput.plan_meta.assumptions.length})`,
                        `ملاحظات الخطة (${agentOutput.plan_meta.assumptions.length})`,
                      )}
                    </span>
                  </button>

                  {showNotesDrawer && (
                    <div className="mt-2 bg-[var(--surface)] border border-[var(--border)] rounded-[8px] p-4">
                      <ul className="space-y-1.5 text-xs text-[var(--ink-sec)] list-disc ps-4 leading-relaxed">
                        {agentOutput.plan_meta.assumptions.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* TAB 3: SYNCED HISTORY */}
      {sectionTab === 'history' && (
        <section className="space-y-3">
          {planLogs.length === 0 ? (
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] py-12 px-6 text-center space-y-3">
              <p className="text-sm text-[var(--ink-sec)]">
                {t('No saved plans yet. Create and save your first study plan to see it here.', 'لا توجد خطط محفوظة بعد. أنشئ أول خطة مذاكرة واحفظها لتظهر هنا.')}
              </p>
              <button
                type="button"
                onClick={() => handleRunAgent('generate')}
                disabled={agentLoadingMode !== null}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-[#FFFFFF] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-[6px] cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>{t('Create Study Plan', 'إنشاء خطة مذاكرة')}</span>
              </button>
            </div>
          ) : (
            <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[8px] divide-y divide-[var(--border)]">
              {planLogs.map((log) => (
                <div key={log.id} className="p-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)] tabular-nums">
                    <span className="font-semibold text-[var(--ink)]">
                      {log.mode === 'replan_overdue'
                        ? t('Overdue Reschedule', 'إعادة جدولة المتأخر')
                        : t('Comprehensive All-LO Plan', 'خطة شاملة لجميع الـ LOs')}
                    </span>
                    <span>
                      {t(
                        `${formatTaskCount(log.task_updates_count)} · Target: ${log.target_date} · Buffer: ${log.buffer_days}d`,
                        `${formatTaskCountAr(log.task_updates_count)} · الهدف: ${log.target_date} · احتياطي: ${log.buffer_days} يوم`,
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--ink-sec)] leading-relaxed">{log.summary_ar}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
