import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WEEKDAYS_SHORT, addDays, formatTime, formatWeekRange, hoursBetween,
  localISO, monday, prettyDate, startOfWeekFromISO, today,
} from '../src/calendar.js';
import { ApiError } from '../src/api.js';
import { groupByShift } from '../src/generate.js';
import { normalizeStatsRows } from '../src/stats.js';

test('calendar: monday возвращает понедельник недели', () => {
  assert.equal(monday('2026-12-14'), '2026-12-14'); // понедельник
  assert.equal(monday('2026-12-17'), '2026-12-14'); // четверг → пн
  assert.equal(monday('2026-12-20'), '2026-12-14'); // воскресенье → пн
});

test('calendar: startOfWeekFromISO — алиас monday', () => {
  assert.equal(startOfWeekFromISO('2026-12-17'), '2026-12-14');
});

test('calendar: addDays корректно переходит через границу месяца/года', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2026-12-01', -1), '2026-11-30');
});

test('calendar: localISO от Date без UTC-сдвига', () => {
  const d = new Date(2026, 11, 14, 15, 30); // 14 дек 2026, локально
  assert.equal(localISO(d), '2026-12-14');
});

test('calendar: WEEKDAYS_SHORT начинается с Пн', () => {
  assert.deepEqual(WEEKDAYS_SHORT, ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']);
});

test('calendar: formatWeekRange — одна неделя в одном месяце', () => {
  assert.equal(formatWeekRange('2026-12-14'), '14–20 декабря 2026 г.');
});

test('calendar: hoursBetween считает часы по смене', () => {
  assert.equal(hoursBetween({ start_time: '09:00:00', end_time: '15:00:00' }), 6);
  assert.equal(hoursBetween({ start_time: '09:00', end_time: '15:30' }), 6.5);
  assert.equal(hoursBetween({ start_time: '22:00:00', end_time: '23:30:00' }), 1.5);
});

test('calendar: prettyDate форматирует дату', () => {
  assert.match(prettyDate('2026-12-14', { month: 'long' }), /14/);
  assert.match(prettyDate('2026-12-14', { month: 'short' }), /14/);
});

test('calendar: formatTime срезает секунды', () => {
  assert.equal(formatTime('09:00:00'), '09:00');
  assert.equal(formatTime('09:00'), '09:00');
});

test('calendar: today() возвращает YYYY-MM-DD', () => {
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
});

test('ApiError: переводит известный detail-строку', () => {
  const err = new ApiError(400, 'Employee is not available for the entire shift');
  assert.equal(err.message, 'Сотрудник недоступен в указанное время.');
  assert.equal(err.status, 400);
});

test('ApiError: матчит detail по префиксу (Weekly limit exceeded (40 hours))', () => {
  const err = new ApiError(400, 'Weekly limit exceeded (40 hours)');
  assert.equal(err.message, 'Превышен недельный лимит часов. (40 hours)');
});

test('ApiError: неизвестная строка остаётся как есть', () => {
  const err = new ApiError(400, 'Some unexpected error');
  assert.equal(err.message, 'Some unexpected error');
});

test('ApiError: массив detail с loc/msg переводит поле', () => {
  const err = new ApiError(422, [
    { loc: ['body', 'max_hours_per_week'], msg: 'Input should be less than or equal to 168' },
    { loc: ['body', 'email'], msg: 'value is not a valid email address' },
  ]);
  assert.match(err.message, /Максимум часов — Input should be less than or equal to 168/);
  assert.match(err.message, /Электронная почта — value is not a valid email address/);
});

test('ApiError: массив detail без известного loc — просто msg', () => {
  const err = new ApiError(422, [{ loc: ['body', 'unknown_field'], msg: 'bad value' }]);
  assert.equal(err.message, 'bad value');
});

test('generate.groupByShift: группирует назначения по смене и сортирует', () => {
  const assignments = [
    { shift_id: 2, date: '2026-12-15', start_time: '09:00:00', end_time: '15:00:00', employee_id: 10, employee_name: 'Борис', source: 'generated' },
    { shift_id: 1, date: '2026-12-14', start_time: '09:00:00', end_time: '15:00:00', employee_id: 11, employee_name: 'Анна', source: 'manual' },
    { shift_id: 2, date: '2026-12-15', start_time: '09:00:00', end_time: '15:00:00', employee_id: 12, employee_name: 'Виктор', source: 'generated' },
  ];
  const groups = groupByShift(assignments);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].shift_id, 1); // сортировка по дате/времени: 14-е раньше 15-го
  assert.equal(groups[0].employees.length, 1);
  assert.equal(groups[1].shift_id, 2);
  assert.equal(groups[1].employees.length, 2);
  assert.deepEqual(groups[1].employees.map((e) => e.employee_name), ['Борис', 'Виктор']);
});

test('generate.groupByShift: пустой список → пустой массив', () => {
  assert.deepEqual(groupByShift([]), []);
});

test('stats.normalizeStatsRows: сортирует по часам убыв. и мержит employees', () => {
  const stats = [
    { employee_id: 1, name: 'Анна', hours: 12, shifts: 2 },
    { employee_id: 2, name: 'Борис', hours: 24, shifts: 4 },
  ];
  const employees = [
    { id: 1, position: 'Бариста', max_hours_per_week: 30 },
    { id: 2, position: 'Кассир', max_hours_per_week: 20 },
  ];
  const rows = normalizeStatsRows(stats, employees);
  assert.equal(rows[0].employee_id, 2); // 24 ч > 12 ч
  assert.equal(rows[0].position, 'Кассир');
  assert.equal(rows[0].max, 20);
  assert.equal(rows[0].over, true); // 24 > 20
  assert.equal(rows[1].employee_id, 1);
  assert.equal(rows[1].position, 'Бариста');
  assert.equal(rows[1].over, false);
});

test('stats.normalizeStatsRows: сотрудник без метаданных → max=null, position=""', () => {
  const rows = normalizeStatsRows(
    [{ employee_id: 99, name: 'Удалённый', hours: 5, shifts: 1 }],
    []
  );
  assert.equal(rows[0].max, null);
  assert.equal(rows[0].position, '');
  assert.equal(rows[0].over, false);
});