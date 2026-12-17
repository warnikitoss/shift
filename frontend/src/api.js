const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000').replace(/\/$/, '');

const errorMessages = {
  'Incorrect email or password': 'Неверная почта или пароль.',
  'Account is disabled': 'Аккаунт отключён.',
  'Email is already registered': 'Этот адрес уже зарегистрирован.',
  'Invalid or expired authentication token': 'Сессия истекла. Войдите снова.',
  'Manager role required': 'Это действие доступно менеджеру.',
  'Employee not found': 'Карточка сотрудника не найдена.',
  'Invalid employee user account': 'Укажите ID свободного аккаунта сотрудника.',
  'user_id must reference an unlinked employee account': 'Укажите ID свободного аккаунта сотрудника.',
  'You can only manage your own availability': 'У вас есть доступ только к своим интервалам.',
  'Not allowed': 'У вас нет доступа к этому действию.',
  'Shift not found': 'Смена не найдена.',
  'Assignment not found': 'Назначение не найдено.',
  'Employee is inactive': 'Сотрудник неактивен.',
  'Employee is not available for the entire shift': 'Сотрудник недоступен в указанное время.',
  'Employee already has an overlapping shift': 'У сотрудника уже есть пересекающаяся смена.',
  'Employee is already assigned to this shift': 'Сотрудник уже назначен на эту смену.',
  'Shift is already fully staffed': 'Смена уже укомплектована.',
  'Weekly limit exceeded': 'Превышен недельный лимит часов.',
  'Schedule not found': 'Расписание не найдено.',
  'Schedule is not published': 'Расписание ещё не опубликовано.',
  'Could not solve the scheduling model': 'Не удалось построить расписание при текущих ограничениях.',
  'Invalid scheduling model': 'Некорректная модель расписания.',
};

const fieldLabels = {
  email: 'Электронная почта',
  password: 'Пароль',
  name: 'ФИО',
  position: 'Должность',
  max_hours_per_week: 'Максимум часов',
  target_hours_per_week: 'Целевые часы',
  user_id: 'ID аккаунта',
  shift_date: 'Дата смены',
  start_time: 'Начало',
  end_time: 'Конец',
  required_employees: 'Количество сотрудников',
  required_position: 'Требуемая должность',
  notes: 'Заметка',
  week_start: 'Начало недели',
};

export class ApiError extends Error {
  constructor(status, detail) {
    let message = `Сервер вернул ошибку (${status}).`;
    if (typeof detail === 'string') {
      const matched = Object.keys(errorMessages).find((key) => detail.startsWith(key));
      message = matched ? `${errorMessages[matched]}${detail.slice(matched.length)}` : detail;
    } else if (Array.isArray(detail)) {
      message = detail.map(({ loc, msg }) => {
        const label = fieldLabels[loc?.at(-1)];
        return label ? `${label} — ${msg}` : msg;
      }).join('. ');
    }
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

export function createApi(onUnauthorized) {
  let token = null;

  async function request(path, { method = 'GET', body, signal, accessToken = token } = {}) {
    const headers = { Accept: 'application/json' };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let response;
    try {
      response = await fetch(`${baseUrl}/api${path}`, {
        method, headers, signal, body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw new Error('Не удалось связаться с сервером. Проверьте подключение и повторите попытку.');
    }

    if (!signal?.aborted && response.status === 401 && accessToken && accessToken === token) onUnauthorized();
    if (response.status === 204) return;
    const isJson = response.headers.get('Content-Type')?.includes('application/json');
    const data = isJson ? await response.json() : null;
    if (!response.ok) throw new ApiError(response.status, data?.detail);
    if (!isJson) throw new Error('Неожиданный ответ сервера. Проверьте адрес API.');
    return data;
  }

  return {
    setToken(value) { token = value; },

    login: (body, signal) => request('/auth/login', { method: 'POST', body, signal, accessToken: null }),
    register: (body, signal) => request('/auth/register', { method: 'POST', body, signal, accessToken: null }),
    me: (signal, accessToken) => request('/auth/me', { signal, accessToken }),

    employees: (signal) => request('/employees', { signal }),
    employee: (id, signal) => request(`/employees/${id}`, { signal }),
    createEmployee: (body) => request('/employees', { method: 'POST', body }),
    updateEmployee: (id, body) => request(`/employees/${id}`, { method: 'PATCH', body }),
    deleteEmployee: (id) => request(`/employees/${id}`, { method: 'DELETE' }),

    availability: (id, signal) => request(`/employees/${id}/availability`, { signal }),
    saveAvailability: (id, body) => request(`/employees/${id}/availability`, { method: 'PUT', body }),

    shifts: (start, end, signal) => request(`/shifts?${new URLSearchParams({ start_date: start, end_date: end })}`, { signal }),
    createShift: (body) => request('/shifts', { method: 'POST', body }),
    updateShift: (id, body) => request(`/shifts/${id}`, { method: 'PATCH', body }),
    deleteShift: (id) => request(`/shifts/${id}`, { method: 'DELETE' }),

    assignments: (shiftId, signal) => request(`/shifts/${shiftId}/assignments`, { signal }),
    assign: (shiftId, employeeId) => request(`/shifts/${shiftId}/assignments`, {
      method: 'POST', body: { employee_id: employeeId },
    }),
    unassign: (shiftId, employeeId) => request(`/shifts/${shiftId}/assignments/${employeeId}`, { method: 'DELETE' }),

    generateSchedule: (body) => request('/schedules/generate', { method: 'POST', body }),
    schedule: (id, signal) => request(`/schedules/${id}`, { signal }),
    publishSchedule: (id) => request(`/schedules/${id}/publish`, { method: 'POST' }),

    weeklyStats: (weekStart, signal) => request(`/stats/weekly?${new URLSearchParams({ week_start: weekStart })}`, { signal }),
  };
}