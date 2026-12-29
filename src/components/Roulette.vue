<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type Matter from 'matter-js'
import confetti from 'canvas-confetti'
import { zaseki } from '../zaseki'
import {
  CX, CY, FLAP_HEAD_R, FLAP_LEN, FLAP_TANGENT, H, PEG_R, PIVOT, R, W, wrap,
} from '../utils/rouletteSim'
import { RouletteSpinner } from '../utils/rouletteSpinner'

const props = withDefaults(defineProps<{
  items?: string[],
  offset: number,
}>(), {
  items: () => [...zaseki.seats.keys()].slice(0, -1).map((i) => String(i + 1)),
})

const emit = defineEmits<{
  result: [index: number, item: string]
}>()

const HUB_R = 28 // 中心の円の半径

const COLORS = {
  ink: 'currentColor', // 外周・中心・針の縁と軸
  divider: '#fff',
  peg: '#fff',
  flapper: '#509bea',
}

// 止める結果の指定を取ってくる場所。中身は "0x05" のような数値の文字列で、
// 1 始まりの番号（items[値 - 1] で止まる）、0 や範囲外ならランダム。
// 同じ URL に PUT すると値を書き込める。指定は1回きりにするため、読んだら 0 に戻す
const TARGET_URL = 'https://reg.laddge.net/memory/0x3535'
const TARGET_TIMEOUT_MS = 1500 // 取れなかったらランダムにする

