import Matter from 'matter-js'

const { Engine, Bodies, Body, Composite, Constraint, Vertices } = Matter

const TAU = Math.PI * 2

// ---- 形と大きさ（canvas の座標系） ----------------------------------------

export const W = 500
export const H = 540
export const CX = W / 2
export const CY = H / 2 + 20
export const R = 220 // ホイール半径
export const PEG_R = 4 // ピン半径
const PEG_DIST = R - 10 // 中心からピンまでの距離
export const PIVOT = { x: CX, y: CY - R - 24 } // 針の軸
export const FLAP_LEN = 44 // 軸から針の先端までの距離
export const FLAP_HEAD_R = 13 // しずくの丸い頭の半径（中心＝軸）
// 先端から頭の円に引いた接線が、軸→先端の向きとなす角
export const FLAP_TANGENT = Math.acos(FLAP_HEAD_R / FLAP_LEN)

// ---- 物理パラメータ ------------------------------------------------------

const WHEEL_FRICTION_AIR = 0.01 // 大きいほど早く止まる
const FLAP_SPRING = 2 // 針を真下に戻すバネの強さ（大きいほど強く戻る）
const FLAP_DAMPING = 0.6 // 戻ったときの行き過ぎを抑える減衰（バネに合わせて調整）
const FLAP_MAX_ANGLE = 1.0 // 針の振れ幅の上限（これ以上は回り込まないようにする）

// 1フレームを何回に刻んで計算するか。速く回っている間だけ細かく刻んでピンのすり抜けを防ぎ、
// 遅いときは刻みを減らして計算を軽くする（結果を予測するシミュレーションを速くするため）
const FRAME_MS = 1000 / 60
const SUBSTEPS = 10 // 最大（モーターで回している間は常にこれ）
const MIN_SUBSTEPS = 3
const MAX_MOVE = 5.5 // 1サブステップでピン・針の先端が動いてよい距離（px）

// 停止判定（角速度は 1フレームあたりの rad）
const STILL_WHEEL = 0.004
const STILL_FLAP = 0.02
const STILL_FRAMES = 30 // このフレーム数だけ静止したら停止とみなす
const MAX_FRAMES = 60 * 60 // 手を離してからの打ち切り（60秒）

// ---- 回し方：ゆっくり加速 → 一定速度で約1秒 → 手を離して自然に減速 --------

const CRUISE_SPEED = 0.25 // 一定速度（rad / フレーム。約 2.4 回転/秒）
const ACCEL_FRAMES = 2 * 60 // 加速にかける時間（2秒）
const CRUISE_SUBS_PER_SEC = 60 * SUBSTEPS
const MIN_RELEASE = 1 * CRUISE_SUBS_PER_SEC // 一定速度で回す最短時間（1秒）
// 一定速度の区間を1回転ぶん延ばせば、どのセクターにも合わせられる
const CRUISE_PER_SUB = CRUISE_SPEED / SUBSTEPS // 1サブステップで進む角度（およそ）
const RELEASE_RANGE = Math.ceil(TAU / CRUISE_PER_SUB)

// ---- 手で触る（回していないとき） ------------------------------------------

const DRAG_FOLLOW = 0.4 // 1フレームでポインターとのずれをどれだけ詰めるか
const DRAG_MAX_SPEED = CRUISE_SPEED // これより速いとピンが針をすり抜けるので、遅れて追いかけさせる

// 加速カーブ（ゆっくり動き出して、なめらかに一定速度につなぐ）
function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
}

// 角度差を (-π, π] に正規化
export function wrap(a: number) {
  a %= TAU
  if (a > Math.PI) a -= TAU
  if (a <= -Math.PI) a += TAU
  return a
}

// ---- 針の形 --------------------------------------------------------------

// しずく型の輪郭（軸を原点、先端を +y 方向に置いたローカル座標）。先端と、頭側の円弧でできた凸形
const FLAP_SHAPE = (() => {
  const pts = [{ x: 0, y: FLAP_LEN }]
  const segs = 20
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI / 2 - FLAP_TANGENT - (i / segs) * (TAU - 2 * FLAP_TANGENT)
    pts.push({ x: FLAP_HEAD_R * Math.cos(a), y: FLAP_HEAD_R * Math.sin(a) })
  }
  return pts
})()
const FLAP_CENTROID = Vertices.centre(FLAP_SHAPE) // 重心（軸からのオフセット）
// 形が変わってもバネの効き方が変わらないよう、質量は以前の棒（6×44, 密度0.004）に揃える
const FLAP_MASS = 0.004 * 6 * 44

// ローカル座標の点を、針の角度 a で回して軸基準のワールド座標にする
function flapPoint(local: Matter.Vector, a: number) {
  return {
    x: PIVOT.x + local.x * Math.cos(a) - local.y * Math.sin(a),
    y: PIVOT.y + local.x * Math.sin(a) + local.y * Math.cos(a),
  }
}

