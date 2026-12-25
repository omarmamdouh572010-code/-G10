import test from 'node:test';
import assert from 'node:assert/strict';
import { getSubjectBrand, SUBJECT_BRANDS } from './subjects';

test('all 14 STEMate G10 subjects have unique IDs, unique colors, and custom SVG logos', () => {
  assert.equal(SUBJECT_BRANDS.length, 14);

  const ids = new Set(SUBJECT_BRANDS.map((s) => s.id));
  const lightColors = new Set(SUBJECT_BRANDS.map((s) => s.lightColor));
  const svgs = new Set(SUBJECT_BRANDS.map((s) => s.svgInner));

  assert.equal(ids.size, 14);
  assert.equal(lightColors.size, 14);
  assert.equal(svgs.size, 14);

  for (const subject of SUBJECT_BRANDS) {
    assert.ok(subject.svgInner.length > 40, `Expected rich SVG markup for ${subject.id}`);
    assert.match(subject.lightColor, /^#[0-9A-Fa-f]{6}$/);
    assert.match(subject.darkColor, /^#[0-9A-Fa-f]{6}$/);
  }

  assert.equal(getSubjectBrand('physics').lightColor, '#06B6D4');
  assert.equal(getSubjectBrand('chemistry').lightColor, '#10B981');
  assert.equal(getSubjectBrand('biology').lightColor, '#22C55E');
  assert.equal(getSubjectBrand('geology').lightColor, '#F59E0B');
  assert.equal(getSubjectBrand('math').lightColor, '#8B5CF6');
  assert.equal(getSubjectBrand('capstone').lightColor, '#F43F5E');
});

test('getSubjectBrand resolves by subject id, English name, Arabic name, and leaderboard aliases', () => {
  assert.equal(getSubjectBrand('biology').id, 'biology');
  assert.equal(getSubjectBrand('Physics').id, 'physics');
  assert.equal(getSubjectBrand('الكيمياء').id, 'chemistry');
  assert.equal(getSubjectBrand('English C1').id, 'english');
  assert.equal(getSubjectBrand('Islamic Studies (البكالوريا)').id, 'islamic');
  assert.equal(getSubjectBrand('earth').id, 'geology');
  assert.equal(getSubjectBrand('Capstone & EDP').id, 'capstone');
});