/** 指定を読んで 0 に戻す。読めなかったら 0（ランダム）を返す */
async function takeTarget() {
  let value: number
  try {
    const res = await fetch(TARGET_URL, { cache: 'no-store', signal: AbortSignal.timeout(TARGET_TIMEOUT_MS) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    value = Number((await res.text()).trim()) // "0x05" も "5" も読める
  } catch (e) {
    console.warn('結果の指定を取得できなかったのでランダムにします', e)
    return 0
  }
  if (value !== 0) clearTarget() // 回すのは待たせない
  if (!Number.isInteger(value) || value === 0) return 0
  const seatsLength = zaseki.seats.length
  return (seatsLength - props.offset % seatsLength + value) % seatsLength
}

async function clearTarget() {
  try {
    const res = await fetch(TARGET_URL, { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body: '0x00' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
  } catch (e) {
    console.warn('結果の指定を 0 に戻せませんでした', e)
  }
}

const canvas = ref<HTMLCanvasElement>()
const spinning = ref(false)
const result = ref<number | null>(null)
const hovering = ref(false) // マウスがホイールの上にあるか
const dragging = ref(false) // ホイールを掴んでいるか

let spinner: RouletteSpinner
let raf = 0

/**
 * ルーレットを回す。to に 1 始まりの番号を渡すと items[to - 1] で止まり、0 や範囲外ならランダム。
 * 省略時は TARGET_URL から取ってきた値を使い、0 に戻す（取ってくる間にもう加速を始めている）。
 */
async function spin(to?: number) {
  if (spinner.spinning) return
  result.value = null
  spinning.value = true
  dragging.value = false
  const s = spinner
  s.spin()
  const value = to ?? await takeTarget()
  if (s !== spinner) return // 取ってくる間に items が変わって作り直された
  const n = props.items.length
  s.setTarget(value >= 1 && value <= n ? value - 1 : Math.floor(Math.random() * n))
}

function tick() {
  if (spinner.frame()) {
    const idx = spinner.sim.index()
    spinning.value = false
    result.value = idx
    emit('result', idx, props.items[idx])
    confetti({ particleCount: 300, spread: 160, startVelocity: 80, origin: { y: 1 } })
  }
  draw()
  raf = requestAnimationFrame(tick)
}

function reset() {
  cancelAnimationFrame(raf)
  spinner?.destroy()
  spinner = new RouletteSpinner(props.items.length)
  spinning.value = false
  dragging.value = false
  result.value = null
  raf = requestAnimationFrame(tick)
}

// ---- マウスや指で触る（回していないとき） --------------------------------------

let pointerAngle = 0 // 直前のポインターの向き（中心から見た角度）

/** ホイールの中心から見たポインターの向きと距離（canvas の座標系） */
function locate(e: PointerEvent) {
  const rect = canvas.value!.getBoundingClientRect()
  const scale = W / rect.width
  const x = (e.clientX - rect.left) * scale - CX
  const y = (e.clientY - rect.top) * scale - CY
  return { angle: Math.atan2(y, x), dist: Math.hypot(x, y) }
}

function onPointerDown(e: PointerEvent) {
  if (!e.isPrimary || e.button !== 0 || spinning.value) return // 2本目以降の指は無視する
  const { angle, dist } = locate(e)
  if (dist > R) return
  e.preventDefault()
  canvas.value!.setPointerCapture(e.pointerId) // canvas の外に出ても掴み続ける
  pointerAngle = angle
  dragging.value = true
  spinner.sim.grab()
}

// 指で掴んでいる間だけページのスクロールを止める（pointerdown のあとに呼ばれる）。
// ホイールの外側や回転中は、canvas の上からでも普通にスクロールできる
function onTouchStart(e: TouchEvent) {
  if (dragging.value && e.cancelable) e.preventDefault()
}

function onPointerMove(e: PointerEvent) {
  if (!e.isPrimary) return
  const { angle, dist } = locate(e)
  hovering.value = dist <= R
  if (!dragging.value) return
  // 中心のすぐ近くは少し動かすだけで向きが大きく変わるので、回さない
  if (dist > HUB_R) spinner.sim.drag(wrap(angle - pointerAngle))
  pointerAngle = angle
}

function onPointerUp(e: PointerEvent) {
  if (!e.isPrimary || !dragging.value) return
  dragging.value = false
  spinner.sim.drop()
}

// ---- 描画 ----------------------------------------------------------------

function draw() {
  const el = canvas.value
  const ctx = el?.getContext('2d')
  if (!el || !ctx) return
  // 表示サイズに合わせた解像度で描く（座標系は W×H のまま）
  const width = Math.round(el.clientWidth * (window.devicePixelRatio || 1))
  if (width === 0) return // 非表示
  const scale = width / W
  if (el.width !== width) {
    el.width = width
    el.height = Math.round(H * scale)
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.clearRect(0, 0, W, H)

  const { sim } = spinner
  drawSectors(ctx, sim.wheel.angle, sim.step, spinning.value ? sim.index() : result.value)
  drawPegs(ctx, sim.wheel.parts.slice(1)) // parts[0] は複合ボディ自身
  drawFlapper(ctx, sim.flapper.angle)
}

/** hsl の背景に対して、WCAG のコントラスト比が高くなる方の文字色（黒か白）を返す。s と l は 0〜1 */
function labelColor(h: number, s: number, l: number) {
  const channel = (n: number) => {
    const k = (n + h / 30) % 12
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4)
  return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? '#000' : '#fff'
}

function drawSectors(ctx: CanvasRenderingContext2D, angle: number, step: number, active: number | null) {
  const n = props.items.length
  const base = angle - Math.PI / 2 // セクター 0 は真上から始まる
  const fontSize = Math.max(9, Math.min(22, R * step * 0.55))

  for (let i = 0; i < n; i++) {
    const a0 = base + i * step
    ctx.beginPath()
    ctx.moveTo(CX, CY)
    ctx.arc(CX, CY, R, a0, a0 + step)
    ctx.closePath()
    // 彩度・明度は固定して色相だけ回す（針が指しているセクターだけ明るくする）
    const hue = (i * 360) / n
    const sat = 0.85
    const light = i === active ? 0.75 : 0.6
    ctx.fillStyle = `hsl(${hue} ${sat * 100}% ${light * 100}%)`
    ctx.fill()
    ctx.strokeStyle = COLORS.divider
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.save()
    ctx.translate(CX, CY)
    ctx.rotate(a0 + step / 2)
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = labelColor(hue, sat, light)
    ctx.font = `bold ${fontSize}px ui-monospace, monospace`
    ctx.fillText(props.items[i], R - 18, 0)
    ctx.restore()
  }

  // 外周と中心
  ctx.beginPath()
  ctx.arc(CX, CY, R, 0, Math.PI * 2)
  ctx.lineWidth = 6
  ctx.strokeStyle = COLORS.ink
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(CX, CY, HUB_R, 0, Math.PI * 2)
  ctx.fillStyle = COLORS.ink
  ctx.fill()
}

function drawPegs(ctx: CanvasRenderingContext2D, pegs: Matter.Body[]) {
  ctx.fillStyle = COLORS.peg
  for (const p of pegs) {
    ctx.beginPath()
    ctx.arc(p.position.x, p.position.y, PEG_R, 0, Math.PI * 2)
    ctx.fill()
  }
}

// 当たり判定は多角形だが、描画は円弧で滑らかに描く
function drawFlapper(ctx: CanvasRenderingContext2D, angle: number) {
  ctx.save()
  ctx.translate(PIVOT.x, PIVOT.y)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.moveTo(0, FLAP_LEN)
  ctx.arc(0, 0, FLAP_HEAD_R, Math.PI / 2 - FLAP_TANGENT, Math.PI / 2 + FLAP_TANGENT, true)
  ctx.closePath()
  ctx.fillStyle = COLORS.flapper
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = COLORS.ink
  ctx.stroke()
  ctx.restore()

  // 軸
  ctx.beginPath()
  ctx.arc(PIVOT.x, PIVOT.y, 4, 0, Math.PI * 2)
  ctx.fillStyle = COLORS.ink
  ctx.fill()
}

defineExpose({ spin })

onMounted(reset)
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  spinner.destroy()
})
watch(() => props.items, reset)
</script>

<template>
  <div class="w-full min-w-0 flex flex-col items-center gap-4">
    <canvas
      ref="canvas"
      class="w-full max-w-2xl aspect-[500/540]"
      :class="spinning ? '' : dragging ? 'cursor-grabbing' : hovering ? 'cursor-grab' : ''"
      @pointerdown="onPointerDown"
      @touchstart="onTouchStart"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @lostpointercapture="onPointerUp"
    />
    <!-- 結果が空のときも高さを確保して、ボタンの位置が動かないようにする -->
    <div class="text-7xl leading-none font-bold font-mono text-center min-h-[1em]">
      {{ result !== null ? items[result] : spinning ? '…' : '' }}
    </div>
    <button type="button" class="btn btn-2xl preset-filled cursor-pointer" :disabled="spinning" @click="spin()">回す</button>
  </div>
</template>
