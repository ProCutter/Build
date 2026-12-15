import { fmt } from './core.js'
const plate = new Image()
plate.src = 'assets/plate.webp'
const blue = '#2964ec'

function dimension(ctx, a, b, text, offset, size) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const len = Math.hypot(dx, dy)
  if (len < 55) return
  ctx.save()
  ctx.translate(...a)
  ctx.rotate(Math.atan2(dy, dx))
  ctx.strokeStyle = ctx.fillStyle = blue
  ctx.lineWidth = 0.9
  ctx.beginPath()
  for (const x of [0, len]) {
    ctx.moveTo(x, 4)
    ctx.lineTo(x, offset + 6)
  }
  ctx.moveTo(0, offset)
  ctx.lineTo(len, offset)
  ctx.stroke()
  ctx.translate(0, offset)
  for (const [x, tail] of [
    [0, 7],
    [len, len - 7],
  ]) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(tail, -2.4)
    ctx.lineTo(tail, 2.4)
    ctx.fill()
  }
  ctx.font = '550 ' + size + 'px Inter, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, len / 2, size * 0.95 + 1)
  ctx.restore()
}

function outline(rings, project) {
  const path = new Path2D()
  for (const r of rings) {
    path.moveTo(...project(...r[0]))
    for (let i = 1; i < r.length; i++) path.lineTo(...project(...r[i]))
    path.closePath()
  }
  return path
}
function shade(ctx, path, w, h, color, depth) {
  // Extrude the profile with a darker edge. All contours use the even-odd rule.
  ctx.save()
  ctx.fillStyle = color
  ctx.filter = 'brightness(.54)'
  for (let i = 0; i < depth; i++) {
    ctx.fill(path, 'evenodd')
    ctx.translate(0, -1)
  }
  ctx.restore()
  ctx.save()
  ctx.translate(0, -depth)
  ctx.fillStyle = color
  ctx.fill(path, 'evenodd')
  const grad = ctx.createLinearGradient(-w / 4, -h / 4, w / 4, h / 4)
  grad.addColorStop(0, '#0001')
  grad.addColorStop(0.4, '#ffffff60')
  grad.addColorStop(0.8, '#ffffff09')
  grad.addColorStop(1, '#0002')
  ctx.fillStyle = grad
  ctx.fill(path, 'evenodd')
  ctx.strokeStyle = '#ffffffaa'
  ctx.lineWidth = 0.7
  ctx.stroke(path)
  ctx.restore()
}
export function createPreview(el) {
  const ctx = el.getContext('2d')
  let model,
    three = true,
    zoom = 1,
    pan = [0, 0],
    drag
  function draw() {
    el.style.touchAction = zoom > 1 ? 'none' : 'auto'
    el.style.cursor = zoom > 1 ? 'grab' : 'default'
    if (!model) return
    const { part, t, color, demo } = model
    const { width: w, height: h, rings } = part
    const W = el.clientWidth,
      H = el.clientHeight
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    el.width = W * ratio
    el.height = H * ratio
    ctx.scale(ratio, ratio)
    const compact = W < 490
    const offset = compact ? 13 : 19,
      label = compact ? 11 : 13
    const [xx, xy, yx, yy, zz] = three ? [0.82904, -0.34428, -0.55919, -0.51041, 0.78801] : [1, 0, 0, -1, 0]
    const scale =
      zoom *
      Math.min(
        (W - (compact ? 68 : 104)) / (w * xx - h * yx),
        (H - (compact ? 129 : 142)) / (t * zz - w * xy - h * yy),
      )
    const d = Math.min(t * zz * scale, H * 0.25)
    ctx.translate(W / 2 + pan[0] + (three ? 0 : 12), H / 2 + d / 2 - 9 + pan[1])
    const project = (x, y) => [(x * xx + y * yx) * scale, (x * xy + y * yy) * scale]
    const path = outline(rings, project)
    if (three) {
      for (const [blur, y, alpha] of [
        [18, 10, 0.17],
        [4, 2, 0.19],
      ]) {
        ctx.save()
        ctx.translate(0, 3000)
        ctx.shadowOffsetY = (-3000 + y) * ratio
        ctx.shadowBlur = blur * ratio
        ctx.shadowColor = 'rgba(23,39,68,' + alpha + ')'
        ctx.fill(path, 'evenodd')
        ctx.restore()
      }
      if (demo && plate.naturalWidth) {
        const width = 150 * scale
        ctx.drawImage(plate, -width / 2, -width * 0.375 - d / 2, width, width * 0.75)
      } else shade(ctx, path, W, H, color, d)
    } else {
      ctx.fillStyle = '#336dfa12'
      ctx.strokeStyle = blue
      ctx.lineWidth = 1.6
      ctx.fill(path, 'evenodd')
      ctx.stroke(path)
    }
    const corner = project(-w / 2, -h / 2)
    dimension(ctx, project(-w / 2, h / 2), corner, fmt(h) + ' мм', offset, label)
    dimension(ctx, corner, project(w / 2, -h / 2), fmt(w) + ' мм', offset, label)
  }
  function fit() {
    zoom = 1
    pan = [0, 0]
    draw()
  }
  function magnify(step) {
    zoom = Math.max(0.6, Math.min(3, zoom + step))
    pan = [0, 0]
    draw()
  }
  el.onpointerdown = (e) => {
    if (zoom <= 1) return
    el.setPointerCapture(e.pointerId)
    drag = [e.clientX - pan[0], e.clientY - pan[1]]
  }
  el.onpointermove = (e) => {
    if (!drag) return
    pan = [e.clientX - drag[0], e.clientY - drag[1]]
    draw()
  }
  el.onpointercancel = el.onpointerup = () => {
    drag = null
  }
  plate.onload = draw
  document.fonts.ready.then(draw)
  new ResizeObserver(draw).observe(el)
  return {
    fit,
    magnify,
    clear() {
      model = null
      el.width = el.width
    },
    view(d) {
      three = d
      fit()
    },
    set(data) {
      model = data
      draw()
    },
  }
}
