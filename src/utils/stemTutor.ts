/**
 * ============================================================================
 * منطق وأدوات المعلم الذكي لمنصة STEMate (STEM Egypt Grade 10 AI Tutor)
 * Pure shared logic: curriculum scope, MCQ detection & formatting, LO extraction,
 * and safe Markdown + LaTeX ($...$ / $$...$$) parsing (zero DOM/Node dependencies).
 * ============================================================================
 */

export type TutorMode = 'concept' | 'mcq_review';

export type TutorSubjectId =
  | 'all'
  | 'physics'
  | 'chemistry'
  | 'biology'
  | 'geology'
  | 'math_mechanics'
  | 'cs'
  | 'languages'
  | 'capstone';

export interface TutorSubjectOption {
  id: TutorSubjectId;
  labelAr: string;
  labelEn: string;
  referenceHint: string;
}

export interface TutorHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface McqStructuredInput {
  question: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  studentChoice: '' | 'A' | 'B' | 'C' | 'D';
}

export interface TutorStarterPrompt {
  id: string;
  mode: TutorMode;
  subjectId: TutorSubjectId;
  titleEn: string;
  subtitleEn: string;
  titleAr: string;
  subtitleAr: string;
  prompt: string;
  promptEn: string;
}

export const STEM_TUTOR_SUBJECTS: readonly TutorSubjectOption[] = [
  { id: 'all', labelAr: 'كل المواد (تلقائي)', labelEn: 'All Subjects', referenceHint: 'Grade 10 STEM Egypt' },
  { id: 'physics', labelAr: 'الفيزياء', labelEn: 'Physics', referenceHint: '7 LOs · Mechanics & Elasticity' },
  { id: 'chemistry', labelAr: 'الكيمياء', labelEn: 'Chemistry', referenceHint: 'Zumdahl Chemistry' },
  { id: 'biology', labelAr: 'الأحياء', labelEn: 'Biology', referenceHint: 'Campbell Biology' },
  { id: 'geology', labelAr: 'الجيولوجيا', labelEn: 'Geology', referenceHint: 'EarthComm' },
  { id: 'math_mechanics', labelAr: 'الرياضيات والميكانيكا', labelEn: 'Math & Mechanics', referenceHint: 'Functions, Vectors & Statics' },
  { id: 'cs', labelAr: 'الكمبيوتر والبرمجة', labelEn: 'Computer Science', referenceHint: 'SketchUp, Number Systems & Logic' },
  { id: 'languages', labelAr: 'اللغات', labelEn: 'Languages', referenceHint: 'Arabic, English & Deutsch A1 / French' },
  { id: 'capstone', labelAr: 'مشروع الـ Capstone', labelEn: 'Capstone & EDP', referenceHint: 'EDP, Portfolio, Poster & Research' },
] as const;

export const STEM_TUTOR_STARTERS: readonly TutorStarterPrompt[] = [
  {
    id: 'ph_stress_strain',
    mode: 'concept',
    subjectId: 'physics',
    titleEn: 'Explain Young’s Modulus (PH.1.06)',
    subtitleEn: 'Physics · Stress vs. Strain in simple steps',
    titleAr: 'شرح Young’s Modulus و PH.1.06',
    subtitleAr: 'الفيزياء · فرق Stress و Strain ببساطة',
    prompt: 'اشرحلي PH.1.06 بطريقة بسيطة: إيه الفرق بين Stress و Strain وإزاي أحسب Young’s Modulus في مسائل الامتحان؟',
    promptEn: 'Explain PH.1.06 simply: what is the difference between Stress and Strain, and how do I calculate Young’s Modulus on an exam?',
  },
  {
    id: 'ch_quantum',
    mode: 'concept',
    subjectId: 'chemistry',
    titleEn: 'Quantum Numbers (CH.1.03)',
    subtitleEn: 'Chemistry · n, l, ml, ms with a quick example',
    titleAr: 'أعداد الكم في Zumdahl (CH.1.03)',
    subtitleAr: 'الكيمياء · Quantum Numbers بمثال سريع',
    prompt: 'ممكن تشرحلي الأربعة Quantum Numbers (n, l, ml, ms) من Zumdahl بأسلوب مبسط مع مثال سريع؟',
    promptEn: 'Can you explain the four Quantum Numbers (n, l, ml, ms) from Zumdahl in simple steps with a quick example?',
  },
  {
    id: 'mcq_sample',
    mode: 'mcq_review',
    subjectId: 'biology',
    titleEn: 'Check a Biology MCQ (BI.1.03)',
    subtitleEn: 'Biology · Osmosis & cell membrane review',
    titleAr: 'راجع سؤال MCQ في الأحياء (BI.1.03)',
    subtitleAr: 'الأحياء · تحليل الإجابة وأخطاء الاختيارات',
    prompt: [
      'A red blood cell is placed in a hypertonic NaCl solution. What will happen to the cell?',
      'A) Water moves into the cell and it lyses',
      'B) Water moves out of the cell and it shrivels (crenates)',
      'C) Solute moves freely across the phospholipid bilayer until equilibrium',
      'D) There is no net movement of water',
      'إجابتي: A',
    ].join('\n'),
    promptEn: [
      'A red blood cell is placed in a hypertonic NaCl solution. What will happen to the cell?',
      'A) Water moves into the cell and it lyses',
      'B) Water moves out of the cell and it shrivels (crenates)',
      'C) Solute moves freely across the phospholipid bilayer until equilibrium',
      'D) There is no net movement of water',
      'My answer: A',
    ].join('\n'),
  },
  {
    id: 'capstone_edp',
    mode: 'concept',
    subjectId: 'capstone',
    titleEn: 'Capstone EDP Portfolio Tips',
    subtitleEn: 'Capstone · Prior Solutions & Material Selection',
    titleAr: 'نصائح الـ Capstone و الـ EDP',
    subtitleAr: 'Capstone · كتابة Prior Solutions و Material Selection',
    prompt: 'إزاي أكتب جزء Prior Solutions و Material Selection في الـ Capstone Portfolio صح من غير ما أقع في أخطاء التقييم؟',
    promptEn: 'How should I structure the Prior Solutions and Material Selection sections in my Capstone Portfolio to avoid common rubric mistakes?',
  },
] as const;

