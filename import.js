import { circle, dist, measure } from './core.js'
import svgpath from './assets/svgpath.js'

const invalid = 'Не удалось разобрать файл. Проверьте формат и размеры.'
const openError = 'Контур не замкнут или имеет разветвления. Соедините концы линий.'
const complex = 'Слишком сложная геометрия. Упростите контур.'
function ensure(condition, reason = invalid) {
  if (!condition) throw Error(reason)
}
function number(s) {
  ensure(s != null && String(s).trim() !== '' && Number.isFinite(+s))
  return +s
}
// Stitch line and arc endpoints in millimetres. Reject open chains and forks.
function contours() {
  const rings = [],
    links = new Map(),
    chains = []
  const key = (p) => p.map((x) => Math.round(x * 10000)).join(',')
  let count = 0
  function add(points, closed = false) {
    count += points.length
    ensure(count <= 30000, complex)
    if (closed || key(points[0]) === key(points.at(-1))) {
      rings.push(points)
      return
    }
    const chain = { points, start: key(points[0]), end: key(points.at(-1)) }
    chains.push(chain)
    for (const k of [chain.start, chain.end]) {
      if (!links.has(k)) links.set(k, [])
      links.get(k).push(chain)
    }
  }
  function finish() {
    for (const adjacent of links.values()) ensure(adjacent.length === 2, openError)
    for (const chain of chains) {
      if (chain.used) continue
      chain.used = true
      const ring = chain.points.slice()
      let end = chain.end
      while (end !== chain.start) {
        const next = links.get(end).find((c) => !c.used)
        ensure(next, openError)
        next.used = true
        const forward = next.start === end
        ring.push(...(forward ? next.points : next.points.reverse()).slice(1))
        end = forward ? next.end : next.start
      }
      ring.pop()
      rings.push(ring)
    }
    return measure(rings)
  }
  return { add, finish }
}

export function dxf(text) {
  const lines = text
    .trim()
    .split(/\r\n|\n|\r/)
    .map((s) => s.trim())
  ensure(lines.length < 1500000, complex)
  const { add, finish } = contours()
  let entities = false,
    poly
  for (let i = 0; i < lines.length;) {
    const code = lines[i++],
      kind = lines[i++]
    if (code === '9' && kind === '$INSUNITS' && lines[i] === '70')
      ensure(['0', '4'].includes(lines[i + 1]), 'Экспортируйте DXF в миллиметрах.')
    if (code === '2' && kind === 'ENTITIES') {
      entities = true
      continue
    }
    if (!entities || code !== '0') continue
    if (kind === 'ENDSEC') break
    const values = {}
    while (i < lines.length && lines[i] !== '0') {
      const id = number(lines[i++])
      ;(values[id] ??= []).push(lines[i++])
    }
    const num = (c, j = 0) => number(values[c]?.[j])
    const point = (c = 10, j = 0) => [num(c, j), num(c + 10, j)]
    ensure(!values[230] || num(230) === 1, 'Экспортируйте DXF в плоскости XY.')
    ensure(!values[42]?.some((v) => +v !== 0), 'Преобразуйте дуги полилиний в объекты ARC.')
    switch (kind) {
      case 'CIRCLE':
        add(circle(...point(), num(40)), true)
        break
      case 'LINE':
        add([point(), point(11)])
        break
      case 'ARC': {
        const angle = (num(51) - num(50) + 360) % 360
        ensure(angle > 0)
        add(circle(...point(), num(40), (num(50) * Math.PI) / 180, (angle * Math.PI) / 180))
        break
      }
      case 'LWPOLYLINE':
        ensure(values[10]?.length >= 2 && values[10].length === values[20]?.length)
        add(
          values[10].map((_, j) => point(10, j)),
          !!(values[70]?.[0] & 1),
        )
        break
      case 'POLYLINE':
        poly = { points: [], closed: !!(values[70]?.[0] & 1) }
        break
      case 'VERTEX':
        ensure(poly)
        poly.points.push(point())
        break
      case 'SEQEND':
        ensure(poly?.points.length >= 2)
        add(poly.points, poly.closed)
        poly = null
        break
      default:
        throw Error('В DXF есть неподдерживаемые объекты. Оставьте линии, дуги, окружности и полилинии.')
    }
  }
  ensure(entities && !poly)
  return finish()
}

// A sheet part has only two Z levels and vertical walls. A mid-plane section
// includes both the outside profile and the through holes, without cap diagonals.
export function stl(buffer) {
  const reason = 'Нужна плоская STL-модель постоянной толщины без фасок, в плоскости XY.'
  const data = new DataView(buffer)
  const n = buffer.byteLength >= 84 ? data.getUint32(80, true) : 0
  let vertices = []
  if (n > 0 && 84 + n * 50 === buffer.byteLength) {
    ensure(n <= 60000, complex)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 3; j++) {
        vertices.push([0, 4, 8].map((k) => number(data.getFloat32(96 + 50 * i + j * 12 + k, true))))
      }
  } else {
    const s = new TextDecoder().decode(buffer)
    ensure(/^\s*solid/i.test(s) && /endsolid/i.test(s))
    for (const v of s.matchAll(/\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/gi)) {
      vertices.push(v.slice(1).map(number))
      ensure(vertices.length <= 180000, complex)
    }
  }
  ensure(vertices.length >= 12 && vertices.length % 3 === 0)
  const z = vertices.map((v) => v[2])
  const low = z.reduce((min, k) => Math.min(min, k)),
    high = z.reduce((max, k) => Math.max(max, k))
  ensure(high - low > 0.01 && z.every((k) => Math.min(high - k, k - low) < 0.0001), reason)
  const { add, finish } = contours()
  let top = 0,
    bottom = 0
  for (let i = 0; i < vertices.length; i += 3) {
    const tri = vertices.slice(i, i + 3)
    const points = []
    for (let j = 0; j < 3; j++) {
      const a = tri[j],
        b = tri[(j + 1) % 3]
      if (Math.abs(a[2] - b[2]) > 0.0001) points.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
    }
    if (points.length === 0) {
      const [[a, b, c], [d, e], [f, g]] = tri
      const area = Math.abs((d - a) * (g - b) - (e - b) * (f - a)) / 2
      if (Math.abs(c - low) < 0.0001) bottom += area
      else top += area
    } else {
      const [[a, b], [d, e], [f, g]] = tri
      ensure(Math.abs((d - a) * (g - b) - (e - b) * (f - a)) < 0.0001, reason)
      add(points)
    }
  }
  const part = finish()
  ensure(Math.abs(top - part.area) < part.area * 0.001 && Math.abs(bottom - top) < top * 0.001, reason)
  return { ...part, thickness: +(high - low).toFixed(3) }
}

