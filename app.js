import { materials, paints, measure, manual, estimate, mass, fmt } from './core.js'
import { createPreview } from './preview.js'

const $ = (id) => document.getElementById(id)
const icon = (id) => '<svg aria-hidden="true"><use href="assets/icons.svg#' + id + '"/></svg>'
document.querySelectorAll('[data-icon]').forEach((i) => (i.outerHTML = icon(i.dataset.icon)))
const rub = (n) => fmt(n) + ' ₽'
const preview = createPreview($('canvas'))
const example = measure(await (await fetch('assets/demo.json')).json())
const material = () => materials[+$('material').value]
const thickness = () => +$('thickness').value
const paint = () => +$('paint').value
const quantity = () => +$('quantity').value
const texture = (m) =>
  m.metal
    ? 'repeating-linear-gradient(165deg,transparent 0 1px,#050d1e10 1px 2px),linear-gradient(135deg,#45505e,' +
      m.color +
      ' 30%,white 48%,' +
      m.color +
      ' 70%,#566170)'
    : m.color
let mode = 'upload',
  uploaded,
  part,
  filename = '',
  uploadError = '',
  busy = false,
  request = 0
let orderList = []
const key = 'procut.orders.v1'
try {
  orderList = JSON.parse(localStorage.getItem(key)) || []
} catch {}
function options(id, items, values = items.map((_, i) => i)) {
  $(id).replaceChildren(...items.map((s, i) => new Option(s, values[i])))
}
options(
  'material',
  materials.map((m) => m.name),
)
options(
  'paint',
  paints.map((p) => p[0]),
)
function syncThickness(wanted = thickness()) {
  const stl = mode === 'upload' && uploaded?.thickness
  const sizes = stl ? [stl] : material().sizes
  options(
    'thickness',
    sizes.map((t) => fmt(t) + ' мм'),
    sizes,
  )
  $('thickness').disabled = !!stl
  $('thickness').value = sizes.includes(wanted) ? wanted : sizes.includes(3) ? 3 : sizes[0]
}
function modeSwitch(next) {
  mode = next
  for (const name of ['upload', 'manual']) {
    $(name).hidden = name !== mode
    $(name + '-mode').setAttribute('aria-pressed', mode === name)
  }
  syncThickness()
  preview.fit()
  refresh()
}
function shapeChange() {
  const s = $('shape').value
  $('x-label').textContent = s === 'circle' ? 'Диаметр' : s === 'ring' ? 'Внешний диаметр' : 'Длина'
  $('height-wrap').hidden = s === 'circle'
  $('y-label').textContent = s === 'ring' ? 'Внутр. диаметр' : 'Ширина'
  $('mount-hint').hidden = s !== 'mount'
  refresh()
}
function label() {
  if (mode === 'manual') return $('shape').selectedOptions[0].text
  return uploaded ? filename : 'Пример детали'
}
function dimensions() {
  return fmt(part.width) + ' × ' + fmt(part.height) + ' мм'
}
function refresh() {
  const mat = material(),
    t = thickness()
  $('texture').style.background = texture(mat)
  $('paint-dot').className = paint() ? '' : 'none'
  $('paint-dot').style.backgroundColor = paints[paint()][1]
  $('less').disabled = quantity() <= 1
  $('more').disabled = quantity() >= 1000
  $('loaded').hidden = !uploaded
  $('drop').hidden = !!uploaded
  $('filename').textContent = filename
  $('file-info').textContent = uploaded?.thickness
    ? 'Толщина по STL · ' + fmt(t) + ' мм'
    : 'Контур загружен · размеры в мм'
  $('model-name').textContent = label()
  $('error').hidden = true
  $('calculate').disabled = false
  part = null
  try {
    if (mode === 'upload' && (busy || uploadError)) throw Error(busy ? 'Обрабатываем файл…' : uploadError)
    part =
      mode === 'manual'
        ? manual($('shape').value, +$('width').value, +$('height').value)
        : uploaded || example
    $('dimensions').textContent = dimensions()
    $('length').textContent = fmt(+part.length.toFixed(1)) + ' мм'
    const g = mass(part, mat, t)
    $('mass').textContent = g >= 1000 ? fmt(g / 1000) + ' кг' : fmt(+g.toFixed(1)) + ' г'
    preview.set({
      part,
      t,
      color: paints[paint()][1] || mat.color,
      demo: part === example && mat === materials[0] && t === 6 && !paint(),
    })
    if (!mat.sizes.includes(t))
      throw Error('Для этой толщины STL нет выбранного материала. Смените материал или модель.')
    if (!Number.isInteger(quantity()) || quantity() < 1 || quantity() > 1000)
      throw Error('Введите целое количество от 1 до 1 000.')
  } catch (e) {
    $('error').textContent = e.message
    $('error').hidden = false
    $('calculate').disabled = true
    if (!part) {
      preview.clear()
      $('model-name').textContent = busy ? 'Загрузка файла' : 'Нет модели'
      $('dimensions').textContent = $('length').textContent = $('mass').textContent = '—'
    }
  }
}

