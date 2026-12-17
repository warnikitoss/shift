import { button, el, empty, failure, field, formFooter, initials, link, loading, notice, openDialog, pageTitle } from './ui.js';

const collator = new Intl.Collator('ru');

function employeeForm(api, employee, onSave) {
  const dialog = openDialog(employee ? 'Редактировать сотрудника' : 'Добавить сотрудника');
  const update = Boolean(employee);
  const name = el('input', { name: 'name', required: true, maxlength: 160, autofocus: true, value: employee?.name ?? '' });
  const position = el('input', { name: 'position', maxlength: 100, value: employee?.position ?? 'Employee' });
  const maximum = el('input', { name: 'max_hours_per_week', type: 'number', required: true, min: 1, max: 168, value: employee?.max_hours_per_week ?? 40 });
  const target = el('input', { name: 'target_hours_per_week', type: 'number', min: 0, max: 168, value: employee?.target_hours_per_week ?? '' });
  const account = el('input', { id: 'employee-account', name: 'user_id', type: 'number', min: 1, max: Number.MAX_SAFE_INTEGER, value: employee?.user_id ?? '' });
  const active = el('input', { name: 'is_active', type: 'checkbox', checked: employee?.is_active });
  const errors = el('div');
  const actions = formFooter(() => dialog.close(), update ? 'Сохранить' : 'Добавить');
  const fields = el('fieldset', {},
    field('ФИО', name),
    field('Должность', position),
    el('div', { class: 'form-grid' },
      field('Максимум, ч/нед.', maximum),
      field('Цель, ч/нед.', target)),
    field('ID аккаунта', account, 'Необязательно. Сотрудник найдёт свой ID в личном кабинете.'),
    update && el('label', { class: 'checkbox' }, active, 'Активная карточка'),
    actions);
  const form = el('form', { class: 'form-stack' }, errors, fields);
  const submit = actions.querySelector('[type=submit]');
  const submitLabel = submit.textContent;

  dialog.addEventListener('cancel', (event) => {
    if (fields.disabled) event.preventDefault();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errors.replaceChildren();
    const body = {
      name: name.value.trim(),
      position: position.value,
      max_hours_per_week: maximum.valueAsNumber,
      target_hours_per_week: target.value === '' ? null : target.valueAsNumber,
      user_id: account.value === '' ? null : account.valueAsNumber,
    };
    if (!body.name) {
      errors.append(notice('Укажите ФИО сотрудника.'));
      name.focus();
      return;
    }
    if (update) body.is_active = active.checked;
    const changes = update
      ? Object.fromEntries(Object.entries(body).filter(([key, value]) => value !== employee[key]))
      : body;

    fields.disabled = true;
    submit.textContent = 'Сохранение…';
    try {
      if (update && !Object.keys(changes).length) {
        dialog.close();
        return;
      }
      const saved = update ? await api.updateEmployee(employee.id, changes) : await api.createEmployee(body);
      onSave(saved);
      dialog.close();
    } catch (error) {
      errors.append(notice(error.message));
    } finally {
      fields.disabled = false;
      submit.textContent = submitLabel;
    }
  });
  dialog.append(form);
  dialog.showModal();
}

function confirmDelete(api, employee, onDelete) {
  const dialog = openDialog('Удалить сотрудника?');
  const errors = el('div');
  const cancel = button('Отмена', () => dialog.close(), 'button secondary', { autofocus: true });
  const remove = button('Удалить', async () => {
    cancel.disabled = true;
    remove.disabled = true;
    remove.textContent = 'Удаление…';
    errors.replaceChildren();
    try {
      await api.deleteEmployee(employee.id);
      onDelete(employee);
      dialog.close();
    } catch (error) {
      errors.append(notice(error.message));
    } finally {
      cancel.disabled = false;
      remove.disabled = false;
      remove.textContent = 'Удалить';
    }
  }, 'button danger');
  dialog.addEventListener('cancel', (event) => {
    if (remove.disabled) event.preventDefault();
  });
  dialog.append(el('p', { class: 'muted' }, `Карточка «${employee.name}», её доступность и назначения на смены будут удалены.`),
    errors, el('div', { class: 'form-actions' }, cancel, remove));
  dialog.showModal();
}

function metric(label, count) {
  return el('div', { class: 'card metric' }, el('span', {}, label), el('strong', {}, count));
}

