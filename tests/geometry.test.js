import test from 'node:test'
import assert from 'node:assert/strict'
import { estimate, manual, materials, mass, measure } from '../core.js'
import { dxf, stl } from '../import.js'
import { readFileSync } from 'node:fs'

test('Демо-модель с 11 отверстиями', () => {
  const demo = measure(JSON.parse(readFileSync(new URL('../assets/demo.json', import.meta.url))))
  assert.equal(demo.rings.length, 12)
  assert.equal(demo.width, 120)
  assert.equal(demo.height, 80)
  assert.equal(demo.length.toFixed(1), '804.5')
  assert.equal(mass(demo, materials[0], 6).toFixed(1), '103.8')
})
test('Расчёт партии, добавление покраски, материал и толщина', () => {
  const plate = manual('rect', 100, 50)
  assert.equal(plate.area, 5000)
  assert.equal(plate.length, 300)
  assert.equal(mass(plate, materials[1], 2), 78.5)
  const calc = (q, p) => estimate(plate, materials[1], 2, q, p)
  const result = calc(1, false)
  assert.equal(result.material, 10)
  assert.equal(result.cutting, 202)
  assert.equal(result.total, 212)
  assert.equal(calc(1, true).total, 474)
  assert.ok(calc(10, false).total > result.total)
  assert.ok(calc(10, false).total < result.total * 10)
  assert.notEqual(estimate(plate, materials[0], 2, 1, false).total, result.total)
  assert.notEqual(estimate(plate, materials[1], 5, 1, false).total, result.total)
  assert.throws(() => calc(1.5, true))
  assert.throws(() => estimate(plate, materials[1], 13, 1, false))
})
test('Ручные формы и проверка размеров', () => {
  assert.equal(manual('circle', 100).length, 100 * Math.PI)
  assert.equal(manual('ring', 100, 50).area, 1875 * Math.PI)
  assert.equal(manual('mount', 100, 50).rings.length, 5)
  assert.throws(() => manual('ring', 20, 25))
  assert.throws(() => manual('rect', 0, 50))
  assert.throws(() => manual('mount', 20, 20))
})
function drawing(...items) {
  return [0, 'SECTION', 2, 'ENTITIES', ...items.flat(), 0, 'ENDSEC', 0, 'EOF'].join('\n')
}
const line = (x, y, a, b) => [0, 'LINE', 10, x, 20, y, 11, a, 21, b]
test('DXF из отдельных отрезков с отверстием', () => {
  const shape = dxf(
    drawing(line(100, 50, 100, 0), line(0, 0, 100, 0), line(0, 50, 100, 50), line(0, 0, 0, 50), [
      0,
      'CIRCLE',
      10,
      25,
      20,
      25,
      40,
      5,
    ]),
  )
  assert.ok(Math.abs(shape.length - 300 - Math.PI * 10) < 0.01)
  assert.ok(Math.abs(shape.area - 5000 + Math.PI * 25) < 0.02)
})
test('DXF с дугой и замкнутой полилинией', () => {
  const arc = dxf(drawing([0, 'ARC', 10, 0, 20, 0, 40, 10, 50, 0, 51, 180], line(10, 0, -10, 0)))
  assert.ok(Math.abs(arc.length - 20 - 10 * Math.PI) < 0.01)
  assert.equal(dxf(drawing([0, 'LWPOLYLINE', 70, 1, 10, 0, 20, 0, 10, 50, 20, 0, 10, 50, 20, 50])).area, 1250)
})
test('Незамкнутые, пересекающиеся и раздельные контуры отклоняются', () => {
  assert.throws(() => dxf(drawing(line(100, 50, 100, 0))))
  assert.throws(() =>
    measure([
      [
        [0, 0],
        [50, 70],
        [0, 50],
        [100, 0],
      ],
    ]),
  )
  assert.throws(() =>
    measure([
      [
        [0, 0],
        [0, 50],
        [50, 50],
      ],
      [
        [70, 0],
        [80, 50],
        [90, 30],
      ],
    ]),
  )
})
const points = [0, 3].flatMap((z) => [
  [0, 0, z],
  [100, 0, z],
  [100, 50, z],
  [0, 50, z],
])
const faces = [
  [0, 1, 2],
  [0, 2, 3],
  [4, 5, 6],
  [4, 6, 7],
]
for (let i = 0; i < 4; i++) {
  const j = (i + 1) % 4
  faces.push([i, j, i + 4], [j, j + 4, i + 4])
}
function ascii() {
  return new TextEncoder().encode(
    'solid test\n' +
      faces
        .flat()
        .map((j) => 'vertex ' + points[j].join(' '))
        .join('\n') +
      '\nendsolid',
  ).buffer
}
test('Плоская STL 100 × 50 × 3, ASCII и binary', () => {
  const buffer = new ArrayBuffer(84 + 50 * faces.length)
  const view = new DataView(buffer)
  view.setUint32(80, faces.length, true)
  faces.forEach((f, i) =>
    f.forEach((j, k) => points[j].forEach((v, a) => view.setFloat32(96 + 50 * i + 12 * k + 4 * a, v, true))),
  )
  for (const file of [ascii(), buffer]) {
    const part = stl(file)
    assert.equal(part.thickness, 3)
    assert.equal(part.area, 5000)
    assert.equal(part.length, 300)
  }
  points[5][2] = 5
  assert.throws(() => stl(ascii()))
})