function view(three) {
  $('three').setAttribute('aria-pressed', three)
  $('two').setAttribute('aria-pressed', !three)
  preview.view(three)
}
$('three').onclick = () => view(true)
$('two').onclick = () => view(false)
$('fit').onclick = preview.fit
$('in').onclick = () => preview.magnify(0.25)
$('out').onclick = () => preview.magnify(-0.25)
function expand() {
  const open = $('viewport').classList.toggle('expanded')
  $('expand').innerHTML = icon(open ? 'minimize-2' : 'maximize-2')
  $('expand').title = open ? 'Свернуть модель' : 'Развернуть модель'
  $('expand').setAttribute('aria-label', $('expand').title)
  document.querySelectorAll('header,.config,#how,footer').forEach((el) => (el.inert = open))
  preview.fit()
}
$('expand').onclick = expand
$('upload-mode').onclick = () => modeSwitch('upload')
$('manual-mode').onclick = () => modeSwitch('manual')
$('material').onchange = () => {
  syncThickness()
  refresh()
}
for (const id of ['paint', 'thickness', 'quantity', 'width', 'height']) $(id).oninput = refresh
$('shape').onchange = shapeChange
$('less').onclick = () => {
  $('quantity').stepDown()
  refresh()
}
$('more').onclick = () => {
  $('quantity').stepUp()
  refresh()
}
function clearFile() {
  request++
  uploaded = null
  busy = false
  filename = uploadError = $('file').value = ''
}
$('remove').onclick = () => {
  clearFile()
  modeSwitch('upload')
}
$('reset').onclick = () => {
  clearFile()
  $('material').value = $('paint').value = 0
  $('quantity').value = 1
  $('shape').value = 'rect'
  $('width').value = 120
  $('height').value = 80
  syncThickness(6)
  modeSwitch('upload')
  shapeChange()
  view(true)
}
$('reset').click()

async function load(file) {
  if (!file) return
  clearFile()
  const current = request
  busy = true
  refresh()
  try {
    if (file.size > 20 * 1024 * 1024) throw Error('Размер файла превышает 20 МБ.')
    const { parseFile } = await import('./import.js')
    const result = await parseFile(file)
    if (current !== request) return
    uploaded = result
    filename = file.name
    syncThickness()
    preview.fit()
  } catch (e) {
    if (current === request) uploadError = e.message || 'Не удалось прочитать файл.'
  } finally {
    if (current === request) {
      busy = false
      refresh()
    }
  }
}
$('drop').onclick = $('swap').onclick = () => $('file').click()
$('file').onchange = (e) => load(e.target.files[0])
$('drop').ondragover = (e) => {
  e.preventDefault()
  $('drop').classList.add('drag')
}
$('drop').ondragleave = () => $('drop').classList.remove('drag')
$('drop').ondrop = (e) => {
  e.preventDefault()
  $('drop').classList.remove('drag')
  load(e.dataTransfer.files[0])
}

