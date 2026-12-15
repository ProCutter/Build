// Демонстрационные коэффициенты для оценки, не коммерческие тарифы.
// Плотность в г/см³, материал в ₽/кг, раскрой в ₽/м при толщине 1 мм.
export const materials = [
  {
    name: 'Алюминий АМг3',
    density: 2.66,
    kg: 430,
    cut: 64,
    sizes: [1, 1.5, 2, 3, 4, 5, 6, 8, 10],
    color: '#bcc3cb',
    metal: true,
    note: 'Лёгкие крепления, корпуса и шасси моделей.',
  },
  {
    name: 'Сталь Ст3',
    density: 7.85,
    kg: 115,
    cut: 42,
    sizes: [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12],
    color: '#737d8b',
    metal: true,
    note: 'Кронштейны и прочные монтажные пластины.',
  },
  {
    name: 'Нержавейка AISI 304',
    density: 7.93,
    kg: 370,
    cut: 72,
    sizes: [1, 1.5, 2, 3, 4, 5, 6, 8],
    color: '#a7a5a0',
    metal: true,
    note: 'Детали для влажной среды, лицевые панели.',
  },
  {
    name: 'Латунь Л63',
    density: 8.44,
    kg: 940,
    cut: 85,
    sizes: [1, 1.5, 2, 3, 4, 5, 6],
    color: '#c19c4b',
    metal: true,
    note: 'Декоративные накладки и элементы макетов.',
  },
  {
    name: 'Акрил (ПММА)',
    density: 1.19,
    kg: 520,
    cut: 36,
    sizes: [2, 3, 4, 5, 6, 8, 10],
    color: '#a1d1eb',
    note: 'Прозрачные панели, макеты и световые элементы.',
  },
  {
    name: 'АБС-пластик',
    density: 1.05,
    kg: 360,
    cut: 52,
    sizes: [1, 1.5, 2, 3, 4, 5, 6, 8],
    color: '#38404e',
    note: 'Фрезерный раскрой корпусов и крышек для электроники.',
  },
  {
    name: 'Фанера берёзовая',
    density: 0.68,
    kg: 140,
    cut: 30,
    sizes: [3, 4, 6, 8, 10, 12],
    color: '#c59561',
    note: 'Каркасы макетов, сборные модели и стенды.',
  },
]
export const paints = [
  ['Без покраски', ''],
  ['Чёрный · RAL 9005', '#222631'],
  ['Белый · RAL 9016', '#f4f4f0'],
  ['Синий · RAL 5005', '#1056aa'],
  ['Красный · RAL 3020', '#ce2629'],
  ['Графит · RAL 7024', '#4b515d'],
]
export const fmt = (n) => n.toLocaleString('ru-RU', { maximumFractionDigits: 2 })
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
export function circle(x, y, r, start = 0, span = 2 * Math.PI) {
  const count = 4 * Math.max(3, Math.ceil((Math.abs(span) * Math.max(32, Math.sqrt(Math.abs(r) * 8))) / 4))
  if (!Number.isFinite(count) || count > 10000 || !(r > 0)) throw Error('Проверьте радиусы на чертеже.')
  return Array.from({ length: count + 1 }, (_, i) => [
    x + r * Math.cos(start + (i * span) / count),
    y + r * Math.sin(start + (i * span) / count),
  ])
}
export function manual(shape, w, h) {
  if (shape === 'circle') h = w
  if (!(w >= 5 && w <= 2000 && h >= 5 && h <= 2000)) throw Error('Размеры должны быть от 5 до 2 000 мм.')
  if (shape === 'ring' && h >= w) throw Error('Внутренний диаметр должен быть меньше наружного.')
  if (shape === 'mount' && Math.min(w, h) < 30)
    throw Error('Для пластины с отверстиями нужны стороны от 30 мм.')
  const round = shape === 'circle' || shape === 'ring'
  const rings = round
    ? [circle(0, 0, w / 2)]
    : [
        [
          [0, 0],
          [w, 0],
          [w, h],
          [0, h],
        ],
      ]
  if (shape === 'ring') rings.push(circle(0, 0, h / 2))
  if (shape === 'mount')
    for (const x of [10, w - 10]) for (const y of [10, h - 10]) rings.push(circle(x, y, 3))
  const part = measure(rings)
  if (round) {
    part.width = part.height = w
    const inner = shape === 'ring' ? h : 0
    part.length = Math.PI * (w + inner)
    part.area = (Math.PI * (w * w - inner * inner)) / 4
  }
  return part
}
function inside([x, y], ring) {
  let yes = false
  for (let i = 0; i < ring.length; i++) {
    const [a, b] = ring[i],
      [c, d] = ring[(i + 1) % ring.length]
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) yes = !yes
  }
  return yes
}
const cross = ([x, y], [a, b], [c, d]) => (a - x) * (d - y) - (b - y) * (c - x)
function checkIntersections(edges) {
  edges.sort((a, b) => a.left - b.left)
  let budget = 2e6
  for (let i = 0; i < edges.length; i++) {
    const { a, b, right, top, bottom } = edges[i]
    for (let j = i + 1; j < edges.length && edges[j].left <= right; j++) {
      if (--budget < 0) throw Error('Слишком сложный контур. Упростите чертёж.')
      const { a: c, b: d, top: t, bottom: v } = edges[j]
      if (t > bottom || v < top || a === d || b === c) continue
      if (cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0)
        throw Error('Контуры пересекаются или касаются. Проверьте чертёж.')
    }
  }
}
export function measure(paths) {
  if (!paths.length || paths.length > 250 || paths.reduce((n, r) => n + r.length, 0) > 30000)
    throw Error('Нужна одна деталь с 1–250 контурами и не более 30 000 точек.')
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    length = 0
  const edges = []
  const loops = paths
    .map((points) => {
      const ring = points.filter((p, i) => !i || dist(p, points[i - 1]) > 1e-7)
      if (ring.length > 1 && dist(ring[0], ring.at(-1)) < 0.0001) ring.pop()
      let area = 0
      ring.forEach((p, i) => {
        const [x, y] = p,
          q = ring[(i + 1) % ring.length]
        minX = Math.min(minX, x)
        maxX = Math.max(maxX, x)
        minY = Math.min(minY, y)
        maxY = Math.max(maxY, y)
        length += dist(p, q)
        area += x * q[1] - y * q[0]
        edges.push({
          a: p,
          b: q,
          left: Math.min(x, q[0]),
          right: Math.max(x, q[0]),
          top: Math.min(y, q[1]),
          bottom: Math.max(y, q[1]),
        })
      })
      if (ring.length < 3 || !(Math.abs(area) > 0.001))
        throw Error('Некорректный контур. Проверьте размеры и замыкание линий.')
      return { ring, area: Math.abs(area / 2) }
    })
    .sort((a, b) => b.area - a.area)
  const width = maxX - minX,
    height = maxY - minY
  if (!(width >= 4.999 && height >= 4.999 && width <= 2000.001 && height <= 2000.001))
    throw Error('Габариты должны быть от 5 до 2 000 мм. Проверьте единицы измерения.')
  checkIntersections(edges)
  let area = loops[0].area
  for (const hole of loops.slice(1)) {
    if (
      !inside(hole.ring[0], loops[0].ring) ||
      loops.slice(1).some((l) => l !== hole && inside(hole.ring[0], l.ring))
    )
      throw Error('Загрузите одну деталь. Разрешены только внешний контур и отверстия внутри него.')
    area -= hole.area
  }
  const rings = loops.map((l) => l.ring.map(([x, y]) => [x - (maxX + minX) / 2, y - (maxY + minY) / 2]))
  return { rings, width, height, length, area }
}
export const mass = (part, mat, t) => (part.area * t * mat.density) / 1000
export function estimate(part, mat, t, qty, paint) {
  if (!Number.isInteger(qty) || qty < 1 || qty > 1000) throw Error('Введите целое количество от 1 до 1 000.')
  if (!mat.sizes.includes(t))
    throw Error('Для выбранного материала нет такой толщины. Измените материал или модель.')
  const material = Math.ceil((part.width * part.height * t * mat.density * mat.kg * qty) / 1e6)
  const cutting = Math.ceil(
    180 + ((part.length / 1000) * mat.cut * Math.sqrt(t) + part.rings.length * 4) * qty,
  )
  const finish = paint ? Math.ceil(250 + ((part.area * 2 + part.length * t) / 1e6) * 1100 * qty) : 0
  const total = material + cutting + finish
  const days = 2 + Math.floor((part.length * qty) / 80000) + (paint ? 2 : 0)
  return { material, cutting, finish, total, days }
}
