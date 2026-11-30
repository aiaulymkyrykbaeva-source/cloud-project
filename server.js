const path = require('path');
const express = require('express');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;

// Секреты берутся только из переменных окружения (на Render: Environment).
// Локально их можно хранить в файле .env, который внесён в .gitignore.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

app.use(express.json());

// ---- Журналирование: время, метод и URL каждого запроса ----
app.use((req, res, next) => {
  console.log(new Date().toISOString(), req.method, req.url);
  next();
});

// ---- Практика 9: веб-интерфейс (HTML/CSS/JS из папки public) ----
// Главная страница "/" теперь отдаёт public/index.html.
app.use(express.static(path.join(__dirname, 'public')));

app.get('/info', (req, res) => {
  res.json({ status: 'ok', variant: process.env.STUDENT_VARIANT || 'not-set' });
});

app.get('/courses', (req, res) => {
  res.json([
    { id: 1, title: 'JavaScript Basics', teacher: 'Aigul Nurpeisova', hours: 40 },
    { id: 2, title: 'Web Development', teacher: 'Daniyar Sarsenov', hours: 60 },
    { id: 3, title: 'Databases', teacher: 'Madina Omarova', hours: 36 }
  ]);
});

// ---- Практика 7: health-check ----

// Состояние самого приложения (БД не проверяется)
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    time: new Date().toISOString()
  });
});

// Состояние приложения вместе с базой данных
app.get('/health/db', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ status: 'ok', database: 'connected' });
  } catch (err) {
    console.error('Health DB error:', err.message);
    res.status(503).json({ status: 'degraded', database: 'unavailable' });
  }
});

// ---- Практика 6 и 7. Вариант 7: Онлайн-обучение, ресурс /api/courses ----

// GET: все курсы -> 200
app.get('/api/courses', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM courses ORDER BY id');
    res.status(200).json(result.rows);
  } catch (err) {
    // Технические подробности только в лог, клиенту общее сообщение
    console.error('Database error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET: один курс -> 200 или 404 (или 400, если id не число)
app.get('/api/courses/:id', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'id must be a number' });
  }
  try {
    const result = await pool.query(
      'SELECT * FROM courses WHERE id = $1',
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Not found' });
    }
    res.status(200).json(result.rows[0]);
  } catch (err) {
    console.error('Database error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST: новый курс -> 201 или 400 (нет обязательных полей)
app.post('/api/courses', async (req, res) => {
  const { title, teacher, hours } = req.body || {};

  // Валидация: два обязательных поля title и teacher
  if (!title || !teacher) {
    return res.status(400).json({ error: 'title и teacher міндетті' });
  }

  try {
    const result = await pool.query(
      'INSERT INTO courses(title, teacher, hours) VALUES($1, $2, $3) RETURNING *',
      [title, teacher, hours || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Database error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT: обновить курс -> 200, 400 (нет полей или неверный id) или 404
app.put('/api/courses/:id', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'id must be a number' });
  }
  const { title, teacher, hours } = req.body || {};
  if (!title || !teacher) {
    return res.status(400).json({ error: 'title и teacher міндетті' });
  }
  try {
    const result = await pool.query(
      'UPDATE courses SET title = $1, teacher = $2, hours = $3 WHERE id = $4 RETURNING *',
      [title, teacher, hours || null, req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Not found' });
    }
    res.status(200).json(result.rows[0]);
  } catch (err) {
    console.error('Database error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE: удалить курс -> 200, 400 (неверный id) или 404
app.delete('/api/courses/:id', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'id must be a number' });
  }
  try {
    const result = await pool.query(
      'DELETE FROM courses WHERE id = $1 RETURNING *',
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Not found' });
    }
    res.status(200).json({ deleted: result.rows[0] });
  } catch (err) {
    console.error('Database error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Неизвестный маршрут -> 404
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Некорректный JSON в теле запроса и прочие необработанные ошибки
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON' });
  }
  console.error('Unhandled error:', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

// При старте создаём таблицу (если её нет) и 3 начальные записи
async function initDb() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS courses (
        id SERIAL PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        teacher VARCHAR(100),
        hours INTEGER
      )
    `);
    // Гарантируем минимум 5 начальных записей (требование практики 8)
    const count = await pool.query('SELECT COUNT(*)::int AS n FROM courses');
    if (count.rows[0].n < 5) {
      const seed = [
        ['JavaScript Basics', 'Aigul Nurpeisova', 40],
        ['Web Development', 'Daniyar Sarsenov', 60],
        ['Databases', 'Madina Omarova', 36],
        ['Cloud Computing', 'Aibek Zhaksylykov', 48],
        ['Python for Data Analysis', 'Saltanat Bekova', 54]
      ];
      for (const [title, teacher, hours] of seed) {
        await pool.query(
          `INSERT INTO courses(title, teacher, hours)
           SELECT $1::varchar, $2::varchar, $3::int
           WHERE NOT EXISTS (SELECT 1 FROM courses WHERE title = $1::varchar)`,
          [title, teacher, hours]
        );
      }
    }
    console.log('Database ready');
  } catch (err) {
    console.error('DB init error:', err.message);
  }
}

app.listen(PORT, () => {
  console.log(`Server started on ${PORT}`);
  initDb();
});
