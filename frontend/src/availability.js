import { availabilityError, formatTime, timeSeconds, weekdays } from './calendar.js';
import { button, el, empty, failure, link, loading, notice, pageTitle } from './ui.js';

function availabilityEditor(api, employeeId, signal) {
  const root = el('section', { class: 'card availability', 'aria-label': 'Недельные интервалы' });
  const rowsView = el('div', { class: 'availability-days' });
  const feedback = el('div', { class: 'availability-feedback' });
  const save = el('button', { type: 'submit', class: 'button primary', disabled: true }, 'Сохранить доступность');
  const reset = button('Отменить изменения', () => setRows(saved), 'button secondary', { disabled: true });
  const fields = el('fieldset', {}, rowsView, feedback, el('div', { class: 'form-actions availability-actions' }, reset, save));
  const form = el('form', { novalidate: true }, fields);
  let saved = [];
  let rows = [];

  function setRows(items) {
    saved = items.map(({ weekday, start_time, end_time }) => ({
      weekday, start_time: formatTime(start_time), end_time: formatTime(end_time),
    })).sort((a, b) => a.weekday - b.weekday || timeSeconds(a.start_time) - timeSeconds(b.start_time));
    rows = saved.map((item) => ({ ...item }));
    renderDays();
    changed();
  }

  function changed() {
    const dirty = JSON.stringify(rows) !== JSON.stringify(saved);
    save.disabled = !dirty;
    reset.disabled = !dirty;
    feedback.replaceChildren();
  }

  function timeInput(row, key, label) {
    const input = el('input', { type: 'text', value: row[key], placeholder: 'ЧЧ:ММ', maxlength: 15,
      'aria-label': `${weekdays[row.weekday]}, ${label}` });
    input.addEventListener('input', () => {
      row[key] = input.value;
      changed();
    });
    return input;
  }

  function renderDays(focusRow, focusDay) {
    let focus;
    rowsView.replaceChildren(...weekdays.map((day, weekday) => {
      const daily = rows.filter((row) => row.weekday === weekday);
      const add = button('＋ Интервал', () => {
        const row = { weekday, start_time: '', end_time: '' };
        rows.push(row);
        renderDays(row);
        changed();
      }, 'button secondary compact', { 'aria-label': `Добавить интервал: ${day}` });
      if (focusDay === weekday) focus = add;

      const intervals = daily.map((row, index) => {
        const start = timeInput(row, 'start_time', `начало интервала ${index + 1}`);
        const end = timeInput(row, 'end_time', `конец интервала ${index + 1}`);
        if (row === focusRow) focus = start;
        const remove = button('Убрать', () => {
          rows = rows.filter((item) => item !== row);
          renderDays(undefined, weekday);
          changed();
        }, 'text-action destructive', { 'aria-label': `Удалить интервал ${index + 1}: ${day}` });
        return el('div', { class: 'interval' }, start, el('span', { 'aria-hidden': 'true' }, '—'), end, remove);
      });

      return el('section', { class: 'availability-day', 'aria-labelledby': `day-${weekday}` },
        el('h2', { id: `day-${weekday}` }, day),
        intervals.length ? el('div', { class: 'intervals' }, intervals) : el('p', { class: 'muted' }, 'Нет интервалов'),
        add);
    }));
    focus?.focus();
  }

  async function load() {
    root.replaceChildren(loading('Загружаем доступность…'));
    try {
      const items = await api.availability(employeeId, signal);
      if (signal.aborted) return;
      setRows(items);
      root.replaceChildren(form);
    } catch (error) {
      if (!signal.aborted) root.replaceChildren(failure(error, load));
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled || fields.disabled) return;
    const validation = availabilityError(rows);
    if (validation) {
      feedback.replaceChildren(notice(validation));
      return;
    }

    feedback.replaceChildren();
    fields.disabled = true;
    save.textContent = 'Сохранение…';
    try {
      const payload = rows.map(({ weekday, start_time, end_time }) => ({
        weekday, start_time: start_time.trim(), end_time: end_time.trim(),
      }));
      const items = await api.saveAvailability(employeeId, payload);
      if (signal.aborted) return;
      setRows(items);
      feedback.replaceChildren(notice('Доступность сохранена.', 'success'));
    } catch (error) {
      if (!signal.aborted) feedback.replaceChildren(notice(error.message));
    } finally {
      fields.disabled = false;
      save.textContent = 'Сохранить доступность';
    }
  });

  load();
  return root;
}

export function withEmployee(container, loadProfile, render, signal) {
  async function load() {
    container.replaceChildren(loading('Загружаем карточку…'));
    try {
      const employee = await loadProfile();
      if (signal.aborted) return;
      container.replaceChildren(employee ? render(employee) : empty(
        'Карточка ещё не привязана',
        'Передайте менеджеру ID аккаунта из личного кабинета. После привязки здесь появятся ваши данные.'));
    } catch (error) {
      if (!signal.aborted) container.replaceChildren(failure(error, load));
    }
  }
  load();
}

export function availabilityPage(api, user, employeeId, signal) {
  const self = employeeId == null;
  const content = el('div', { class: 'availability-content' });
  const title = pageTitle(self ? 'Моя доступность' : 'Доступность сотрудника',
    'Укажите интервалы, которые повторяются каждую неделю. Формат времени — ЧЧ:ММ.');
  const route = self ? '/account' : '/employees';
  const loadProfile = self
    ? async () => (await api.employees(signal))[0]
    : () => api.employee(employeeId, signal);
  const accountId = self && el('p', { class: 'muted account-reference' }, `ID вашего аккаунта: ${user.id}`);

  withEmployee(content, loadProfile, (employee) => el('div', { class: 'availability-content' },
    el('header', { class: 'availability-header' },
      el('h2', {}, employee.name), el('p', {}, employee.position)),
    availabilityEditor(api, employee.id, signal)), signal);

  return el('div', { class: 'page' },
    link(self ? '← Мои смены' : '← Сотрудники', route, 'back-link'), title, accountId, content);
}