const LO_CODE_REGEX = /\b(PH|CH|BI|ES|MA|ME|CS|CAP|AR|EN|DE|FR|SS|IS)\.1\.\d{2}\b/g;

const LO_PREFIX_TO_SUBJECT_ID: Record<string, string> = {
  PH: 'physics',
  CH: 'chemistry',
  BI: 'biology',
  ES: 'geology',
  MA: 'math',
  ME: 'mechanics',
  CS: 'cs',
  CAP: 'capstone',
  AR: 'arabic',
  EN: 'english',
  DE: 'german',
  FR: 'french',
  SS: 'social',
  IS: 'islamic',
};

/**
 * Extract unique valid STEM Grade 10 Learning Outcome codes (e.g. PH.1.02, CH.1.04, CAP.1.01)
 * from any text block so the UI can link students directly to the LO on the platform.
 */
export function extractLoCodes(text: string): Array<{ code: string; subjectId: string }> {
  const seen = new Set<string>();
  const results: Array<{ code: string; subjectId: string }> = [];
  const matches = text.match(LO_CODE_REGEX) ?? [];

  for (const code of matches) {
    if (seen.has(code)) continue;
    seen.add(code);
    const prefix = code.split('.')[0];
    const subjectId = LO_PREFIX_TO_SUBJECT_ID[prefix] ?? 'physics';
    results.push({ code, subjectId });
  }
  return results;
}

/**
 * Heuristic detector for pasted Multiple-Choice Questions (MCQs) with labeled options
 * (A/B/C/D or أ/ب/ج/د), so the tutor automatically applies the 5-step MCQ Review Mode.
 */
export function detectMcqInput(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 20) return false;
  const latinOptions = trimmed.match(/(?:^|\n|\s)[A-D][).:\-]\s+\S/gi) ?? [];
  if (latinOptions.length >= 3) return true;
  const arabicOptions = trimmed.match(/(?:^|\n|\s)[أابجد][).:\-]\s+\S/g) ?? [];
  if (arabicOptions.length >= 3) return true;
  return false;
}

/**
 * Build a clean structured MCQ review prompt from the dedicated MCQ Helper form fields.
 */
export function formatMcqPrompt(input: McqStructuredInput): string {
  const q = input.question.trim();
  const lines: string[] = [q];
  const entries: Array<[string, string]> = [
    ['A', input.optionA.trim()],
    ['B', input.optionB.trim()],
    ['C', input.optionC.trim()],
    ['D', input.optionD.trim()],
  ];
  for (const [label, val] of entries) {
    if (val) lines.push(`${label}) ${val}`);
  }
  if (input.studentChoice) {
    lines.push(`إجابتي المختارة / My chosen answer: ${input.studentChoice}`);
  }
  return lines.join('\n');
}

// ── Pure Safe Markdown + LaTeX AST Parser (Zero raw HTML injection) ──────────

export type TutorInlineNode =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'code'; value: string }
  | { type: 'inline_math'; value: string };

