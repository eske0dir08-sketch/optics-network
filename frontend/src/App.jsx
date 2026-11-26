import { useEffect, useState } from 'react'
const API = import.meta.env.VITE_API_URL || 'http://localhost:5000'

const icons = {
  'Солнцезащитные очки': '🕶️', 'Контактные линзы': '👁️', 'Оправы': '👓',
  'Линзы для очков': '🔍', 'Компьютерные очки': '💻', 'Детские очки': '🧒', 'Аксессуары': '🧴'
}
const emptyForm = { full_name: '', phone: '', email: '', password: '' }

export default function App() {
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [reload, setReload] = useState(0)
  const [cart, setCart] = useState([])

  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'))
  const [token, setToken] = useState(() => localStorage.getItem('token') || '')
  const [view, setView] = useState('shop')
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [orders, setOrders] = useState([])

  useEffect(() => {
    fetch(`${API}/api/categories`).then(r => r.json()).then(setCategories)
  }, [])

  useEffect(() => {
    const q = new URLSearchParams({ search, category })
    fetch(`${API}/api/products?${q}`).then(r => r.json()).then(setProducts)
  }, [search, category, reload])

  const set = k => e => setForm({ ...form, [k]: e.target.value })

  const submitAuth = async e => {
    e.preventDefault(); setError('')
    const r = await fetch(`${API}/api/${mode}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form)
    })
    const d = await r.json()
    if (!r.ok) return setError(d.error)
    localStorage.setItem('token', d.token)
    localStorage.setItem('user', JSON.stringify(d.user))
    setToken(d.token); setUser(d.user); setForm(emptyForm); setView('shop')
  }

  const logout = () => {
    localStorage.removeItem('token'); localStorage.removeItem('user')
    setToken(''); setUser(null); setView('shop')
  }

  const loadOrders = async () => {
    const r = await fetch(`${API}/api/my-orders`, { headers: { Authorization: `Bearer ${token}` } })
    const d = await r.json()
    if (!r.ok) { logout(); return alert(d.error) }
    setOrders(d); setView('orders')
  }

  const add = p => {
    const ex = cart.find(i => i.product_id === p.id)
    if (ex && ex.quantity >= p.stock) return alert('Больше нет на складе')
    if (ex) setCart(cart.map(i => i.product_id === p.id ? { ...i, quantity: i.quantity + 1 } : i))
    else setCart([...cart, { product_id: p.id, quantity: 1, name: p.name, price: Number(p.price) }])
  }
  const remove = id => setCart(cart.filter(i => i.product_id !== id))
  const total = cart.reduce((s, i) => s + i.price * i.quantity, 0)
  const count = cart.reduce((s, i) => s + i.quantity, 0)

  const order = async () => {
    if (!user) return setView('auth')
    const r = await fetch(`${API}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ items: cart })
    })
    const d = await r.json()
    if (!r.ok) return alert(d.error)
    alert(`Заказ №${d.order_id} оформлен на сумму ${d.total.toLocaleString()} ₸`)
    setCart([]); setReload(reload + 1)
  }

  return (
    <>
      <header className="header">
        <div className="container header-inner">
          <div className="logo" onClick={() => setView('shop')}>👓 Optics Network</div>
          <nav className="nav">
            {user ? (
              <>
                <button className="link" onClick={loadOrders}>Мои заказы</button>
                <span className="user">👤 {user.full_name}</span>
                <button className="link" onClick={logout}>Выйти</button>
              </>
            ) : (
              <button className="btn" onClick={() => setView('auth')}>Войти</button>
            )}
            <a href="#cart" className="cart-badge" onClick={() => setView('shop')}>
              🛒 {count} · {total.toLocaleString()} ₸
            </a>
          </nav>
        </div>
      </header>

      {view === 'auth' && (
        <div className="container">
          <div className="auth-box">
            <h2>{mode === 'login' ? 'Вход' : 'Регистрация'}</h2>
            <form onSubmit={submitAuth}>
              {mode === 'register' && (
                <>
                  <input placeholder="ФИО" value={form.full_name} onChange={set('full_name')} />
                  <input placeholder="Телефон" value={form.phone} onChange={set('phone')} />
                </>
              )}
              <input type="email" placeholder="Email" value={form.email} onChange={set('email')} />
              <input type="password" placeholder="Пароль" value={form.password} onChange={set('password')} />
              {error && <p className="error">{error}</p>}
              <button className="btn btn-big" type="submit">
                {mode === 'login' ? 'Войти' : 'Зарегистрироваться'}
              </button>
            </form>
            <p className="switch">
              {mode === 'login' ? 'Нет аккаунта? ' : 'Уже есть аккаунт? '}
              <button className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
                {mode === 'login' ? 'Зарегистрироваться' : 'Войти'}
              </button>
            </p>
          </div>
        </div>
      )}

      {view === 'orders' && (
        <div className="container">
          <section className="cart">
            <h2>Мои заказы</h2>
            {orders.length === 0 ? <p className="empty">Заказов пока нет</p> : orders.map(o => (
              <div className="order" key={o.id}>
                <div className="order-head">
                  <b>Заказ №{o.id}</b>
                  <span>{new Date(o.created_at).toLocaleString('ru-RU')}</span>
                  <span className="status">{o.status === 'new' ? 'Новый' : o.status}</span>
                </div>
                {o.items.map((i, k) => (
                  <div className="cart-row" key={k}>
                    <span>{i.name} × {i.quantity}</span>
                    <span>{(i.price * i.quantity).toLocaleString()} ₸</span>
                  </div>
                ))}
                <div className="cart-total">Итого: {Number(o.total).toLocaleString()} ₸</div>
              </div>
            ))}
          </section>
        </div>
      )}

      {view === 'shop' && (
        <>
          <section className="hero">
            <div className="container">
              <h1>Оптика для всей семьи</h1>
              <p>Оправы, солнцезащитные очки и контактные линзы ведущих брендов</p>
            </div>
          </section>

          <main className="container">
            <div className="filters">
              <input className="search" placeholder="Поиск товара..." value={search}
                onChange={e => setSearch(e.target.value)} />
              <div className="chips">
                <button className={!category ? 'chip active' : 'chip'} onClick={() => setCategory('')}>Все</button>
                {categories.map(c => (
                  <button key={c.id} className={category == c.id ? 'chip active' : 'chip'}
                    onClick={() => setCategory(c.id)}>{c.name}</button>
                ))}
              </div>
            </div>

            <div className="grid">
              {products.map(p => (
                <div className="card" key={p.id}>
                  <div className="card-img">{icons[p.category] || '👓'}</div>
                  <span className="tag">{p.category}</span>
                  <h3>{p.name}</h3>
                  <p className="brand">{p.brand} · в наличии: {p.stock}</p>
                  <p className="desc">{p.description}</p>
                  <div className="card-footer">
                    <span className="price">{Number(p.price).toLocaleString()} ₸</span>
                    <button className="btn" disabled={p.stock === 0} onClick={() => add(p)}>
                      {p.stock === 0 ? 'Нет в наличии' : 'В корзину'}
                    </button>
                  </div>
                </div>
              ))}
              {products.length === 0 && <p className="empty">Ничего не найдено</p>}
            </div>

            <section className="cart" id="cart">
              <h2>Корзина</h2>
              {cart.length === 0 ? <p className="empty">Корзина пуста</p> : (
                <>
                  {cart.map(i => (
                    <div className="cart-row" key={i.product_id}>
                      <span>{i.name} × {i.quantity}</span>
                      <span>{(i.price * i.quantity).toLocaleString()} ₸
                        <button className="remove" onClick={() => remove(i.product_id)}>✕</button></span>
                    </div>
                  ))}
                  <div className="cart-total">Итого: {total.toLocaleString()} ₸</div>
                  <button className="btn btn-big" onClick={order}>
                    {user ? `Оформить заказ (${user.full_name})` : 'Войдите, чтобы оформить заказ'}
                  </button>
                </>
              )}
            </section>
          </main>
        </>
      )}

      <footer className="footer">© 2026 Optics Network · Алматы</footer>
    </>
  )
}