const dialog = $('dialog'),
  content = $('content')
function panel(title, body) {
  $('dialog-title').textContent = title
  content.innerHTML = body
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  $('close').focus({ preventScroll: true })
}
$('close').onclick = () => dialog.close()
dialog.onclick = (e) => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
  }
}
const row = (name, value) => '<div class="row"><span>' + name + '</span><b>' + value + '</b></div>'
const primary = (id, text) =>
  '<button class="primary" id="' + id + '">' + text + icon('arrow-right') + '</button>'
function quote() {
  const result = estimate(part, material(), thickness(), quantity(), paint())
  const { material: cost, cutting, finish, total, days } = result
  const specs = [
    label(),
    dimensions(),
    material().name,
    fmt(thickness()) + ' мм',
    paints[paint()][0],
    quantity() + ' шт.',
  ].join(' · ')
  panel(
    'Расчёт стоимости',
    '<div class="note" id="specs"></div><div class="cost">' +
      row('Материал', rub(cost)) +
      row('Подготовка и раскрой', rub(cutting)) +
      (finish ? row('Покраска', rub(finish)) : '') +
      row('Изготовление', days + ' раб. дн.') +
      '</div><div class="cost total">' +
      row('Итого за ' + quantity() + ' шт.', rub(total)) +
      '</div>' +
      (quantity() > 1 ? '<p>' + rub(total / quantity()) + ' за штуку</p>' : '') +
      '<p>Предварительная оценка без доставки. Ставки демонстрационные. Заказ останется в этом браузере и не поступит на производство.</p>' +
      primary('save', 'Создать демозаказ') +
      '<button id="edit" class="outline">Изменить параметры</button>',
  )
  $('specs').textContent = specs
  $('edit').onclick = () => dialog.close()
  $('save').onclick = () => {
    const order = {
      id: 'PC-' + crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0').toUpperCase(),
      specs,
      finish: !!finish,
      total,
      stage: 0,
      date: new Date().toLocaleDateString('ru-RU'),
    }
    orderList.unshift(order)
    persist()
    track(order)
  }
}
$('calculate').onclick = quote
let stored = true
function persist() {
  try {
    localStorage.setItem(key, JSON.stringify(orderList))
  } catch {
    stored = false
  }
}
function stages(o) {
  return [
    'Заказ принят',
    'Проверка чертежа',
    'Раскрой',
    ...(o.finish ? ['Покраска'] : []),
    'Контроль качества',
    'Отправлено',
  ]
}
function track(o) {
  const steps = stages(o)
  panel(
    'Заказ ' + o.id,
    '<div class="note" id="specs"></div><ol class="timeline">' +
      steps
        .map(
          (s, i) =>
            '<li class="' +
            (i < o.stage ? 'done' : i === o.stage ? 'current' : '') +
            '"><span>' +
            (i < o.stage ? icon('check') : i + 1) +
            '</span>' +
            s +
            '</li>',
        )
        .join('') +
      '</ol><p>Деморежим. Этапы меняются вручную, без связи с цехом. ' +
      (stored ? '' : 'Хранилище недоступно. Заказ сохранится только до перезагрузки.') +
      '</p>' +
      (o.stage < steps.length - 1 ? primary('next', 'Следующий этап') : '') +
      '<button id="back" class="outline">Все заказы</button>',
  )
  $('specs').textContent = o.specs + ' · ' + rub(o.total)
  if ($('next'))
    $('next').onclick = () => {
      o.stage++
      persist()
      track(o)
    }
  $('back').onclick = orders
}
function orders() {
  if (!orderList.length) {
    panel(
      'Мои заказы',
      '<div class="empty">' +
        icon('package') +
        '<h3>Здесь пока нет заказов</h3><p>Рассчитайте стоимость детали и создайте демозаказ, чтобы пройти этапы изготовления.</p></div>' +
        primary('begin', 'К калькулятору'),
    )
    $('begin').onclick = () => {
      dialog.close()
      $('calculator').scrollIntoView()
    }
    return
  }
  panel('Мои заказы', '<p>Демозаказы в этом браузере</p><br>')
  for (const o of orderList) {
    const button = document.createElement('button')
    button.className = 'row'
    button.innerHTML = icon('package') + '<span><b></b><small></small></span>' + icon('chevron-right')
    button.querySelector('b').textContent = o.id + ' · ' + stages(o)[o.stage]
    button.querySelector('small').textContent =
      o.date + ' · ' + rub(o.total) + ' · ' + o.specs.split(' · ')[0]
    button.onclick = () => track(o)
    content.append(button)
  }
}
function catalog() {
  panel(
    'Материалы',
    materials
      .map(
        (m) =>
          '<button class="row"><span class="swatch" style="background:' +
          texture(m) +
          '"></span><span>' +
          m.name +
          '<small>' +
          m.note +
          '<br>Толщина ' +
          fmt(m.sizes[0]) +
          '–' +
          fmt(m.sizes.at(-1)) +
          ' мм</small></span>' +
          icon('chevron-right') +
          '</button>',
      )
      .join(''),
  )
  content.querySelectorAll('button').forEach(
    (el, i) =>
      (el.onclick = () => {
        $('material').value = i
        syncThickness()
        refresh()
        dialog.close()
        $('material').focus()
      }),
  )
}
function faq() {
  panel(
    'Вопросы и ответы',
    [
      [
        'Как подготовить файл?',
        'Сохраните одну плоскую деталь с замкнутым внешним контуром и отверстиями. Габариты от 5 до 2 000 мм. Уберите текст, размеры, разметку и пересечения. Размер файла до 20 МБ.',
      ],
      [
        'Какие форматы поддерживаются?',
        'DXF (ASCII, линии, окружности, дуги, прямолинейные полилинии) в миллиметрах. SVG с простыми контурами без трансформаций, размеры в мм или единицах чертежа (1 единица = 1 мм). STL (текстовый или бинарный) в мм, плоская деталь постоянной толщины, лежащая в плоскости XY, без фасок.',
      ],
      [
        'Можно ли рассчитать без файла?',
        'Да. Задайте размеры на вкладке «Задать вручную» или попробуйте расчёт на примере детали.',
      ],
      [
        'Что входит в стоимость?',
        'Материал по площади прямоугольной заготовки, подготовка, длина реза, число контуров, количество деталей и выбранная покраска обеих сторон и торцов. Доставка не включена. Все ставки и сроки демонстрационные.',
      ],
      [
        'Как отследить заказ?',
        'После расчёта создайте демозаказ. Откройте «Мои заказы» и нажимайте «Следующий этап». Данные хранятся в этом браузере. Оплата и реальное изготовление не предусмотрены.',
      ],
      [
        'Куда отправляется чертёж?',
        'Файл обрабатывается в вашем браузере и не отправляется на сервер. У демозаказов локально сохраняются имя файла и параметры расчёта.',
      ],
    ]
      .map(([q, a]) => '<details><summary>' + q + '</summary>' + a + '</details>')
      .join(''),
  )
}
function menu(open) {
  $('nav').classList.toggle('open', open)
  $('menu').setAttribute('aria-expanded', open)
}
$('menu').onclick = () => menu(!$('nav').classList.contains('open'))
document.addEventListener('click', (e) => {
  if (!e.target.closest('#menu')) menu(false)
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    menu(false)
    if ($('viewport').classList.contains('expanded')) expand()
  }
})
document
  .querySelectorAll('[data-panel]')
  .forEach((el) => (el.onclick = () => ({ orders, materials: catalog, faq })[el.dataset.panel]()))
