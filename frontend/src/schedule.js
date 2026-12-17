import {
  WEEKDAYS_SHORT, addDays, formatTime, formatWeekRange, hoursBetween, localISO, monday,
  prettyDate, today,
} from './calendar.js';
import {
  button, el, empty, failure, formFooter, link, loading, notice, openDialog, pageTitle,
} from './ui.js';
import { openShiftDrawer } from './shiftDrawer.js';
import { openGenerateDialog } from './generate.js';

async function loadWeek(api, start, end, signal) {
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

function shiftTile(shift, onOpen) {
  const full = shift.assignments.length >= shift.required_employees;
  const people = shift.assignments.slice(0, 4).map((a) => a.employee_name.split(' ')[0]);
  return el('button', {
    type: 'button',
    class: `shift-tile${full ? ' shift-done' : ''}`,
    onclick: () => onOpen(shift),
    'aria-label': `Смена ${formatTime(shift.start_time)} — ${formatTime(shift.end_time)}, назначено ${shift.assignments.length} из ${shift.required_employees}`,
  },
    el('span', { class: 'shift-time' }, `${formatTime(shift.start_time)} — ${formatTime(shift.end_time)}`),
    el('strong', {}, `${shift.assignments.length}/${shift.required_employees} сотрудника`),
    el('div', { class: 'shift-people' },
      people.length
        ? people.map((name) => el('span', { class: 'shift-person' }, name))
        : el('span', { class: 'shift-empty' }, 'Нет назначений')),
    shift.assignments.length > 4 && el('span', { class: 'shift-empty' }, `+ ещё ${shift.assignments.length - 4}`),
    el('span', { class: `shift-status ${full ? 'is-full' : 'not-full'}` },
      full ? 'Укомплектована' : 'Нужны сотрудники'));
}

function openCreateShiftDialog(api, dateISO, onCreated) {
  const dialog = openDialog('Новая смена');
  const fields = el('fieldset', {},
    el('div', { class: 'field' }, el('label', { for: 'shift-date' }, 'Дата'),
      el('input', { id: 'shift-date', name: 'shift_date', type: 'date', required: true, value: dateISO })),
    el('div', { class: 'form-grid' },
      el('div', { class: 'field' }, el('label', { for: 'shift-start' }, 'Начало'),
        el('input', { id: 'shift-start', name: 'start_time', type: 'time', required: true, value: '09:00' })),
      el('div', { class: 'field' }, el('label', { for: 'shift-end' }, 'Конец'),
        el('input', { id: 'shift-end', name: 'end_time', type: 'time', required: true, value: '15:00' }))),
    el('div', { class: 'field' }, el('label', { for: 'shift-required' }, 'Необходимо сотрудников'),
      el('input', { id: 'shift-required', name: 'required_employees', type: 'number', min: 1, max: 100, required: true, value: 2 })),
    el('div', { class: 'field' }, el('label', { for: 'shift-position' }, 'Требуемая должность'),
      el('input', { id: 'shift-position', name: 'required_position', maxlength: 100, placeholder: 'Необязательно' })),
    el('div', { class: 'field' }, el('label', { for: 'shift-notes' }, 'Заметка'),
      el('input', { id: 'shift-notes', name: 'notes', maxlength: 500, placeholder: 'Необязательно' })),
    formFooter(() => dialog.close(), 'Создать смену'));
  const errors = el('div');
  const form = el('form', { class: 'form-stack' }, errors, fields);
  const submit = fields.querySelector('[type=submit]');
  const label = submit.textContent;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errors.replaceChildren();
    const data = new FormData(form);
    const payload = {
      shift_date: data.get('shift_date'),
      start_time: data.get('start_time'),
      end_time: data.get('end_time'),
      required_employees: Number(data.get('required_employees')),
      required_position: String(data.get('required_position') || '').trim() || null,
      notes: String(data.get('notes') || '').trim() || null,
    };
    if (payload.start_time >= payload.end_time) {
      errors.append(notice('Конец смены должен быть позже начала. Смены через полночь не поддерживаются.'));
      return;
    }
    fields.disabled = true;
    submit.textContent = 'Создание…';
    try {
      const created = await api.createShift(payload);
      onCreated(created);
      dialog.close();
    } catch (error) {
      errors.append(notice(error.message));
    } finally {
      fields.disabled = false;
      submit.textContent = label;
    }
  });

  dialog.append(form);
  dialog.showModal();
}

