<script setup lang="ts">
import { ref } from 'vue'
import SeatMap from './SeatMap.vue'
import { zaseki } from '../zaseki'
import { getSeatPos } from '../utils/getSeatPos'

type Filter = {
  a: number, b: number,
  not: boolean, next: boolean, across: boolean, diagonal: boolean,
}

const filters = ref<Filter[]>([])

const newA = ref<number | undefined>(undefined)
const newB = ref<number | undefined>(undefined)
const newNot = ref(false)
const newNext = ref(false)
const newAcross = ref(false)
const newDiagonal = ref(false)

const searchResult = ref<number[]>([])
const offset = ref(0)

function validateNum(n: number | undefined): n is number {
  return n !== undefined && Number.isInteger(n) && 1 <= n && n <= zaseki.seats.length
}

function matches(f: Filter, offset: number) {
  const posA = getSeatPos(f.a - 1, offset)
  const posB = getSeatPos(f.b - 1, offset)
  const dx = Math.abs(posA[0] - posB[0])
  const dy = Math.abs(posA[1] - posB[1])
  const [w, h] = zaseki.seatSize
  return (f.next && dx === 0 && dy === h)
    || (f.across && dx === w && dy === 0)
    || (f.diagonal && dx === w && dy === h)
}

function search() {
  addFilter()
  searchResult.value = [...zaseki.seats.keys()].filter(offset =>
    filters.value.every(f => matches(f, offset) !== f.not))
  offset.value = searchResult.value[0]
}

function addFilter() {
  const a = newA.value
  const b = newB.value
  if (validateNum(a) && validateNum(b)) {
    filters.value.push({
      a, b,
      not: newNot.value, next: newNext.value, across: newAcross.value, diagonal: newDiagonal.value,
    })
    newA.value = undefined
    newB.value = undefined
    newNot.value = false
    newNext.value = false
    newAcross.value = false
    newDiagonal.value = false
  }
}

function onNewRowFocusout(e: FocusEvent) {
  const row = e.currentTarget as HTMLElement
  if (!row.contains(e.relatedTarget as Node | null)) addFilter()
}

async function reserve() {
  const url = 'https://reg.laddge.net/memory/0x3535'
  try {
    const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body: ''+(offset.value || 58) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    alert('予約しました')
  } catch (e) {
    console.warn('予約に失敗しました', e)
    alert('予約に失敗しました')
  }
}
</script>

<template>
  <main class="container mx-auto p-4">
    <div class="table-wrap">
      <table class="table-zebra table caption-bottom">
        <tbody class="[&>tr]:hover:preset-tonal-brand">
          <tr v-for="(f, i) in filters">
            <td>{{ i }}</td>
            <td><input type="number" v-model="f.a" class="input" /></td>
            <td><input type="number" v-model="f.b" class="input" /></td>
            <td class="text-right">
              <div class="flex flex-wrap gap-x-2">
                <label class="flex items-center gap-1"><input type="checkbox" v-model="f.not" class="checkbox" />NOT</label>
                <label class="flex items-center gap-1"><input type="checkbox" v-model="f.next" class="checkbox" />両隣</label>
                <label class="flex items-center gap-1"><input type="checkbox" v-model="f.across" class="checkbox" />対面</label>
                <label class="flex items-center gap-1"><input type="checkbox" v-model="f.diagonal" class="checkbox" />斜め</label>
              </div>
            </td>
          </tr>
          <tr tabindex="-1" class="outline-none" @focusout="onNewRowFocusout">
            <td>{{ filters.length }}</td>
            <td><input type="number" v-model="newA" class="input" /></td>
            <td><input type="number" v-model="newB" class="input" /></td>
            <td class="text-right">
              <div class="flex flex-wrap gap-x-2">
                <label class="flex items-center gap-1"><input type="checkbox" v-model="newNot" class="checkbox" />NOT</label>
                <label class="flex items-center gap-1"><input type="checkbox" v-model="newNext" class="checkbox" />両隣</label>
                <label class="flex items-center gap-1"><input type="checkbox" v-model="newAcross" class="checkbox" />対面</label>
                <label class="flex items-center gap-1"><input type="checkbox" v-model="newDiagonal" class="checkbox" />斜め</label>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <button @mousedown.prevent @click="search" class="btn preset-filled cursor-pointer">探索</button>
    {{ searchResult }}
    <div v-if="searchResult.length" class="my-4 flex flex-col gap-4">
      <select v-model="offset" class="select">
        <option v-for="i in searchResult" :key="i" :value="i">{{ i }}</option>
      </select>
      <div class="w-full max-w-2xl mx-auto">
        <div class="shadow-xl mb-4">
          <SeatMap :offset="offset" />
        </div>
        <button @click="reserve" class="btn btn-xl preset-filled cursor-pointer w-full">予約</button>
      </div>
    </div>
  </main>
</template>
