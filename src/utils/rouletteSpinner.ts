import Matter from 'matter-js'
import { CRUISE_SUBS_PER_SEC, findRelease, RouletteSim } from './rouletteSim'
import type { SearchRequest } from './rouletteWorker'

/**
 * 画面に表示するルーレット。spin() するとすぐ加速を始め、加速〜一定速度で回っている間に
 * Web Worker で探索して、狙ったセクターで止まるタイミングで手を離す。
 */
export class RouletteSpinner {
  private _sim: RouletteSim
  private worker: Worker | null // 使えなければ null（メインスレッドで探索する）
  private request: SearchRequest | null = null // 結果待ちの探索
  private startAngle = 0 // 今回の回転を始めた角度（探索もここから回す）
  private startSpeed = 0 // そのときの角速度（手で回した勢いが残っていれば 0 でない）
  private targeted = false // 今回の回転で止めるセクターを決めたか
  private retries = 0 // 今回の回転で、探索が間に合わずに探し直した回数

  constructor(n: number) {
    this._sim = new RouletteSim(n)
    this.worker = this.createWorker()
  }

  /** 描画用。spin() のたびに作り直されるので毎回参照し直すこと */
  get sim() {
    return this._sim
  }

  get spinning() {
    return this._sim.spinning
  }

  destroy() {
    this.worker?.terminate()
    this.worker = null
    this.request = null
    this._sim.destroy()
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
    this.targeted = false
    if (target !== undefined) this.setTarget(target)
  }

  /** 止めるセクターを決めて探索を始める（回転中に1回だけ） */
  setTarget(target: number) {
    if (!this.spinning || this.targeted) return
    this.targeted = true
    this.retries = 0
    this.search([this._sim.n, this.startAngle, this.startSpeed, target])
  }

  /** 1フレーム進める。止まったフレームで true を返す */
  frame() {
    return this._sim.frame()
  }

  private createWorker() {
    try {
      const worker = new Worker(new URL('./rouletteWorker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (e: MessageEvent<number>) => this.onFound(e.data)
      worker.onerror = (e) => {
        console.warn('探索用の Worker が使えないので、メインスレッドで探索します', e)
        worker.terminate()
        this.worker = null
        if (this.request) this.search(this.request) // 結果待ちだった探索をやり直す
      }
      return worker
    } catch (e) {
      console.warn('探索用の Worker を作れないので、メインスレッドで探索します', e)
      return null
    }
  }

  private search(request: SearchRequest) {
    this.request = request
    if (this.worker) this.worker.postMessage(request)
    else this.onFound(findRelease(...request))
  }

  // 探索が終わったら手を離すタイミングを決める
  private onFound(release: number) {
    if (!this.request) return
    const [n, angle, speed, target] = this.request
    this.request = null
    if (this._sim.setRelease(release)) return
    // 端末が遅くて探索が間に合わなかった：一定速度の区間を延ばして探し直す。
    // 同じ長さずつ延ばすと永久に追いつけないことがあるので、延ばす長さを倍にしていく
    const min = this._sim.cruiseSubs + 2 ** ++this.retries * CRUISE_SUBS_PER_SEC
    this.search([n, angle, speed, target, min])
  }
}
