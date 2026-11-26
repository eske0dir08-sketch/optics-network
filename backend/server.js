require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false
});
const SECRET = process.env.JWT_SECRET || 'dev_secret';

// Проверка токена: пускает дальше только вошедших пользователей
function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  try { req.userId = jwt.verify(token, SECRET).id; next(); }
  catch { res.status(401).json({ error: 'Войдите в аккаунт' }); }
}

// ===== РЕГИСТРАЦИЯ =====
app.post('/api/register', async (req, res) => {
  const { full_name, phone, email, password } = req.body;
  if (!full_name || !phone || !email || !password)
    return res.status(400).json({ error: 'Заполните все поля' });
  if (password.length < 6)
    return res.status(400).json({ error: 'Пароль должен быть не короче 6 символов' });

  const exists = await pool.query('SELECT id FROM customers WHERE email=$1 OR phone=$2', [email, phone]);
  if (exists.rows.length)
    return res.status(409).json({ error: 'Email или телефон уже зарегистрирован' });

  const hash = await bcrypt.hash(password, 10);
  const r = await pool.query(
    'INSERT INTO customers(full_name, phone, email, password_hash) VALUES($1,$2,$3,$4) RETURNING id, full_name, email',
    [full_name, phone, email, hash]);
  const user = r.rows[0];
  res.status(201).json({ token: jwt.sign({ id: user.id }, SECRET, { expiresIn: '7d' }), user });
});

// ===== ВХОД =====
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Введите email и пароль' });

  const r = await pool.query('SELECT * FROM customers WHERE email=$1', [email]);
  const user = r.rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash)))
    return res.status(401).json({ error: 'Неверный email или пароль' });

  res.json({
    token: jwt.sign({ id: user.id }, SECRET, { expiresIn: '7d' }),
    user: { id: user.id, full_name: user.full_name, email: user.email }
  });
});

// ===== КАТАЛОГ =====
app.get('/api/categories', async (req, res) => {
  const r = await pool.query('SELECT * FROM categories ORDER BY name');
  res.json(r.rows);
});

app.get('/api/products', async (req, res) => {
  const { category, search } = req.query;
  const params = [];
  let sql = `SELECT p.*, c.name AS category, b.name AS brand FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    LEFT JOIN brands b ON b.id = p.brand_id WHERE 1=1`;
  if (category) { params.push(category); sql += ` AND p.category_id = $${params.length}`; }
  if (search) { params.push(`%${search.toLowerCase()}%`); sql += ` AND LOWER(p.name) LIKE $${params.length}`; }
  const r = await pool.query(sql + ' ORDER BY p.id', params);
  res.json(r.rows);
});

// ===== ЗАКАЗ (только после входа) =====
app.post('/api/orders', auth, async (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'Корзина пуста' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const o = await client.query('INSERT INTO orders(customer_id, total) VALUES($1,0) RETURNING id', [req.userId]);
    let total = 0;
    for (const it of items) {
      const p = await client.query('SELECT name, price, stock FROM products WHERE id=$1 FOR UPDATE', [it.product_id]);
      if (!p.rows.length) throw new Error('Товар не найден');
      if (p.rows[0].stock < it.quantity) throw new Error(`Недостаточно на складе: ${p.rows[0].name}`);
      const price = Number(p.rows[0].price);
      total += price * it.quantity;
      await client.query('INSERT INTO order_items(order_id,product_id,quantity,price) VALUES($1,$2,$3,$4)',
        [o.rows[0].id, it.product_id, it.quantity, price]);
      await client.query('UPDATE products SET stock = stock - $1 WHERE id=$2', [it.quantity, it.product_id]);
    }
    await client.query('UPDATE orders SET total=$1 WHERE id=$2', [total, o.rows[0].id]);
    await client.query('COMMIT');
    res.status(201).json({ order_id: o.rows[0].id, total });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: e.message });
  } finally { client.release(); }
});

// ===== МОИ ЗАКАЗЫ =====
app.get('/api/my-orders', auth, async (req, res) => {
  const r = await pool.query(`
    SELECT o.id, o.status, o.total, o.created_at,
      json_agg(json_build_object('name', p.name, 'quantity', oi.quantity, 'price', oi.price)) AS items
    FROM orders o
    JOIN order_items oi ON oi.order_id = o.id
    JOIN products p ON p.id = oi.product_id
    WHERE o.customer_id = $1
    GROUP BY o.id ORDER BY o.created_at DESC`, [req.userId]);
  res.json(r.rows);
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log('API на порту ' + PORT));