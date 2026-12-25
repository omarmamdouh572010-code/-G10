import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

interface AuditQuestion {
  id: string;
  lo: string;
  q: string;
  options: string[];
  answer: number;
  exp: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
}

interface AuditSubject {
  id: string;
  nameAr: string;
  nameEn: string;
  questions: AuditQuestion[];
}

const HTML_FILE = path.resolve(process.cwd(), 'public/assets/aistudio/STEM_G10_Final_Complete_426a8e81.html');
const html = fs.readFileSync(HTML_FILE, 'utf8');

function extractConst<T>(startMarker: string, endMarker: string, varName: string): T {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker);
  assert.ok(start !== -1 && end !== -1 && end > start, `Markers not found for ${varName}`);
  const snippet = html.slice(start, end);
  const sandbox: Record<string, unknown> = {};
  vm.runInNewContext(`${snippet}\nthis.__VAL = ${varName};`, sandbox);
  return sandbox.__VAL as T;
}

const SUBJECTS = extractConst<AuditSubject[]>(
  '    const SUBJECTS = [',
  '\n    // =========================================================================\n    // 1B. ENGLISH EXTRA BANKS',
  'SUBJECTS',
);

const STUDY_NOTES = extractConst<Record<string, unknown[]>>(
  '    const STUDY_NOTES = {',
  '\n    const GRAMMAR_CHALLENGE = {',
  'STUDY_NOTES',
);

const CHECKLIST_SUBJECTS = extractConst<Array<{ id: string; los: Array<{ id: string }> }>>(
  '    const CHECKLIST_SUBJECTS = [',
  '\n    const VIDEO_LIBRARY = {',
  'CHECKLIST_SUBJECTS',
);

test('question bank has 14 authentic STEM Grade 10 subjects and 868 total questions', () => {
  assert.equal(SUBJECTS.length, 14);
  const ids = SUBJECTS.map((s) => s.id);
  assert.ok(ids.includes('cs'));
  assert.ok(ids.includes('capstone'));
  assert.ok(ids.includes('physics'));
  assert.ok(ids.includes('chemistry'));
  assert.ok(ids.includes('biology'));
  assert.ok(ids.includes('geology'));
  assert.ok(ids.includes('math'));
  assert.ok(ids.includes('mechanics'));

  const totalQuestions = SUBJECTS.reduce((sum, s) => sum + s.questions.length, 0);
  assert.equal(totalQuestions, 868);
  assert.equal(CHECKLIST_SUBJECTS.length, 14);
});

test('no Baccalaureate or legacy MS-Office / generic ICT strings remain in question bank or study notes', () => {
  assert.equal(html.includes('البكالوريا'), false);
  assert.equal(html.includes('بكالوريا'), false);
  assert.equal(html.includes('Baccalaureate'), false);

  const cs = SUBJECTS.find((s) => s.id === 'cs');
  assert.ok(cs);
  const csBlob = JSON.stringify(cs) + JSON.stringify(STUDY_NOTES.cs);
  assert.equal(csBlob.includes('Slide Sorter'), false);
  assert.equal(csBlob.includes('PowerPoint'), false);
  assert.equal(csBlob.includes('=AVERAGE('), false);

  // Must contain authentic STEM Grade 10 CS topics from attached sheets + syllabus
  for (const term of ['SketchUp', 'LayOut', 'Follow Me', 'Push/Pull', 'hexadecimal', 'nibble', '2026', 'flowchart', 'De Morgan', 'Binary Search']) {
    assert.ok(csBlob.toLowerCase().includes(term.toLowerCase()), `CS bank missing expected term: ${term}`);
  }
});

test('Capstone & EDP subject has 40 scenario-based questions across CAP.1.01-CAP.1.04', () => {
  const cap = SUBJECTS.find((s) => s.id === 'capstone');
  assert.ok(cap);
  assert.equal(cap.questions.length, 40);
  const los = new Set(cap.questions.map((q) => q.lo));
  assert.deepEqual([...los].sort(), ['CAP.1.01', 'CAP.1.02', 'CAP.1.03', 'CAP.1.04']);
  assert.ok(Array.isArray(STUDY_NOTES.capstone) && STUDY_NOTES.capstone.length === 4);
});

test('every question across all 14 subjects has valid difficulty, 4 options, valid answer index, and non-empty explanation', () => {
  const diffCounts = { Easy: 0, Medium: 0, Hard: 0 };
  for (const subj of SUBJECTS) {
    for (const q of subj.questions) {
      assert.ok(q.id && q.id.length > 0, `Missing id in ${subj.id}`);
      assert.ok(q.lo && q.lo.length > 0, `Missing lo in ${q.id}`);
      assert.ok(['Easy', 'Medium', 'Hard'].includes(q.difficulty), `Invalid difficulty on ${q.id}: ${q.difficulty}`);
      diffCounts[q.difficulty]++;
      assert.equal(Array.isArray(q.options) ? q.options.length : 0, 4, `Expected 4 options on ${q.id}`);
      assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3, `Invalid answer on ${q.id}`);
      assert.ok(typeof q.exp === 'string' && q.exp.trim().length >= 20, `Explanation too short on ${q.id}`);
    }
  }
  assert.ok(diffCounts.Easy > 100);
  assert.ok(diffCounts.Medium > 100);
  assert.ok(diffCounts.Hard > 50);
});

test('LaTeX equations ($...$) are formatted across core STEM subjects', () => {
  for (const id of ['physics', 'chemistry', 'math', 'mechanics', 'cs', 'capstone']) {
    const subj = SUBJECTS.find((s) => s.id === id);
    assert.ok(subj);
    const withLatex = subj.questions.filter(
      (q) => q.q.includes('$') || q.exp.includes('$') || q.options.some((o) => o.includes('$')),
    );
    assert.ok(withLatex.length >= 2, `Expected LaTeX formulas in ${id}, found ${withLatex.length}`);
  }
});
