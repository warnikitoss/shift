import {
  WEEKDAYS_SHORT, addDays, formatTime, formatWeekRange, hoursBetween, monday, prettyDate,
} from './calendar.js';
import { button, el, formFooter, loading, notice, openDialog } from './ui.js';

export function groupByShift(assignments) {
  const map = new Map();
  for (const a of assignments) {
    if (!map.has(a.shift_id)) {
      map.set(a.shift_id, {
        shift_id: a.shift_id, date: a.date,
        start_time: a.start_time, end_time: a.end_time,
        employees: [],
      });
    }
    map.get(a.shift_id).employees.push(a);
  }
  return [...map.values()].sort((x, y) =>
    `${x.date} ${x.start_time}`.localeCompare(`${y.date} ${y.start_time}`));
}

function weekdayShort(dateISO) {
  const d = new Date(`${dateISO}T12:00:00`);
  return WEEKDAYS_SHORT[(d.getDay() + 6) % 7];
}

function summaryCard(label, value, detail, tone = '') {
  return el('div', { class: `draft-summary-item${tone ? ` ${tone}` : ''}` },
    el('strong', {}, value),
    el('span', {}, label),
    detail && el('span', { class: 'muted' }, detail));
}

function renderDraftPreview(panel, schedule, { api, onClose, onPublished, onGoToSchedule }) {
  const isPublished = schedule.status === 'published';
  const groups = groupByShift(schedule.assignments || []);
  const uncovered = new Map((schedule.uncovered_shifts || []).map((u) => [u.shift_id, u]));
  const totalMissing = (schedule.uncovered_shifts || []).reduce((s, u) => s + u.missing, 0);
  const totalHours = groups.reduce((sum, g) => sum + hoursBetween(g) * g.employees.length, 0);

  const errorBox = el('div');

  async function publish() {
    errorBox.replaceChildren();
    try {
      const res = await api.publishSchedule(schedule.id);
      const updated = { ...schedule, status: res.status };
      onPublished?.(updated);
    } catch (error) {
      errorBox.replaceChildren(notice(error.message));
    }
  }

  async function reload() {
    errorBox.replaceChildren();
    try {
      const fresh = await api.schedule(schedule.id);
      renderDraftPreview(panel, fresh, { api, onClose, onPublished, onGoToSchedule });
    } catch (error) {
      errorBox.replaceChildren(notice(error.message));
    }
  }

  const summary = el('div', { class: 'draft-summary' },
    summaryCard('Неделя', prettyDate(schedule.week_start, { month: 'long' }), `Черновик #${schedule.id} · ${formatWeekRange(schedule.week_start)}`),
    summaryCard('Назначений', String(schedule.assignments?.length || 0)),
    summaryCard('Часов', totalHours.toLocaleString('ru-RU', { maximumFractionDigits: 1 })),
    totalMissing > 0
      ? summaryCard('Не закрыто', String(totalMissing), 'незакрытых мест', 'has-warning')
      : summaryCard('Все места закрыты', '✓', 'можно публиковать', 'is-ok'));

  const warnings = (schedule.warnings || []).length > 0
    ? el('div', { class: 'draft-warnings' },
        ...(schedule.warnings || []).map((w) => notice(w)))
    : null;

  const warningTip = totalMissing > 0
    ? el('p', { class: 'field-tip' },
        'Часть смен не удалось закрыть полностью. Причины — доступность, недельные лимиты или требуемая должность. Можно опубликовать как есть или вернуться к расписанию и назначить вручную.')
    : null;

  const shiftNodes = groups.map((g) => {
    const u = uncovered.get(g.shift_id);
    const missing = u?.missing || 0;
    const required = u?.required;
    return el('div', { class: `draft-shift${missing > 0 ? ' has-uncovered' : ''}` },
      el('div', { class: 'draft-shift-head' },
        el('div', { class: 'draft-shift-date' },
          el('strong', {}, String(Number(g.date.slice(-2)))),
          el('small', {}, prettyDate(g.date, { month: 'short' }))),
        el('div', { class: 'draft-shift-info' },
          el('strong', {}, `${weekdayShort(g.date)}, ${formatTime(g.start_time)} — ${formatTime(g.end_time)}`),
          el('span', {}, `${g.employees.length}${required != null ? `/${required}` : ''} назначено${missing > 0 ? ` · не хватает ${missing}` : ''}`)),
        el('span', { class: `status ${missing > 0 ? '' : 'active'}` }, missing > 0 ? `−${missing}` : 'OK')),
      el('div', { class: 'draft-shift-people' },
        ...g.employees.map((a) => el('span', { class: `draft-chip ${a.source}` }, a.employee_name)),
        ...Array.from({ length: missing }, () => el('span', { class: 'draft-chip missing' }, 'не закрыто'))));
  });

  const onlyUncovered = (schedule.uncovered_shifts || [])
    .filter((u) => !groups.some((g) => g.shift_id === u.shift_id))
    .map((u) => el('div', { class: 'draft-shift has-uncovered' },
      el('div', { class: 'draft-shift-head' },
        el('div', { class: 'draft-shift-date' },
          el('strong', {}, String(Number(u.date.slice(-2)))),
          el('small', {}, prettyDate(u.date, { month: 'short' }))),
        el('div', { class: 'draft-shift-info' },
          el('strong', {}, `Смена #${u.shift_id}`),
          el('span', {}, `назначено ${u.assigned} из ${u.required} · не хватает ${u.missing}`)),
        el('span', { class: 'status' }, `−${u.missing}`))));

  const actions = el('div', { class: 'form-actions draft-actions' },
    button('Закрыть', onClose, 'button secondary'),
    button('Обновить', reload, 'button secondary'),
    button('К расписанию', onGoToSchedule, 'button secondary'),
    !isPublished
      ? button('Опубликовать', publish, 'button primary')
      : el('span', { class: 'status active' }, 'Опубликовано'));

  panel.replaceChildren(
    el('div', { class: 'modal-body draft-preview-body' },
      summary,
      warnings,
      warningTip,
      el('div', { class: 'draft-list' },
        shiftNodes.length ? shiftNodes : el('p', { class: 'muted' }, 'Алгоритм не назначил ни одного сотрудника.'),
        onlyUncovered),
      errorBox),
    actions);
}

