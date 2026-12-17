import { formatTime, hoursBetween, prettyDate } from './calendar.js';
import { button, el, initials, notice } from './ui.js';

export function openShiftDrawer(api, shift, employees, { onChanged, onDeleted }) {
  const root = el('div', { class: 'drawer-backdrop', role: 'presentation' });
  const panel = el('aside', { class: 'shift-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Управление сменой' });
  root.append(panel);

  let current = shift;
  let editing = false;
  let busy = false;

  function close() {
    root.remove();
    document.removeEventListener('keydown', onKey);
  }
  function onKey(event) { if (event.key === 'Escape') close(); }
  document.addEventListener('keydown', onKey);
  root.addEventListener('mousedown', (event) => { if (event.target === root) close(); });

  async function refreshShift() {
    try {
      const list = await api.assignments(current.id);
      current = { ...current, assignments: list };
    } catch { /* ignore */ }
    render();
  }

  async function assign(employeeId) {
    busy = true;
    errorBox.replaceChildren();
    try {
      await api.assign(current.id, Number(employeeId));
      await refreshShift();
      onChanged?.();
    } catch (error) {
      errorBox.replaceChildren(notice(error.message));
    } finally {
      busy = false;
      render();
    }
  }

  async function unassign(assignment) {
    busy = true;
    errorBox.replaceChildren();
    try {
      await api.unassign(current.id, assignment.employee_id);
      await refreshShift();
      onChanged?.();
    } catch (error) {
      errorBox.replaceChildren(notice(error.message));
    } finally {
      busy = false;
      render();
    }
  }

  async function removeShift() {
    if (!window.confirm(`Удалить смену ${prettyDate(current.shift_date)} (${formatTime(current.start_time)}–${formatTime(current.end_time)})?`)) return;
    busy = true;
    errorBox.replaceChildren();
    try {
      await api.deleteShift(current.id);
      onDeleted?.();
      close();
    } catch (error) {
      errorBox.replaceChildren(notice(error.message));
      busy = false;
      render();
    }
  }

  function toggleEdit() {
    editing = !editing;
    render();
  }

  const errorBox = el('div');

  function render() {
    const full = current.assignments.length >= current.required_employees;
    const assignedIds = new Set(current.assignments.map((a) => a.employee_id));
    const candidates = employees.filter((e) => e.is_active && !assignedIds.has(e.id));

    if (editing) {
      renderEdit();
    } else {
      renderView(full, candidates);
    }
  }

  function renderEdit() {
    const date = el('input', { type: 'date', value: current.shift_date, required: true });
    const start = el('input', { type: 'time', value: formatTime(current.start_time), required: true });
    const end = el('input', { type: 'time', value: formatTime(current.end_time), required: true });
    const required = el('input', { type: 'number', min: 1, max: 100, value: current.required_employees, required: true });
    const position = el('input', { maxlength: 100, value: current.required_position ?? '', placeholder: 'Необязательно' });
    const notes = el('input', { maxlength: 500, value: current.notes ?? '', placeholder: 'Необязательно' });
    const fields = el('fieldset', {},
      el('div', { class: 'field' }, el('label', {}, 'Дата'), date),
      el('div', { class: 'form-grid' },
        el('div', { class: 'field' }, el('label', {}, 'Начало'), start),
        el('div', { class: 'field' }, el('label', {}, 'Конец'), end)),
      el('div', { class: 'field' }, el('label', {}, 'Необходимо сотрудников'), required),
      el('div', { class: 'field' }, el('label', {}, 'Требуемая должность'), position),
      el('div', { class: 'field' }, el('label', {}, 'Заметка'), notes));
    const form = el('form', { class: 'form-stack' }, errorBox, fields,
      el('div', { class: 'form-actions' },
        button('Отмена', () => { editing = false; errorBox.replaceChildren(); render(); }, 'button secondary'),
        el('button', { type: 'submit', class: 'button primary' }, 'Сохранить')));

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      errorBox.replaceChildren();
      const payload = {
        shift_date: date.value,
        start_time: start.value,
        end_time: end.value,
        required_employees: Number(required.value),
        required_position: position.value.trim() || null,
        notes: notes.value.trim() || null,
      };
      if (payload.start_time >= payload.end_time) {
        errorBox.append(notice('Конец смены должен быть позже начала.'));
        return;
      }
      fields.disabled = true;
      try {
        const updated = await api.updateShift(current.id, payload);
        current = { ...current, ...updated };
        editing = false;
        await refreshShift();
        onChanged?.();
      } catch (error) {
        errorBox.append(notice(error.message));
      } finally {
        fields.disabled = false;
      }
    });

    panel.replaceChildren(
      el('div', { class: 'drawer-top' },
        el('div', {}, el('span', { class: 'eyebrow' }, 'УПРАВЛЕНИЕ СМЕНОЙ'),
          el('h2', {}, 'Редактирование')),
        button('×', close, 'icon-button', { 'aria-label': 'Закрыть' })),
      form);
  }

  function renderView(full, candidates) {
    const people = current.assignments.map((a) => {
      const emp = employees.find((e) => e.id === a.employee_id) ?? { id: a.employee_id, name: a.employee_name, position: '' };
      return el('div', { class: 'drawer-person' },
        el('span', { class: 'avatar', 'aria-hidden': 'true' }, initials(emp.name)),
        el('div', {},
          el('strong', {}, a.employee_name),
          el('span', {}, `${emp.position || 'Сотрудник'}${a.source === 'generated' ? ' · автогенерация' : ' · вручную'}`)),
        button('×', () => unassign(a), 'text-action destructive', { 'aria-label': `Убрать ${a.employee_name}`, disabled: busy }));
    });
    const select = el('select', { id: 'drawer-employee', disabled: full || busy },
      el('option', { value: '' }, full ? 'Смена уже укомплектована' : 'Выберите сотрудника'),
      ...candidates.map((emp) => el('option', { value: emp.id }, `${emp.name} · ${emp.position}`)));
    const assignBtn = button('＋ Назначить', () => assign(select.value), 'button primary', { disabled: busy || full });
    assignBtn.addEventListener('click', () => { if (!select.value) return; });

    panel.replaceChildren(
      el('div', { class: 'drawer-top' },
        el('div', {}, el('span', { class: 'eyebrow' }, 'УПРАВЛЕНИЕ СМЕНОЙ'),
          el('h2', {}, prettyDate(current.shift_date, { month: 'long' }))),
        button('×', close, 'icon-button', { 'aria-label': 'Закрыть' })),
      el('div', { class: 'drawer-time' },
        el('strong', {}, `${formatTime(current.start_time)} — ${formatTime(current.end_time)}`),
        el('span', {}, `${hoursBetween(current).toFixed(1)} ч`)),
      current.required_position && el('p', { class: 'drawer-meta' }, `Должность: ${current.required_position}`),
      current.notes && el('p', { class: 'drawer-meta muted' }, current.notes),
      el('section', { class: 'drawer-section' },
        el('div', { class: 'drawer-section-title' },
          'НАЗНАЧЕННЫЕ СОТРУДНИКИ',
          el('span', {}, `${current.assignments.length}/${current.required_employees}`)),
        people.length ? el('div', {}, people) : el('p', { class: 'muted' }, 'На эту смену пока никто не назначен.')),
      el('section', { class: 'drawer-section' },
        el('div', { class: 'drawer-section-title' }, 'ДОБАВИТЬ СОТРУДНИКА'),
        el('div', { class: 'field' }, el('label', { for: 'drawer-employee' }, 'Выберите из команды'), select),
        assignBtn,
        el('p', { class: 'drawer-note muted' },
          'Проверяются доступность, пересечения, недельный лимит, должность и вместимость смены.')),
      errorBox,
      el('div', { class: 'drawer-actions' },
        button('Редактировать смену', toggleEdit, 'button secondary', { disabled: busy }),
        button('Удалить смену', removeShift, 'button danger', { disabled: busy })));
  }

  render();
  document.body.append(root);
  return { close };
}