// Parse numeric geometry only. Never mount, execute or render the supplied XML.
export function svg(text) {
  ensure(!/<!ENTITY|<!DOCTYPE|<\?xml-stylesheet/i.test(text))
  const root = new DOMParser().parseFromString(text, 'application/xml').documentElement
  ensure(root.localName === 'svg')
  const { add, finish } = contours()
  const list = (a) =>
    a
      .trim()
      .split(/[\s,]+/)
      .map(number)
  const view = root.hasAttribute('viewBox') ? list(root.getAttribute('viewBox')) : null
  function mm(attr) {
    if (attr == null || attr.endsWith('%')) return null
    const value = number(attr.replace(/(mm|cm|in|px)$/, ''))
    return value * (attr.endsWith('cm') ? 10 : attr.endsWith('in') ? 25.4 : 1)
  }
  const w = mm(root.getAttribute('width')),
    h = mm(root.getAttribute('height'))
  const scale = view && w ? w / view[2] : view && h ? h / view[3] : 1
  ensure(
    scale > 0 && (!view || !h || Math.abs(scale * view[3] - h) < 0.01 * h),
    'Проверьте размеры и пропорции viewBox в SVG.',
  )
  const point = (x, y) => [x * scale, -y * scale]
  function path(d) {
    ensure(d?.length && d.length <= 500000, complex)
    const curve = svgpath(d)
    ensure(!curve.err)
    let p = []
    curve
      .abs()
      .unshort()
      .unarc()
      .iterate(([cmd, ...v]) => {
        const a = p.at(-1)
        if (cmd === 'M') {
          if (p.length > 1) add(p)
          p = [point(...v)]
        } else if (cmd === 'Z') {
          ensure(p.length >= 3)
          add(p, true)
          p = []
        } else {
          ensure(a)
          if (cmd === 'H') p.push([v[0] * scale, a[1]])
          else if (cmd === 'V') p.push([a[0], -v[0] * scale])
          else if (cmd === 'L') p.push(point(...v))
          else {
            ensure(cmd === 'Q' || cmd === 'C')
            const b = point(v[0], v[1]),
              c = point(v[2], v[3]),
              e = cmd === 'C' ? point(v[4], v[5]) : null
            for (let j = 1; j <= 48; j++) {
              const t = j / 48,
                u = 1 - t
              p.push(
                [0, 1].map((k) =>
                  e
                    ? u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * e[k]
                    : u * u * a[k] + 2 * u * t * b[k] + t * t * c[k],
                ),
              )
            }
          }
          ensure(p.length <= 30000, complex)
        }
      })
    if (p.length > 1) add(p)
  }
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const get = (k) => el.getAttribute(k)
    const val = (k, def) => number(get(k)?.replace(/mm$/, '') ?? def)
    ensure(
      !get('transform') && !/transform|display\s*:\s*none/.test(get('style') || ''),
      'Перед экспортом SVG примените трансформации и удалите скрытые слои.',
    )
    switch (el.localName) {
      case 'svg':
        ensure(el === root)
        break
      case 'g':
      case 'title':
      case 'desc':
      case 'defs':
        break
      case 'path':
        path(get('d'))
        break
      case 'line':
        add([point(val('x1', 0), val('y1', 0)), point(val('x2', 0), val('y2', 0))])
        break
      case 'polygon':
      case 'polyline': {
        const v = list(get('points') || '')
        ensure(v.length % 2 === 0 && v.length >= 4)
        add(
          Array.from({ length: v.length / 2 }, (_, i) => point(v[i * 2], v[i * 2 + 1])),
          el.localName === 'polygon',
        )
        break
      }
      case 'rect': {
        const x = val('x', 0),
          y = val('y', 0),
          a = val('width'),
          b = val('height')
        ensure(
          a > 0 && b > 0 && !val('rx', 0) && !val('ry', 0),
          'Преобразуйте скруглённые прямоугольники в контуры SVG.',
        )
        add([point(x, y), point(x + a, y), point(x + a, y + b), point(x, y + b)], true)
        break
      }
      case 'circle':
        add(circle(...point(val('cx', 0), val('cy', 0)), val('r') * scale), true)
        break
      default:
        throw Error('Оставьте в SVG только контуры, многоугольники, прямоугольники, линии и окружности.')
    }
  }
  return finish()
}
export async function parseFile(file) {
  switch (file.name.split('.').pop().toLowerCase()) {
    case 'svg':
      return svg(await file.text())
    case 'stl':
      return stl(await file.arrayBuffer())
    case 'dxf':
      return dxf(await file.text())
    default:
      throw Error('Выберите файл DXF, SVG или STL.')
  }
}
