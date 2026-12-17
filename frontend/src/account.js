import { withEmployee } from './availability.js';
import { addDays, formatDate, formatDuration, formatTime, monday, shiftDuration } from './calendar.js';
import { button, el, empty, failure, initials, link, loading, pageTitle } from './ui.js';

function shiftList(api, signal) {
  let week = monday();
  let request;
  const range = el('p', { class: 'week-range', 'aria-live': 'polite' });
  const content = el('div', {});
  const current = button('Текущая неделя', () => { week = monday(); load(); });
  const previous = button('←', () => { week = addDays(week, -7); load(); }, 'button secondary week-arrow', { 'aria-label': 'Предыдущая неделя' });
  const next = button('→', () => { week = addDays(week, 7); load(); }, 'button secondary week-arrow', { 'aria-label': 'Следующая неделя' });

  async function load() {
    request?.abort();
    request = new AbortController();
    const requestSignal = AbortSignal.any([signal, request.signal]);
    const end = addDays(week, 6);
    range.textContent = `${formatDate(week)} — ${formatDate(end)}`;
    current.disabled = week === monday();
    content.replaceChildren(loading('Загружаем смены…'));
    try {
      const shifts = await api.shifts(week, end, requestSignal);
      if (requestSignal.aborted) return;
      const total = shifts.reduce((sum, shift) => sum + shiftDuration(shift), 0);
      const summary = el('div', { class: 'shift-summary' },
        el('div', {}, el('span', {}, 'Запланированное время'), el('strong', {}, formatDuration(total))),
        el('div', {}, el('span', {}, 'Назначено смен'), el('strong', {}, shifts.length)));
      content.replaceChildren(summary, shifts.length ? el('ul', { class: 'shifts' }, shifts.map((shift) =>
        el('li', { class: 'shift' },
          el('div', {}, el('strong', {}, formatDate(shift.shift_date, true)), shift.notes && el('p', {}, shift.notes)),
          el('span', { class: 'shift-time' }, `${formatTime(shift.start_time)} — ${formatTime(shift.end_time)}`),
          el('span', { class: 'shift-duration' }, formatDuration(shiftDuration(shift)))))) :
        empty('Смен на эту неделю нет', 'Выберите другую неделю, чтобы посмотреть назначения.'));
    } catch (error) {
      if (!requestSignal.aborted) content.replaceChildren(failure(error, load));
    }
  }

  load();
  return el('section', { class: 'card schedule', 'aria-labelledby': 'week-heading' },
    el('header', { class: 'week-header' },
      el('div', {}, el('h2', { id: 'week-heading' }, 'Расписание на неделю'), range),
      el('div', { class: 'week-controls' }, current, previous, next)),
    content);
}

export function accountPage(api, user, signal) {
  const profile = el('div', { class: 'card profile' });
  withEmployee(profile, async () => (await api.employees(signal))[0],
    (employee) => el('div', { class: 'profile-details' },
      el('span', { class: 'avatar large', 'aria-hidden': 'true' }, initials(employee.name)),
      el('div', {}, el('h2', {}, employee.name), el('p', {}, employee.position || 'Без должности'),
        el('p', {}, `Лимит: ${employee.max_hours_per_week} ч/нед.`,
          employee.target_hours_per_week != null && ` · Цель: ${employee.target_hours_per_week} ч/нед.`),
        !employee.is_active && el('span', { class: 'status' }, 'Карточка неактивна'))), signal);

  const account = el('section', { class: 'card profile account-card' },
    el('h2', {}, 'Мой аккаунт'),
    el('p', {}, user.email),
    el('p', { class: 'muted' }, `Сотрудник · ID аккаунта: ${user.id}`));
  return el('div', { class: 'page' },
    pageTitle('Мои смены', 'Назначенные смены и рабочие часы по неделям.',
      link('Настроить доступность', '/availability', 'button secondary')),
    el('div', { class: 'account-grid' }, profile, account),
    shiftList(api, signal));
}
