// 手を離すタイミングの探索を、描画の邪魔にならないよう別スレッドで行う Web Worker
import { findRelease } from './rouletteSim'

/** findRelease の引数 */
export type SearchRequest = Parameters<typeof findRelease>

self.onmessage = (e: MessageEvent<SearchRequest>) => {
  self.postMessage(findRelease(...e.data))
}