// ---- シミュレーション ------------------------------------------------------

/**
 * ルーレットの物理シミュレーション。
 * 同じ（セクター数, 開始角度, 開始角速度, 手を離すタイミング）からは必ず同じ結果になるので、
 * 画面に出さずに最後まで回して止まる位置を予測できる。
 */
export class RouletteSim {
  readonly engine: Matter.Engine
  readonly wheel: Matter.Body
  readonly flapper: Matter.Body
  readonly n: number
  readonly step: number // 1セクターの角度

  private _spinning = false
  private dragTarget: number | null = null // 手で掴んでいる間の、ホイールの目標角度
  private startSpeed = 0 // 加速し始めたときの角速度
  private accelFrames = 0 // 加速し始めてからのフレーム数
  private _cruiseSubs = 0 // 一定速度になってからのサブステップ数
  private releaseAt = Infinity // 一定速度になってからこのサブステップ数でモーターを切る
  private freeFrames = 0 // 手を離してからのフレーム数
  private stillFrames = 0

  constructor(n: number, angle = 0) {
    this.n = Math.max(n, 1)
    this.step = TAU / this.n
    this.engine = Engine.create()
    this.engine.gravity.y = 1
    this.wheel = this.createWheel(angle)
    this.flapper = this.createFlapper()
    const pin = Constraint.create({
      pointA: { ...PIVOT },
      bodyB: this.flapper,
      pointB: { x: -FLAP_CENTROID.x, y: -FLAP_CENTROID.y },
      length: 0,
      stiffness: 1,
    })
    Composite.add(this.engine.world, [this.wheel, this.flapper, pin])
  }

  // ホイール：セクター境界にピンを並べた複合ボディ（円盤自体は当たり判定なし）
  private createWheel(angle: number) {
    const pegs = Array.from({ length: this.n }, (_, i) => {
      const a = -Math.PI / 2 + i * this.step
      return Bodies.circle(CX + PEG_DIST * Math.cos(a), CY + PEG_DIST * Math.sin(a), PEG_R)
    })
    const wheel = Body.create({ parts: pegs, frictionAir: WHEEL_FRICTION_AIR, friction: 0, restitution: 0.2 })
    // 円盤相当の質量・慣性モーメントを与える
    const disc = Bodies.circle(CX, CY, R, { density: 0.002 })
    Body.setMass(wheel, disc.mass)
    Body.setInertia(wheel, disc.inertia)
    Body.setPosition(wheel, { x: CX, y: CY })
    Body.setAngle(wheel, angle)
    return wheel
  }

  // 針：しずく型の振り子。丸い頭の中心を軸にして吊るす
  private createFlapper() {
    const c = flapPoint(FLAP_CENTROID, 0)
    const flapper = Bodies.fromVertices(c.x, c.y, [FLAP_SHAPE], { frictionAir: 0.1, friction: 0, restitution: 0.3 })
    Body.setMass(flapper, FLAP_MASS)
    return flapper
  }

  destroy() {
    Engine.clear(this.engine)
  }

  get spinning() {
    return this._spinning
  }

  get cruiseSubs() {
    return this._cruiseSubs
  }

  /** モーターが回している間（加速〜一定速度）か */
  get driving() {
    return this._spinning && (this.accelFrames < ACCEL_FRAMES || this._cruiseSubs < this.releaseAt)
  }

  /**
   * 加速したあと、一定速度で releaseAt サブステップ回してからモーターを切り、自然に減速させる。
   * 省略した場合は setRelease() するまで一定速度で回り続ける（モーター中の動きは releaseAt によらず同じ）。
   * startSpeed は加速し始めの角速度（手で回した勢いが残っているとき用）。
   */
  spin(releaseAt = Infinity, startSpeed = 0) {
    this._spinning = true
    this.dragTarget = null
    this.startSpeed = startSpeed
    this.accelFrames = 0
    this._cruiseSubs = 0
    this.releaseAt = releaseAt
    this.freeFrames = 0
    this.stillFrames = 0
  }

  /** モーターを切るタイミングを決める。もう過ぎていたら false */
  setRelease(releaseAt: number) {
    if (this._cruiseSubs >= releaseAt) return false
    this.releaseAt = releaseAt
    return true
  }

  /** ホイールを手で掴む（回していないときだけ） */
  grab() {
    if (!this._spinning) this.dragTarget = this.wheel.angle
  }

  /** 掴んだまま delta ラジアン動かす */
  drag(delta: number) {
    if (this.dragTarget !== null) this.dragTarget += delta
  }