function employeeTable(employees, onEdit, onRemove) {
  const labels = ['Сотрудник', 'Часы в неделю', 'Аккаунт', 'Статус', 'Действия'];
  return el('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Таблица сотрудников' },
    el('table', {},
      el('thead', {}, el('tr', {}, labels.map((label) => el('th', { scope: 'col' }, label)))),
      el('tbody', {}, employees.map((employee) => el('tr', {},
        el('th', { scope: 'row' },
          el('div', { class: 'person' },
            el('span', { class: 'avatar', 'aria-hidden': 'true' }, initials(employee.name)),
            el('div', {}, el('strong', {}, employee.name), el('span', {}, employee.position || 'Без должности')))),
        el('td', {}, el('strong', {}, `До ${employee.max_hours_per_week} ч`),
          el('span', { class: 'cell-detail' }, employee.target_hours_per_week == null ? 'Цель не указана' : `Цель: ${employee.target_hours_per_week} ч`)),
        el('td', {}, employee.user_id == null ? 'Не привязан' : `ID ${employee.user_id}`),
        el('td', {}, el('span', { class: `status ${employee.is_active ? 'active' : ''}` },
          employee.is_active ? 'Активен' : 'Неактивен')),
        el('td', {}, el('div', { class: 'row-actions' },
          el('a', { class: 'text-action', href: `#/employees/${employee.id}/availability`,
            'aria-label': `Доступность: ${employee.name}` }, 'Доступность'),
          button('Изменить', () => onEdit(employee), 'text-action', { 'aria-label': `Изменить: ${employee.name}` }),
          button('Удалить', () => onRemove(employee), 'text-action destructive', { 'aria-label': `Удалить: ${employee.name}` }))))))));
}

export function employeesPage(api, signal) {
  let employees = [];
  const metrics = el('div', { class: 'metrics' });
  const feedback = el('div');
  const search = el('input', { type: 'search', placeholder: 'Имя или должность' });
  const position = el('select', {});
  const status = el('select', {},
    el('option', { value: '' }, 'Все статусы'),
    el('option', { value: 'active' }, 'Активные'),
    el('option', { value: 'inactive' }, 'Неактивные'));
  const filters = el('div', { class: 'filters' }, field('Поиск', search), field('Должность', position), field('Статус', status));
  const results = el('div');
  const directory = el('section', { class: 'card directory', 'aria-label': 'Список сотрудников' }, filters, results);

  const add = button('＋ Добавить сотрудника', () => employeeForm(api, null, (employee) => {
    employees = [...employees, employee];
    resetFilters();
    refresh();
    feedback.replaceChildren(notice('Сотрудник добавлен.', 'success'));
  }), 'button primary', { disabled: true });
  const root = el('div', { class: 'page' },
    pageTitle('Сотрудники', 'Карточки команды, рабочие часы и недельная доступность.', add),
    feedback, metrics, directory);

  function resetFilters() {
    search.value = '';
    position.value = '';
    status.value = '';
  }

  function renderResults() {
    const query = search.value.trim().toLocaleLowerCase('ru');
    const filtered = employees.filter((employee) => {
      return (!query || [employee.name, employee.position].some((value) => value.toLocaleLowerCase('ru').includes(query))) &&
        (!position.value || employee.position === position.value) &&
        (!status.value || employee.is_active === (status.value === 'active'));
    }).sort((a, b) => collator.compare(a.name, b.name));

    if (!employees.length) {
      results.replaceChildren(empty('Сотрудников пока нет', 'Добавьте первую карточку сотрудника.'));
    } else if (!filtered.length) {
      results.replaceChildren(empty('Никого не нашли', 'Измените запрос или сбросьте фильтры.',
        button('Сбросить фильтры', () => { resetFilters(); renderResults(); })));
    } else {
      results.replaceChildren(employeeTable(filtered, edit, remove));
    }
  }

  function refresh() {
    const selected = position.value;
    const positions = [...new Set(employees.map((employee) => employee.position).filter(Boolean))].sort(collator.compare);
    position.replaceChildren(el('option', { value: '' }, 'Все должности'),
      ...positions.map((value) => el('option', { value }, value)));
    position.value = positions.includes(selected) ? selected : '';
    metrics.replaceChildren(
      metric('Всего сотрудников', employees.length),
      metric('Активные', employees.filter((employee) => employee.is_active).length),
      metric('Привязанные аккаунты', employees.filter((employee) => employee.user_id != null).length));
    renderResults();
  }

  function edit(employee) {
    employeeForm(api, employee, (saved) => {
      employees = employees.map((item) => item.id === saved.id ? saved : item);
      refresh();
      feedback.replaceChildren(notice('Изменения сохранены.', 'success'));
    });
  }

  function remove(employee) {
    confirmDelete(api, employee, () => {
      employees = employees.filter((item) => item.id !== employee.id);
      refresh();
      feedback.replaceChildren(notice('Сотрудник удалён.', 'success'));
    });
  }

  async function load() {
    add.disabled = true;
    filters.hidden = true;
    results.replaceChildren(loading('Загружаем сотрудников…'));
    try {
      employees = await api.employees(signal);
      if (signal.aborted) return;
      filters.hidden = false;
      add.disabled = false;
      refresh();
    } catch (error) {
      if (!signal.aborted) results.replaceChildren(failure(error, load));
    }
  }

  search.addEventListener('input', renderResults);
  position.addEventListener('change', renderResults);
  status.addEventListener('change', renderResults);
  load();
  return root;
}
