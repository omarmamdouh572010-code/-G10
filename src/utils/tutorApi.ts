/**
 * ============================================================================
 * عميل الواجهة الأمامية لخدمة المعلم الذكي (/api/ai-tutor/chat)
 * Client-side SSE streaming helper with CSRF header, optional Firebase Bearer
 * token, and AbortController cancellation.
 * ============================================================================
 */

import type { TutorHistoryTurn, TutorMode, TutorSubjectId } from './stemTutor';

export interface StreamTutorParams {
  message: string;
  mode: TutorMode;
  subjectId: TutorSubjectId;
  history: TutorHistoryTurn[];
  bearerToken?: string;
  signal?: AbortSignal;
  onDelta: (chunk: string) => void;
}

export interface StreamTutorResult {
  fullText: string;
  resolvedMode: TutorMode;
}

export async function streamTutorMessage(params: StreamTutorParams): Promise<StreamTutorResult> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (params.bearerToken) {
    headers.Authorization = `Bearer ${params.bearerToken}`;
  }

  const res = await fetch('/api/ai-tutor/chat', {
    method: 'POST',
    credentials: 'include',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      message: params.message,
      mode: params.mode,
      subjectId: params.subjectId,
      history: params.history,
    }),
  });

  if (!res.ok) {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const payload = (await res.json()) as { error?: string };
      throw new Error(payload.error || 'تعذّر الاتصال بالمعلم الذكي حالياً.');
    }
    throw new Error('تعذّر الاتصال بالمعلم الذكي حالياً.');
  }

  if (!res.body) {
    throw new Error('تعذّر قراءة تدفق الرد من المعلم الذكي.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';
  let resolvedMode: TutorMode = params.mode;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';

    for (const rawEvent of events) {
      const line = rawEvent
        .split('\n')
        .find((l) => l.startsWith('data: '));
      if (!line) continue;

      const jsonStr = line.slice(6).trim();
      if (!jsonStr) continue;

      let parsed: { delta?: string; done?: boolean; mode?: TutorMode; error?: string };
      try {
        parsed = JSON.parse(jsonStr) as { delta?: string; done?: boolean; mode?: TutorMode; error?: string };
      } catch {
        continue;
      }

      if (parsed.error) {
        throw new Error(parsed.error);
      }
      if (typeof parsed.delta === 'string' && parsed.delta.length > 0) {
        fullText += parsed.delta;
        params.onDelta(parsed.delta);
      }
      if (parsed.done && (parsed.mode === 'mcq_review' || parsed.mode === 'concept')) {
        resolvedMode = parsed.mode;
      }
    }
  }

  return { fullText, resolvedMode };
}