export function schedulePage(api, user, signal, navigate) {
  let weekStart = monday();
  let employees = [];
  let shifts = [];
  let focusShiftId = null;
  let requestController = null;

  // Разбор ?week=YYYY-MM-DD&focus=ID из navigate()
  const query = new URLSearchParams((window.location.hash.split('?')[1]) ?? '');
  if (query.get('week')) weekStart = monday(query.get('week'));
  if (query.get('focus')) focusShiftId = Number(query.get('focus')) || null;

  const rangeLabel = el('p', { class: 'week-range' });
  const counter = el('span', { class: 'muted' });
  const grid = el('div', { class: 'week-grid' });
  const content = el('div', { class: 'schedule-content' });

  const prev = button('‹', () => changeWeek(-7), 'button secondary week-arrow', { 'aria-label': 'Предыдущая неделя' });
  const next = button('→', () => changeWeek(7), 'button secondary week-arrow', { 'aria-label': 'Следующая неделя' });
  const current = button('Сегодня', () => { weekStart = monday(); load(); }, 'button secondary compact');
  const generate = button('Составить график', openGenerate, 'button secondary');
  const create = button('＋ Создать смену', () => openCreateShiftDialog(api, localISO(new Date(`${weekStart}T12:00:00`)), () => load()), 'button primary');

  function changeWeek(delta) {
    weekStart = addDays(weekStart, delta);
    load();
  }

  function openGenerate() {
    openGenerateDialog(api, weekStart, () => load());
  }

  function openShift(shift) {
    openShiftDrawer(api, shift, employees, {
      onChanged: () => load(),
      onDeleted: () => load(),
    });
  }

  function renderGrid() {
    grid.replaceChildren(...Array.from({ length: 7 }, (_, i) => {
      const dayISO = addDays(weekStart, i);
      const dayShifts = shifts.filter((s) => s.shift_date === dayISO);
      const isToday = dayISO === today();
      const addBtn = button('＋ Добавить', () => openCreateShiftDialog(api, dayISO, () => load()), 'add-day-shift');
      return el('div', { class: `day-column${isToday ? ' today' : ''}` },
        el('div', { class: 'day-header' },
          el('span', {}, WEEKDAYS_SHORT[i]),
          el('strong', {}, String(Number(dayISO.slice(-2))))),
        el('div', { class: 'day-body' },
          dayShifts.map((shift) => shiftTile(shift, openShift)),
          addBtn));
    }));
  }

  async function load() {
    requestController?.abort();
    requestController = new AbortController();
    const requestSignal = AbortSignal.any([signal, requestController.signal]);
    rangeLabel.textContent = formatWeekRange(weekStart);
    content.replaceChildren(loading('Загружаем смены…'));
    try {
      const [emps, list] = await Promise.all([
        api.employees(requestSignal),
        loadWeek(api, weekStart, addDays(weekStart, 6), requestSignal),
      ]);
      if (requestSignal.aborted) return;
      employees = emps;
      shifts = list;
      const totalSlots = shifts.reduce((sum, s) => sum + s.required_employees, 0);
      const filled = shifts.reduce((sum, s) => sum + s.assignments.length, 0);
      counter.textContent = `${shifts.length} смен · ${filled} из ${totalSlots} мест занято`;
      renderGrid();
      content.replaceChildren(grid);
      if (focusShiftId) {
        const shift = shifts.find((s) => s.id === focusShiftId);
        focusShiftId = null;
        if (shift) openShift(shift);
      }
    } catch (error) {
      if (!requestSignal.aborted) content.replaceChildren(failure(error, load));
    }
  }

  const root = el('div', { class: 'page' },
    pageTitle('Расписание смен', 'Управляйте сменами, назначайте сотрудников вручную или запускайте автогенерацию.',
      el('div', { class: 'title-actions' }, generate, create)),
    el('section', { class: 'card schedule-panel' },
      el('div', { class: 'calendar-toolbar' },
        el('div', { class: 'calendar-controls' }, prev, next, el('strong', {}, rangeLabel), current),
        counter),
      content),
    el('p', { class: 'calendar-hint muted' },
      'Нажмите на смену, чтобы управлять назначениями. «Составить график» запускает автогенерацию.'));

  // rangeLabel вставляем в toolbar через strong — изначально он пустой, заполнится в load()
  root.querySelector('.calendar-controls strong').append(rangeLabel);

  load();
  return root;
}