export function openGenerateDialog(api, weekStart, onGenerated) {
  const dialog = openDialog('Автоматическая генерация графика');
  dialog.classList.add('generate-dialog');

  // Состояние формы
  let targetMonday = monday(weekStart);
  let replaceExisting = true;
  let schedule = null;

  function renderForm() {
    const weekInput = el('input', {
      type: 'date', value: targetMonday,
      onchange: (event) => {
        if (!event.target.value) return;
        targetMonday = monday(event.target.value);
        renderForm();
      },
    });
    const prev = button('‹', () => { targetMonday = addDays(targetMonday, -7); renderForm(); }, 'button secondary week-arrow', { 'aria-label': 'Предыдущая неделя' });
    const next = button('›', () => { targetMonday = addDays(targetMonday, 7); renderForm(); }, 'button secondary week-arrow', { 'aria-label': 'Следующая неделя' });
    const checkbox = el('input', {
      type: 'checkbox', id: 'gen-replace',
      onchange: (event) => { replaceExisting = event.target.checked; },
    });
    checkbox.checked = replaceExisting;
    const errorBox = el('div');
    const fields = el('fieldset', {},
      el('div', { class: 'field' },
        el('label', {}, 'Неделя'),
        el('div', { class: 'week-picker-row' }, prev, weekInput, next),
        el('span', { class: 'field-hint' }, `${formatWeekRange(targetMonday)} · дата нормализуется к понедельнику на бэкенде.`)),
      el('label', { class: 'checkbox', for: 'gen-replace' }, checkbox,
        el('span', {}, 'Заменить ранее сгенерированные назначения',
          el('small', { class: 'field-hint' }, 'Ручные назначения сохраняются. Сгенерированные за эту неделю будут пересозданы.'))),
      el('p', { class: 'field-tip' },
        'Алгоритм учитывает доступность, пересечения, недельный лимит и требуемую численность. Незакрытые места важнее отклонений по часам.'));
    const submit = el('button', { type: 'submit', class: 'button primary' }, 'Составить график');
    const form = el('form', { class: 'form-stack' }, errorBox, fields,
      el('div', { class: 'form-actions' },
        button('Отмена', () => dialog.close(), 'button secondary'),
        submit));
    const submitLabel = submit.textContent;

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      errorBox.replaceChildren();
      fields.disabled = true;
      submit.textContent = 'Генерация…';
      try {
        const result = await api.generateSchedule({
          week_start: targetMonday,
          replace_existing_generated: replaceExisting,
        });
        schedule = result;
        onGenerated?.({ schedule: result });
        renderPreview();
      } catch (error) {
        errorBox.append(notice(error.message));
      } finally {
        fields.disabled = false;
        submit.textContent = submitLabel;
      }
    });

    dialog.replaceChildren(
      el('div', { class: 'dialog-heading' },
        el('h2', { id: 'dialog-title' }, 'Автоматическая генерация графика')),
      el('p', { class: 'muted' }, 'Алгоритм распределит сотрудников с учётом доступности, лимитов и пересечений.'),
      form);
  }

  function renderPreview() {
    dialog.replaceChildren(
      el('div', { class: 'dialog-heading' },
        el('h2', { id: 'dialog-title' }, 'Предпросмотр черновика')),
      el('p', { class: 'muted' }, 'Проверьте назначения перед публикацией.'),
      el('div', { class: 'draft-preview' }));
    const preview = dialog.querySelector('.draft-preview');
    renderDraftPreview(preview, schedule, {
      api,
      onClose: () => dialog.close(),
      onPublished: (updated) => {
        schedule = updated;
        onGenerated?.({ schedule: updated });
        dialog.close();
      },
      onGoToSchedule: () => {
        onGenerated?.({ schedule });
        dialog.close();
        window.location.hash = `#/schedule?week=${schedule.week_start}`;
      },
    });
  }

  renderForm();
  dialog.showModal();
  return dialog;
}