  /** 手を離す。そのときの勢いのまま自然に減速する */
  drop() {
    this.dragTarget = null
  }

  /** 1フレーム（1/60秒）進める。回転が止まったフレームで true を返す */
  frame(): boolean {
    const { engine, wheel, flapper } = this
    const accel = this.accelFrames < ACCEL_FRAMES
    const substeps = this.substeps()
    for (let i = 0; i < substeps; i++) {
      // 重力に加えてバネで針を真下に引き戻す（torque は update ごとにリセットされる）
      flapper.torque = -FLAP_SPRING * flapper.angle - FLAP_DAMPING * Body.getAngularVelocity(flapper)
      if (this.driving) {
        // モーター：ピンが針に当たっても速度を保つ
        const t = accel ? (this.accelFrames + i / substeps) / ACCEL_FRAMES : 1
        Body.setAngularVelocity(wheel, this.startSpeed + (CRUISE_SPEED - this.startSpeed) * easeInOut(t))
        if (!accel) this._cruiseSubs++
      } else if (this.dragTarget !== null) {
        const v = (this.dragTarget - wheel.angle) * DRAG_FOLLOW
        Body.setAngularVelocity(wheel, Math.max(-DRAG_MAX_SPEED, Math.min(DRAG_MAX_SPEED, v)))
      }
      Engine.update(engine, FRAME_MS / substeps)
      // ホイールは中心に固定して回転だけさせる
      Body.setPosition(wheel, { x: CX, y: CY })
      Body.setVelocity(wheel, { x: 0, y: 0 })
      this.clampFlapper()
    }

    if (accel && this._spinning) this.accelFrames++
    if (!this._spinning || this.driving) return false
    return this.checkStopped()
  }

  // このフレームの刻み数：1フレームでピン・針の先端が動く距離から決める
  private substeps() {
    if (this.driving || this.dragTarget !== null) return SUBSTEPS
    const move = Math.max(
      Math.abs(Body.getAngularVelocity(this.wheel)) * PEG_DIST,
      Math.abs(Body.getAngularVelocity(this.flapper)) * FLAP_LEN,
    )
    return Math.min(SUBSTEPS, Math.max(MIN_SUBSTEPS, Math.ceil(move / MAX_MOVE)))
  }

  private checkStopped() {
    this.freeFrames++
    const still = Math.abs(Body.getAngularVelocity(this.wheel)) < STILL_WHEEL
      && Math.abs(Body.getAngularVelocity(this.flapper)) < STILL_FLAP
    this.stillFrames = still ? this.stillFrames + 1 : 0
    if (this.stillFrames <= STILL_FRAMES && this.freeFrames <= MAX_FRAMES) return false
    this._spinning = false
    Body.setAngularVelocity(this.wheel, 0)
    return true
  }

  private clampFlapper() {
    const f = this.flapper
    if (Math.abs(f.angle) <= FLAP_MAX_ANGLE) return
    const a = Math.sign(f.angle) * FLAP_MAX_ANGLE
    Body.setAngle(f, a)
    Body.setPosition(f, flapPoint(FLAP_CENTROID, a))
    Body.setAngularVelocity(f, 0)
    Body.setVelocity(f, { x: 0, y: 0 })
  }

  /** 針の先端が指しているセクター */
  index() {
    const tip = flapPoint({ x: 0, y: FLAP_LEN }, this.flapper.angle)
    const a = Math.atan2(tip.y - CY, tip.x - CX)
    let rel = (a + Math.PI / 2 - this.wheel.angle) % TAU
    if (rel < 0) rel += TAU
    return Math.floor(rel / this.step) % this.n
  }
}

// ---- 手を離すタイミングの探索 ----------------------------------------------

// 直近のシミュレーション結果（セクター数ごと）。次の探索の初期値に使う
const lastRun = new Map<number, { release: number, rotation: number }>()

/**
 * 画面に出さずに最後まで回し、止まったときの角度とセクターを返す。
 * 1フレーム進めるごとに yield するので、呼び出し側で少しずつ進められる。
 */
function* simulate(n: number, angle: number, speed: number, releaseAt: number) {
  const sim = new RouletteSim(n, angle)
  sim.spin(releaseAt, speed)
  while (!sim.frame()) yield
  const res = { angle: sim.wheel.angle, index: sim.index() }
  sim.destroy()
  lastRun.set(n, { release: releaseAt, rotation: res.angle - angle })
  return res
}

/**
 * 開始角度 angle・開始角速度 speed から回して target のセクターで止まるよう、モーターを切るタイミング
 * （一定速度になってからのサブステップ数）を探す。min〜min+1回転ぶん の範囲で調整する。
 *
 * 切るタイミングを1サブステップ遅らせると、止まる角度もほぼ1サブステップぶん（一定速度での回転量）
 * ずれるだけなので、「止まった角度のずれ ÷ 1サブステップの角度」だけずらせば合う。
 * 前回の結果から初期値を立てるので、たいていシミュレーション1〜2回で決まる。
 *
 * シミュレーションを1フレーム進めるごとに yield し、最後に結果を return するジェネレーター。
 */
