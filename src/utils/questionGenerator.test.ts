import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuestionGeneratorSystemInstruction,
  buildQuestionGeneratorUserPrompt,
  buildQuestionSummaryForDedup,
  parseAndValidateGeneratedQuestions,
  resolveGeneratorSubjectId,
  STEM_GENERATOR_SUBJECTS,
} from './questionGenerator';

test('STEM_GENERATOR_SUBJECTS covers all 7 official STEM Grade 10 subject groups and references', () => {
  const ids = STEM_GENERATOR_SUBJECTS.map((s) => s.id);
  assert.deepEqual(ids, [
    'physics',
    'chemistry',
    'biology',
    'geology',
    'math_mechanics',
    'cs',
    'capstone',
  ]);

  const physics = STEM_GENERATOR_SUBJECTS.find((s) => s.id === 'physics')!;
  const chemistry = STEM_GENERATOR_SUBJECTS.find((s) => s.id === 'chemistry')!;
  const biology = STEM_GENERATOR_SUBJECTS.find((s) => s.id === 'biology')!;
  const geology = STEM_GENERATOR_SUBJECTS.find((s) => s.id === 'geology')!;
  const capstone = STEM_GENERATOR_SUBJECTS.find((s) => s.id === 'capstone')!;

  assert.equal(physics.los.length, 7);
  assert.ok(chemistry.reference.includes('Zumdahl'));
  assert.ok(biology.reference.includes('Campbell'));
  assert.ok(geology.reference.includes('EarthComm'));
  assert.ok(geology.los.some((l) => l.code === 'GE.1.01'));
  assert.ok(capstone.los.some((l) => l.code === 'CAP.1.01'));
});

test('buildQuestionGeneratorSystemInstruction enforces strict STEM Grade 10 guardrails and LaTeX rules', () => {
  const instruction = buildQuestionGeneratorSystemInstruction();
  assert.ok(instruction.includes('Zumdahl'));
  assert.ok(instruction.includes('Campbell'));
  assert.ok(instruction.includes('EarthComm'));
  assert.ok(instruction.includes('Engineering Design Process (EDP)'));
  assert.ok(instruction.includes('Thanawiya Amma'));
  assert.ok(instruction.includes('LaTeX'));
});

test('buildQuestionGeneratorUserPrompt includes previous session questions for deduplication', () => {
  const prompt = buildQuestionGeneratorUserPrompt({
    subjectId: 'physics',
    loCode: 'PH.1.02',
    difficulty: 'Hard',
    batchSize: 5,
    previousQuestions: ['[PH.1.02] A ball is dropped from a 45 m tower...'],
  });

  assert.ok(prompt.includes('PH.1.02'));
  assert.ok(prompt.includes('Hard'));
  assert.ok(prompt.includes('A ball is dropped from a 45 m tower'));
});

test('parseAndValidateGeneratedQuestions validates strict JSON schema, strips correct_index from distractor_analysis, and deduplicates', () => {
  const rawJson = JSON.stringify([
    {
      id: 'q1',
      subject: 'Physics',
      lo_code: 'PH.1.02',
      difficulty: 'Medium',
      question: 'An object starts from rest and accelerates at $a = 4\\text{ m/s}^2$ for $3\\text{ s}$. What is its displacement?',
      options: ['A) $6\\text{ m}$', 'B) $12\\text{ m}$', 'C) $18\\text{ m}$', 'D) $36\\text{ m}$'],
      correct_index: 2,
      explanation: 'Using $\\Delta x = v_i t + \\frac{1}{2}at^2 = 0 + 0.5(4)(3^2) = 18\\text{ m}$.',
      distractor_analysis: {
        '0': 'Forgets to square the time and divides by 2.',
        '1': 'Computes final velocity $v_f = at = 12\\text{ m/s}$ instead of displacement.',
        '2': 'Correct answer should be excluded from distractor_analysis.',
        '3': 'Omits the $\\frac{1}{2}$ factor in $\\frac{1}{2}at^2$.',
      },
    },
    {
      id: 'q_dup',
      subject: 'Physics',
      lo_code: 'PH.1.02',
      difficulty: 'Medium',
      question: 'An object starts from rest and accelerates at $a = 4\\text{ m/s}^2$ for $3\\text{ s}$. What is its displacement?',
      options: ['6 m', '12 m', '18 m', '36 m'],
      correct_index: 2,
      explanation: 'Duplicate stem should be filtered out.',
      distractor_analysis: { '0': 'Wrong', '1': 'Wrong', '3': 'Wrong' },
    },
  ]);

  const result = parseAndValidateGeneratedQuestions(rawJson, {
    subjectId: 'physics',
    loCode: 'PH.1.02',
    difficulty: 'Medium',
    previousQuestions: [],
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.questions.length, 1);
  const q = result.questions[0];
  assert.equal(q.subject, 'Physics');
  assert.equal(q.lo_code, 'PH.1.02');
  assert.equal(q.correct_index, 2);
  assert.equal(q.options[2], '$18\\text{ m}$');
  assert.equal('2' in q.distractor_analysis, false);
  assert.deepEqual(Object.keys(q.distractor_analysis).sort(), ['0', '1', '3']);
  assert.ok(buildQuestionSummaryForDedup(q).startsWith('[PH.1.02]'));
});

test('resolveGeneratorSubjectId maps legacy dashboard subject keys cleanly', () => {
  assert.equal(resolveGeneratorSubjectId('math'), 'math_mechanics');
  assert.equal(resolveGeneratorSubjectId('mechanics'), 'math_mechanics');
  assert.equal(resolveGeneratorSubjectId('earth'), 'geology');
  assert.equal(resolveGeneratorSubjectId('capstone'), 'capstone');
  assert.equal(resolveGeneratorSubjectId('unknown'), 'physics');
});
