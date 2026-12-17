import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, availabilityError, formatDuration, formatTime, monday, shiftDuration } from '../src/calendar.js';

test('a calendar week includes Sunday and can cross into a new year', () => {
  const start = monday('2027-01-03');
  assert.equal(start, '2026-12-28');
  assert.equal(addDays(start, 6), '2027-01-03');
  assert.equal(addDays(start, 7), '2027-01-04');
});

test('hours are summed before formatting and preserve minutes and seconds', () => {
  const shifts = [
    { start_time: '09:15:00', end_time: '12:00:30' },
    { start_time: '13:00:30', end_time: '17:45:00' },
  ];
  assert.equal(formatDuration(shifts.reduce((sum, shift) => sum + shiftDuration(shift), 0)), '7 ч 30 мин');
  assert.equal(formatDuration(shiftDuration(shifts[0])), '2 ч 45 мин 30 с');
  assert.equal(formatTime('09:15:00'), '09:15');
  assert.equal(formatTime('09:15:00.000001'), '09:15:00.000001');
});

function interval(start_time, end_time, weekday = 0) {
  return { weekday, start_time, end_time };
}

test('adjacent intervals and identical intervals on different days are accepted', () => {
  const rows = [
    interval('12:00', '15:00'),
    interval('09:00', '12:00'),
    interval('09:00', '12:00', 6),
  ];
  assert.equal(availabilityError(rows), null);
  assert.equal(availabilityError([]), null);
});

test('availability rejects malformed, reversed, overnight, and overlapping intervals', () => {
  assert.match(availabilityError([interval('09:70', '19:00')]), /формате/);
  assert.match(availabilityError([interval('08:00', '08:00')]), /позже/);
  assert.match(availabilityError([interval('22:00', '02:00')]), /позже/);
  assert.match(availabilityError([
    interval('09:00', '12:00:00.000001'),
    interval('12:00', '14:00'),
  ]), /пересекаются/);
});
