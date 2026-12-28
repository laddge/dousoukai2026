<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import SeatMap from './components/SeatMap.vue'
import Roulette from './components/Roulette.vue'

const ADD_INTERVAL_MS = 200 // 1 加算する間隔（いちばん遅いとき）
const EASE_MIN_TOTAL = 10 // 加算する数がこれ以上なら途中で加速する
const EASE_MAX_SPEED = 3 // 加速したときの最高速度（いちばん遅いときの何倍か）

const offset = ref(0)
let total = 0 // 今回加算する数
let added = 0 // そのうち加算し終えた数
let timer: number | undefined

/** ルーレットの結果（表示されている 1 始まりの番号）を、1 ずつ offset に加算する */
function addResult(index: number) {
  stopAdding()
  total = total - added + index + 1 // 加算中だった残りも引き継ぐ
  added = 0
  addNext()
}

function addNext() {
  if (added >= total) return
  timer = window.setTimeout(() => {
    offset.value++
    added++
    addNext()
  }, ADD_INTERVAL_MS / speed())
}

/** 次に加算するときの速さ（倍率）。数が多いときは 1 倍で始まり、中間で最高速度になって、1 倍に戻って終わる */
function speed() {
  if (total < EASE_MIN_TOTAL) return 1
  const p = added / (total - 1)
  return 1 + (EASE_MAX_SPEED - 1) * Math.sin(Math.PI * p) ** 2
}

function stopAdding() {
  clearTimeout(timer)
}

onBeforeUnmount(stopAdding)
</script>

<template>
  <div>
    <header class="px-6 py-4 bg-surface-200 text-surface-contrast-200 mb-4">
      <h1 class="text-xl font-bold"><a href="/">6期生同窓会2026</a></h1>
    </header>
    <main class="container mx-auto p-4">
      <div class="flex flex-col lg:flex-row lg:items-start gap-8 mb-4">
        <div class="w-full lg:flex-1 min-w-0 max-w-2xl mx-auto shadow-xl">
          <SeatMap :offset="offset" />
        </div>
        <Roulette class="lg:flex-1" @result="addResult" />
      </div>
    </main>
    <footer class="fixed bottom-0 right-0 px-2 py-1 text-xs">&copy; 2026 Laddge</footer>
  </div>
</template>