export type TutorBlockNode =
  | { type: 'heading'; level: 1 | 2 | 3; children: TutorInlineNode[] }
  | { type: 'paragraph'; children: TutorInlineNode[] }
  | { type: 'unordered_list'; items: TutorInlineNode[][] }
  | { type: 'ordered_list'; items: TutorInlineNode[][] }
  | { type: 'math_block'; value: string }
  | { type: 'code_block'; language: string; value: string }
  | { type: 'divider' };

/**
 * Parse inline math ($...$) and inline code (`...`) nested inside bold/italic spans.
 */
export function parseInlineLeaf(text: string): TutorInlineNode[] {
  const nodes: TutorInlineNode[] = [];
  const leafRegex = /(\$(?!\$)(?:\\.|[^$\n])+\$|`[^`\n]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = leafRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('$') && token.endsWith('$')) {
      nodes.push({ type: 'inline_math', value: token.slice(1, -1).trim() });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push({ type: 'code', value: token.slice(1, -1) });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return nodes.length > 0 ? nodes : [{ type: 'text', value: text }];
}

/**
 * Parse inline markdown tokens: inline math ($...$), code (`...`), bold (**...**), italic (*...*).
 */
export function parseTutorInline(text: string): TutorInlineNode[] {
  const nodes: TutorInlineNode[] = [];
  // Match inline math ($...$, avoiding $$ and empty $), inline code (`...`), bold (**...**), or italic (*...*)
  const tokenRegex =
    /(\$(?!\$)(?:\\.|[^$\n])+\$|`[^`\n]+`|\*\*[^*\n]+?\*\*|\*(?!\s)[^*\n]+?(?<!\s)\*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('$') && token.endsWith('$')) {
      nodes.push({ type: 'inline_math', value: token.slice(1, -1).trim() });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push({ type: 'code', value: token.slice(1, -1) });
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push({ type: 'bold', value: token.slice(2, -2) });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push({ type: 'italic', value: token.slice(1, -1) });
    } else {
      nodes.push({ type: 'text', value: token });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return nodes.length > 0 ? nodes : [{ type: 'text', value: text }];
}

/**
 * Parse structured tutor response markdown into block nodes supporting headings,
 * bullet/numbered lists, fenced code blocks, and display LaTeX math blocks ($$...$$).
 */
export function parseTutorBlocks(rawMarkdown: string): TutorBlockNode[] {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const blocks: TutorBlockNode[] = [];
  const lines = normalized.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule (---, ***, ___)
    if (/^[-*_]{3,}$/.test(trimmed)) {
      blocks.push({ type: 'divider' });
      i += 1;
      continue;
    }

    // Fenced code block ```lang ... ```
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing ```
      blocks.push({ type: 'code_block', language, value: codeLines.join('\n') });
      continue;
    }

    // Display math block: single-line $$ ... $$ or multi-line $$ \n ... \n $$
    if (trimmed.startsWith('$$')) {
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        blocks.push({ type: 'math_block', value: trimmed.slice(2, -2).trim() });
        i += 1;
        continue;
      }
      const mathLines: string[] = [];
      const firstRest = trimmed.slice(2).trim();
      if (firstRest) mathLines.push(firstRest);
      i += 1;
      while (i < lines.length) {
        const current = lines[i].trim();
        if (current.endsWith('$$')) {
          const before = current.slice(0, -2).trim();
          if (before) mathLines.push(before);
          i += 1;
          break;
        }
        mathLines.push(lines[i]);
        i += 1;
      }
      blocks.push({ type: 'math_block', value: mathLines.join('\n').trim() });
      continue;
    }

    // Heading (#, ##, ###)
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3;
      blocks.push({ type: 'heading', level, children: parseTutorInline(headingMatch[2].trim()) });
      i += 1;
      continue;
    }

    // Unordered list (- or * or •)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: TutorInlineNode[][] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(parseTutorInline(lines[i].trim().replace(/^[-*•]\s+/, '')));
        i += 1;
      }
      blocks.push({ type: 'unordered_list', items });
      continue;
    }

    // Ordered list (1. 2. ...)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: TutorInlineNode[][] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(parseTutorInline(lines[i].trim().replace(/^\d+[.)]\s+/, '')));
        i += 1;
      }
      blocks.push({ type: 'ordered_list', items });
      continue;
    }

    // Regular paragraph (merge consecutive plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('$$') &&
      !/^[-*_]{3,}$/.test(lines[i].trim()) &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', children: parseTutorInline(paraLines.join(' ')) });
    }
  }

  return blocks;
}