export function* findRelease(
  n: number, angle: number, speed: number, target: number, min = MIN_RELEASE,
): Generator<void, number> {
  // 針は真上にあるので、止まる角度は -(target + 0.5) セクターを狙う
  const aim = -(target + 0.5) * (TAU / Math.max(n, 1))
  const fit = (r: number) => min + ((((r - min) % RELEASE_RANGE) + RELEASE_RANGE) % RELEASE_RANGE)
  const shift = (r: number, stopAngle: number) => fit(r + Math.round(wrap(aim - stopAngle) / CRUISE_PER_SUB))

  const last = lastRun.get(n)
  let release = last ? shift(last.release, angle + last.rotation) : min
  let best = { release, err: Infinity }
  const tried = new Set<number>()
  for (let iter = 0; iter < 12; iter++) {
    tried.add(release)
    const res = yield* simulate(n, angle, speed, release)
    if (res.index === target) return release
    const err = Math.abs(wrap(aim - res.angle))
    if (err < best.err) best = { release, err }
    let next = shift(release, res.angle)
    // ピンの当たり方でずれが収まらないときは、いちばん近かったところの前後を1つずつ試す
    for (let d = 1; tried.has(next) && d < 50; d++) next = fit(best.release + (d % 2 ? 1 : -1) * Math.ceil(d / 2))
    release = next
  }
  return best.release
}

// ---- 画面で回すルーレット --------------------------------------------------

/**
 * 画面に表示するルーレット。spin() するとすぐ加速を始め、加速〜一定速度で回っている間に
 * 毎フレーム少しずつ探索を進めて、狙ったセクターで止まるタイミングで手を離す。
 */
export class RouletteSpinner {
  private _sim: RouletteSim
  private search: { gen: Generator<void, number>, target: number } | null = null
  private startAngle = 0 // 今回の回転を始めた角度（探索もここから回す）
  private startSpeed = 0 // そのときの角速度（手で回した勢いが残っていれば 0 でない）
  private targeted = false // 今回の回転で止めるセクターを決めたか
  private readonly searchBudgetMs: number // 探索に使う1フレームあたりの時間

  constructor(n: number, searchBudgetMs = 4) {
    this._sim = new RouletteSim(n)
    this.searchBudgetMs = searchBudgetMs
  }

  /** 描画用。spin() のたびに作り直されるので毎回参照し直すこと */
  get sim() {
    return this._sim
  }

  get spinning() {
    return this._sim.spinning
  }

  destroy() {
    this._sim.destroy()
    this.search = null
  }

  /**
   * target のセクター（0 〜 n-1）で止まるように回す。
   * target を省略するとすぐに加速だけ始め、あとから setTarget() で決められる。
   */
  spin(target?: number) {
    if (this.spinning) return
    // 探索と同じ状態から回すため、今の角度でシミュレーションを作り直す
    const { n, wheel } = this._sim
    this.startAngle = wheel.angle
    this.startSpeed = Matter.Body.getAngularVelocity(wheel)
    this._sim.destroy()
    this._sim = new RouletteSim(n, this.startAngle)
    this._sim.spin(Infinity, this.startSpeed) // 手を離すタイミングは探索が終わってから決める
    this.search = null
    this.targeted = false
    if (target !== undefined) this.setTarget(target)
  }

  /** 止めるセクターを決めて探索を始める（回転中に1回だけ） */
  setTarget(target: number) {
    if (!this.spinning || this.targeted) return
    this.targeted = true
    this.search = { gen: findRelease(this._sim.n, this.startAngle, this.startSpeed, target), target }
  }

  /** 1フレーム進める。止まったフレームで true を返す */
  frame() {
    this.stepSearch()
    return this._sim.frame()
  }

  // 探索を時間の許す範囲で進め、終わったら手を離すタイミングを決める
  private stepSearch() {
    const search = this.search
    if (!search) return
    const t0 = performance.now()
    let r = search.gen.next()
    while (!r.done && performance.now() - t0 < this.searchBudgetMs) r = search.gen.next()
    if (!r.done) return
    if (this._sim.setRelease(r.value)) {
      this.search = null
    } else {
      // 端末が遅くて探索が間に合わなかった：一定速度の区間を延ばして探し直す
      const min = this._sim.cruiseSubs + 2 * CRUISE_SUBS_PER_SEC
      search.gen = findRelease(this._sim.n, this.startAngle, this.startSpeed, search.target, min)
    }
  }
}
