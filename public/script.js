// Frontend работает только через REST API. Секретов (DATABASE_URL и т.п.) здесь нет.
const API = '/api/courses';

const listEl = document.getElementById('list');
const countEl = document.getElementById('count');
const statusEl = document.getElementById('status');
const formEl = document.getElementById('course-form');
const formTitleEl = document.getElementById('form-title');
const submitBtn = document.getElementById('submit');
const cancelBtn = document.getElementById('cancel');
const reloadBtn = document.getElementById('reload');

const fields = {
  title: document.getElementById('title'),
  teacher: document.getElementById('teacher'),
  hours: document.getElementById('hours')
};

let editingId = null;
let statusTimer = null;

// ---------- Сообщения пользователю ----------
function showStatus(type, text, autoHideMs) {
  clearTimeout(statusTimer);
  statusEl.hidden = false;
  statusEl.className = 'status ' + type;
  statusEl.textContent = text;
  if (autoHideMs) {
    statusTimer = setTimeout(() => { statusEl.hidden = true; }, autoHideMs);
  }
}

function hideStatus() {
  clearTimeout(statusTimer);
  statusEl.hidden = true;
}

// Понятное сообщение по HTTP-коду, без технических подробностей
function friendlyError(status) {
  if (status === 400) return 'Проверьте данные: заполните обязательные поля.';
  if (status === 404) return 'Курс не найден. Возможно, он уже удалён.';
  if (status >= 500) return 'Сервер временно недоступен. Попробуйте позже.';
  return 'Не удалось выполнить действие. Попробуйте ещё раз.';
}

async function request(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (err) {
    throw new Error('Нет связи с сервером. Проверьте интернет и повторите.');
  }
  if (!response.ok) {
    throw new Error(friendlyError(response.status));
  }
  return response.json();
}

// ---------- Чтение (GET) ----------
async function loadCourses() {
  showStatus('loading', 'Загрузка курсов…');
  listEl.innerHTML = '';
  try {
    const courses = await request(API);
    render(courses);
    if (courses.length === 0) {
      showStatus('empty', 'Курсов пока нет. Добавьте первый с помощью формы.');
    } else {
      hideStatus();
    }
  } catch (err) {
    countEl.textContent = '0';
    showStatus('error', err.message);
  }
}

function render(courses) {
  countEl.textContent = String(courses.length);
  listEl.innerHTML = '';
  courses.forEach((course) => listEl.appendChild(createCard(course)));
}

// Данные вставляются через textContent, а не innerHTML: так защищаемся от XSS
function createCard(course) {
  const card = document.createElement('article');
  card.className = 'card';

  const id = document.createElement('span');
  id.className = 'id';
  id.textContent = 'ID ' + course.id;

  const title = document.createElement('h3');
  title.textContent = course.title;

  const teacher = document.createElement('p');
  teacher.className = 'meta';
  teacher.textContent = 'Преподаватель: ' + (course.teacher || 'не указан');

  const hours = document.createElement('p');
  hours.className = 'meta';
  hours.textContent = 'Длительность: ' + (course.hours ? course.hours + ' ч' : 'не указана');

  const actions = document.createElement('div');
  actions.className = 'card-actions';

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'btn btn-ghost btn-small';
  editBtn.textContent = 'Изменить';
  editBtn.addEventListener('click', () => startEdit(course));

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'btn btn-danger btn-small';
  delBtn.textContent = 'Удалить';
  delBtn.addEventListener('click', () => deleteCourse(course));

  actions.append(editBtn, delBtn);
  card.append(id, title, teacher, hours, actions);
  return card;
}

// ---------- Валидация формы ----------
function setError(name, message) {
  document.getElementById(name + '-error').textContent = message;
  fields[name].classList.toggle('invalid', Boolean(message));
}

function validate() {
  let ok = true;
  const title = fields.title.value.trim();
  const teacher = fields.teacher.value.trim();
  const hoursRaw = fields.hours.value.trim();

  setError('title', '');
  setError('teacher', '');
  setError('hours', '');

  if (!title) { setError('title', 'Введите название курса'); ok = false; }
  if (!teacher) { setError('teacher', 'Введите имя преподавателя'); ok = false; }
  if (hoursRaw !== '') {
    const n = Number(hoursRaw);
    if (!Number.isInteger(n) || n < 1 || n > 1000) {
      setError('hours', 'Укажите целое число часов от 1 до 1000');
      ok = false;
    }
  }
  return ok;
}

// ---------- Добавление (POST) и изменение (PUT) ----------
formEl.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!validate()) return;

  const body = {
    title: fields.title.value.trim(),
    teacher: fields.teacher.value.trim(),
    hours: fields.hours.value.trim() === '' ? null : Number(fields.hours.value)
  };

  const isEdit = editingId !== null;
  submitBtn.disabled = true;
  submitBtn.textContent = 'Сохранение…';

  try {
    await request(isEdit ? API + '/' + editingId : API, {
      method: isEdit ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    resetForm();
    await loadCourses();
    showStatus('success', isEdit ? 'Курс обновлён.' : 'Курс добавлен.', 4000);
  } catch (err) {
    showStatus('error', err.message);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = editingId !== null ? 'Сохранить' : 'Добавить';
  }
});

function startEdit(course) {
  editingId = course.id;
  fields.title.value = course.title || '';
  fields.teacher.value = course.teacher || '';
  fields.hours.value = course.hours || '';
  ['title', 'teacher', 'hours'].forEach((n) => setError(n, ''));
  formTitleEl.textContent = 'Изменить курс (ID ' + course.id + ')';
  submitBtn.textContent = 'Сохранить';
  cancelBtn.hidden = false;
  document.getElementById('form-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
  fields.title.focus();
}

function resetForm() {
  editingId = null;
  formEl.reset();
  ['title', 'teacher', 'hours'].forEach((n) => setError(n, ''));
  formTitleEl.textContent = 'Добавить курс';
  submitBtn.textContent = 'Добавить';
  cancelBtn.hidden = true;
}

cancelBtn.addEventListener('click', resetForm);
reloadBtn.addEventListener('click', loadCourses);

// ---------- Удаление (DELETE) ----------
async function deleteCourse(course) {
  if (!window.confirm('Удалить курс «' + course.title + '»?')) return;
  try {
    await request(API + '/' + course.id, { method: 'DELETE' });
    if (editingId === course.id) resetForm();
    await loadCourses();
    showStatus('success', 'Курс удалён.', 4000);
  } catch (err) {
    showStatus('error', err.message);
  }
}

loadCourses();
