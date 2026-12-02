import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIcs } from './ics.ts';
import { isMoodleDeadline, moodleBase, moodleCourse, moodleKind, moodleTitle, normalizeMoodleUrl } from './moodle-ics.ts';

// shaped like a real Moodle calendar export (German and English sites)
const ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Moodle Pty Ltd//NONSGML Moodle Version 2024100700//EN',
  'BEGIN:VEVENT', 'UID:101@moodle.uni.test', 'SUMMARY:Übungsblatt 3 ist fällig', 'CATEGORIES:Mathe für BWL',
  'DTSTART:20261210T225900Z', 'DTEND:20261210T225900Z', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:102@moodle.uni.test', 'SUMMARY:Quiz Kapitel 2 schließt', 'CATEGORIES:Statistik',
  'DTSTART:20261212T120000Z', 'DTEND:20261212T120000Z', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:103@moodle.uni.test', 'SUMMARY:Essay draft is due', 'CATEGORIES:Academic English',
  'DTSTART:20261214T100000Z', 'DTEND:20261214T100000Z', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:104@moodle.uni.test', 'SUMMARY:Vorlesung Gastvortrag', 'CATEGORIES:Mathe für BWL',
  'DTSTART:20261211T090000Z', 'DTEND:20261211T103000Z', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

test('due dates become tasks, everything else stays an appointment', () => {
  const ev = parseIcs(ICS, 'Europe/Vienna');
  const deadlines = ev.filter(isMoodleDeadline);
  assert.deepEqual(deadlines.map(e => moodleTitle(e.summary)), ['Übungsblatt 3', 'Quiz Kapitel 2', 'Essay draft']);
  assert.deepEqual(deadlines.map(e => moodleKind(e.summary)), ['hausuebung', 'test', 'hausuebung']);
  assert.deepEqual(deadlines.map(moodleCourse), ['Mathe für BWL', 'Statistik', 'Academic English']);
  assert.deepEqual(ev.filter(e => !isMoodleDeadline(e)).map(e => e.summary), ['Vorlesung Gastvortrag']);
});

test('only the Moodle export link is accepted – and widened to all courses', () => {
  const u = normalizeMoodleUrl('webcal://moodle.uni.test/calendar/export_execute.php?userid=7&authtoken=abc&preset_what=courses&preset_time=weeknow');
  assert.equal(u.protocol, 'https:');
  assert.equal(u.searchParams.get('preset_what'), 'all');
  assert.equal(u.searchParams.get('preset_time'), 'recentupcoming');
  for (const bad of ['https://moodle.uni.test/my/', 'http://moodle.uni.test/calendar/export_execute.php?userid=7&authtoken=abc',
    'https://moodle.uni.test/calendar/export_execute.php?userid=7', 'https://user:pw@moodle.uni.test/calendar/export_execute.php?userid=7&authtoken=abc'])
    assert.throws(() => normalizeMoodleUrl(bad), bad);
});

test('moodleBase: web service root from the calendar link (also in a sub folder)', () => {
  assert.equal(moodleBase('https://moodle.uni.test/calendar/export_execute.php?userid=7&authtoken=abc'), 'https://moodle.uni.test');
  assert.equal(moodleBase('https://elearning.schule.test/moodle/calendar/export_execute.php?userid=7&authtoken=abc'), 'https://elearning.schule.test/moodle');
});
