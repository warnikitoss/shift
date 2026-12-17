import { addDays, formatTime, formatWeekRange, hoursBetween, monday, prettyDate, today } from './calendar.js';
import { button, el, empty, failure, initials, link, loading, pageTitle } from './ui.js';

function statCard(label, value, detail) {
  return el('div', { class: 'card metric' },
    el('span', {}, label),
    el('strong', {}, value),
    detail && el('span', { class: 'metric-detail' }, detail));
}

async function loadShiftsWithAssignments(api, start, end, signal) {
  const shifts = await api.shifts(start, end, signal);
  return Promise.all(shifts.map(async (shift) => {
    try {
      const assignments = await api.assignments(shift.id, signal);
      return { ...shift, assignments };
    } catch (error) {
      if (signal.aborted) throw error;
      return { ...shift, assignments: [] };
    }
  }));
}

function upcomingList(shifts, employeesById, onOpenShift) {
  const todayISO = today();
  const upcoming = [...shifts]
    .filter((s) => s.shift_date >= todayISO)
    .sort((a, b) => (a.shift_date + a.start_time).localeCompare(b.shift_date + b.start_time))
    .slice(0, 6);
  if (!upcoming.length) {
    return empty('Смен пока нет', 'Создайте первую смену в разделе «Расписание».',
      link('К расписанию', '/schedule', 'button primary'));
  }
  return el('ul', { class: 'overview-shifts' }, upcoming.map((shift) => {
    const full = shift.assignments.length >= shift.required_employees;
    const people = shift.assignments
      .map((a) => employeesById.get(a.employee_id) ?? { id: a.employee_id, name: a.employee_name })
      .filter(Boolean);
    return el('li', {},
      el('button', {
        type: 'button',
        class: 'overview-shift',
        onclick: () => onOpenShift?.(shift),
        'aria-label': `Смена ${prettyDate(shift.shift_date)} ${formatTime(shift.start_time)} — ${formatTime(shift.end_time)}`,
      },
        el('span', { class: 'overview-date' },
          el('b', {}, String(Number(shift.shift_date.slice(-2)))),
          el('small', {}, prettyDate(shift.shift_date, { month: 'short' }))),
        el('span', { class: 'overview-time' },
          el('strong', {}, `${formatTime(shift.start_time)} — ${formatTime(shift.end_time)}`),
          el('span', {}, prettyDate(shift.shift_date, { month: 'long' }))),
        el('span', { class: 'overview-avatars' },
          people.slice(0, 3).map((emp) => el('span', { class: 'avatar small', 'aria-hidden': 'true' }, initials(emp.name)))),
        el('span', { class: `status ${full ? 'active' : ''}` },
          `${shift.assignments.length}/${shift.required_employees}`)));
  }));
}

function teamList(employees) {
  if (!employees.length) {
    return empty('Сотрудники ещё не добавлены', 'Добавьте сотрудников в разделе «Сотрудники».',
      link('К сотрудникам', '/employees', 'button primary'));
  }
  return el('ul', { class: 'overview-team' }, employees.slice(0, 5).map((employee) =>
    el('li', {},
      el('span', { class: 'avatar', 'aria-hidden': 'true' }, initials(employee.name)),
      el('div', {}, el('strong', {}, employee.name), el('span', {}, employee.position || 'Без должности')),
      el('span', { class: 'limit-pill' }, `${employee.max_hours_per_week} ч/нед`))));
}

export function overviewPage(api, user, signal, navigate) {
  const weekStart = monday();
  const weekEnd = addDays(weekStart, 6);
  const root = el('div', { class: 'page' },
    pageTitle('Обзор', 'Смены текущей недели, укомплектованность и ближайшие назначения.',
      link('Открыть расписание', '/schedule', 'button primary')),
    el('div', { class: 'overview-metrics' }, loading('Загружаем данные…')),
    el('div', { class: 'overview-grid' },
      el('section', { class: 'card overview-panel' },
        el('header', { class: 'panel-head' },
          el('div', {}, el('h2', {}, 'Ближайшие смены'), el('p', { class: 'muted' }, formatWeekRange(weekStart))),
          link('Все смены', '/schedule', 'text-action')),
        el('div', { class: 'overview-body' }, loading('Загружаем смены…'))),
      el('section', { class: 'card overview-panel' },
        el('header', { class: 'panel-head' },
          el('div', {}, el('h2', {}, 'Команда'), el('p', { class: 'muted' }, 'Только чтение')),
          link('Управление', '/employees', 'text-action')),
        el('div', { class: 'overview-body' }, loading('Загружаем сотрудников…')))));

  const metricsBox = root.querySelector('.overview-metrics');
  const [shiftsBox, teamBox] = root.querySelectorAll('.overview-body');

  async function load() {
    metricsBox.replaceChildren(loading('Загружаем данные…'));
    shiftsBox.replaceChildren(loading('Загружаем смены…'));
    teamBox.replaceChildren(loading('Загружаем сотрудников…'));
    try {
      const [employees, shifts] = await Promise.all([
        api.employees(signal),
        loadShiftsWithAssignments(api, weekStart, weekEnd, signal),
      ]);
      if (signal.aborted) return;
      const employeesById = new Map(employees.map((e) => [e.id, e]));
      const totalSlots = shifts.reduce((sum, s) => sum + s.required_employees, 0);
      const filledSlots = shifts.reduce((sum, s) => sum + s.assignments.length, 0);
      const fullyStaffed = shifts.filter((s) => s.assignments.length >= s.required_employees).length;
      const hours = shifts.reduce((sum, s) => sum + hoursBetween(s) * s.assignments.length, 0);
      metricsBox.replaceChildren(
        statCard('Всего сотрудников', String(employees.length), 'Активные и неактивные'),
        statCard('Смен на неделе', String(shifts.length), formatWeekRange(weekStart)),
        statCard('Укомплектовано', `${fullyStaffed}/${shifts.length}`, 'Смен с полным составом'),
        statCard('Рабочих часов', hours.toLocaleString('ru-RU', { maximumFractionDigits: 1 }), 'Сумма назначенных часов'));
      shiftsBox.replaceChildren(upcomingList(shifts, employeesById, (shift) => {
        navigate(`/schedule?week=${weekStart}&focus=${shift.id}`);
      }));
      teamBox.replaceChildren(teamList(employees));
    } catch (error) {
      if (signal.aborted) return;
      metricsBox.replaceChildren();
      shiftsBox.replaceChildren(failure(error, load));
      teamBox.replaceChildren();
    }
  }

  load();
  return root;
}