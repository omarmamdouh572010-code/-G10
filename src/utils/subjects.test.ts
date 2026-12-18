import test from 'node:test';
import assert from 'node:assert/strict';
import { getSubjectBrand, SUBJECT_BRANDS } from './subjects';

test('all 13 STEM G10 subjects have unique IDs, unique colors, and custom SVG logos', () => {
  assert.equal(SUBJECT_BRANDS.length, 13);

  const ids = new Set(SUBJECT_BRANDS.map((s) => s.id));
  const lightColors = new Set(SUBJECT_BRANDS.map((s) => s.lightColor));
  const svgs = new Set(SUBJECT_BRANDS.map((s) => s.svgInner));

  assert.equal(ids.size, 13);
  assert.equal(lightColors.size, 13);
  assert.equal(svgs.size, 13);

  for (const subject of SUBJECT_BRANDS) {
    assert.ok(subject.svgInner.length > 40, `Expected rich SVG markup for ${subject.id}`);
    assert.match(subject.lightColor, /^#[0-9A-Fa-f]{6}$/);
    assert.match(subject.darkColor, /^#[0-9A-Fa-f]{6}$/);
  }
});

test('getSubjectBrand resolves by subject id, English name, Arabic name, and leaderboard aliases', () => {
  assert.equal(getSubjectBrand('biology').id, 'biology');
  assert.equal(getSubjectBrand('Physics').id, 'physics');
  assert.equal(getSubjectBrand('الكيمياء').id, 'chemistry');
  assert.equal(getSubjectBrand('English C1').id, 'english');
  assert.equal(getSubjectBrand('Islamic Studies (البكالوريا)').id, 'islamic');
  assert.equal(getSubjectBrand('earth').id, 'geology');
});
