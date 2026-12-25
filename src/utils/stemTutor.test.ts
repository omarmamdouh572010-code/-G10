import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectMcqInput,
  extractLoCodes,
  formatMcqPrompt,
  parseInlineLeaf,
  parseTutorBlocks,
  parseTutorInline,
} from './stemTutor';
import {
  buildStemTutorSystemInstruction,
  normalizeTutorRequestPayload,
  StemTutorServiceError,
} from '../../server/stemTutorService';

test('detectMcqInput accurately identifies Latin and Arabic MCQ prompts while ignoring concept questions', () => {
  const latinMcq = `Which quantity is conserved in an elastic collision?
A) Momentum only
B) Kinetic energy only
C) Both momentum and kinetic energy
D) Neither`;
  assert.equal(detectMcqInput(latinMcq), true);

  const arabicMcq = `ما نوع الرابطة في جزيء NaCl؟
أ) تساهمية قطبية
ب) أيونية
ج) فلزية
د) هيدروجينية`;
  assert.equal(detectMcqInput(arabicMcq), true);

  assert.equal(detectMcqInput('اشرحلي الفرق بين Stress و Strain في PH.1.06'), false);
});

test('formatMcqPrompt composes clean structured prompt with optional chosen answer', () => {
  const formatted = formatMcqPrompt({
    question: 'What is the SI unit of Young’s Modulus?',
    optionA: 'N/m',
    optionB: 'N/m^2 (Pa)',
    optionC: 'Joule',
    optionD: 'Watt',
    studentChoice: 'A',
  });
  assert.match(formatted, /Young’s Modulus/);
  assert.match(formatted, /A\) N\/m/);
  assert.match(formatted, /B\) N\/m\^2 \(Pa\)/);
  assert.match(formatted, /A$/);
});

test('extractLoCodes extracts deduplicated Grade 10 STEM LO codes with accurate subject mapping', () => {
  const text = 'راجع PH.1.06 و CH.1.03 ثم طبّق على BI.1.03 و PH.1.06 مرة أخرى مع ES.1.05.';
  const codes = extractLoCodes(text);
  assert.deepEqual(codes, [
    { code: 'PH.1.06', subjectId: 'physics' },
    { code: 'CH.1.03', subjectId: 'chemistry' },
    { code: 'BI.1.03', subjectId: 'biology' },
    { code: 'ES.1.05', subjectId: 'geology' },
  ]);
});

test('parseTutorInline and parseTutorBlocks parse headings, lists, bold, inline LaTeX, and block LaTeX', () => {
  const inline = parseTutorInline('قانون **Newton** هو $F = ma$ في `PH.1.03`.');
  assert.deepEqual(inline, [
    { type: 'text', value: 'قانون ' },
    { type: 'bold', value: 'Newton' },
    { type: 'text', value: ' هو ' },
    { type: 'inline_math', value: 'F = ma' },
    { type: 'text', value: ' في ' },
    { type: 'code', value: 'PH.1.03' },
    { type: 'text', value: '.' },
  ]);

  const md = [
    '## 1. Verdict',
    'الإجابة **B ($5\\text{ m/s}^2$)** صحيحة.',
    '---',
    '$$Y = \\frac{\\sigma}{\\epsilon}$$',
    '- نقطة أولى',
    '- نقطة ثانية',
    '1. خطوة 1',
    '2. خطوة 2',
  ].join('\n');

  const blocks = parseTutorBlocks(md);
  assert.equal(blocks[0]?.type, 'heading');
  assert.equal(blocks[1]?.type, 'paragraph');
  assert.equal(blocks[2]?.type, 'divider');
  assert.equal(blocks[3]?.type, 'math_block');
  if (blocks[3]?.type === 'math_block') {
    assert.equal(blocks[3].value, 'Y = \\frac{\\sigma}{\\epsilon}');
  }
  assert.equal(blocks[4]?.type, 'unordered_list');
  assert.equal(blocks[5]?.type, 'ordered_list');

  const nested = parseInlineLeaf('B ($5\\text{ m/s}^2$)');
  assert.deepEqual(nested, [
    { type: 'text', value: 'B (' },
    { type: 'inline_math', value: '5\\text{ m/s}^2' },
    { type: 'text', value: ')' },
  ]);
});

test('buildStemTutorSystemInstruction enforces exact STEM Egypt guardrails, references, and MCQ structure', () => {
  const instruction = buildStemTutorSystemInstruction('chemistry', 'mcq_review');
  assert.match(instruction, /STEM Egypt AI Tutor/);
  assert.match(instruction, /STEMate/);
  assert.match(instruction, /Zumdahl/);
  assert.match(instruction, /Campbell/);
  assert.match(instruction, /EarthComm/);
  assert.match(instruction, /SketchUp/);
  assert.match(
    instruction,
    /أنا هنا لمساعدتك في كل ما يخص منهج ودراسة مدارس ستيم \(STEM\) ومشاريع الـ Capstone فقط/,
  );
  assert.match(instruction, /Distractor Analysis/);
  assert.match(instruction, /ACTIVE MODE: MCQ Review & Error Analysis Mode/);
});

test('normalizeTutorRequestPayload rejects empty input and auto-detects pasted MCQs', () => {
  assert.throws(
    () => normalizeTutorRequestPayload({ message: '   ' }),
    (err: unknown) => err instanceof StemTutorServiceError && err.status === 400,
  );

  const normalized = normalizeTutorRequestPayload({
    message: 'Q: Which orbital has l = 1?\nA) s\nB) p\nC) d\nD) f',
    mode: 'concept',
    subjectId: 'chemistry',
  });
  assert.equal(normalized.mode, 'mcq_review');
  assert.equal(normalized.subjectId, 'chemistry');
});
