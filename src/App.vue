<script setup lang="ts">
import { ref } from 'vue'
import { zaseki } from './zaseki'
import SeatMap from './components/SeatMap.vue'
import Roulette from './components/Roulette.vue'

const offset = ref(0)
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
        <Roulette class="lg:flex-1" />
      </div>
      <button type="button" @click="offset--" class="btn preset-filled">-</button>
      {{ offset }}
      <button type="button" @click="offset++" class="btn preset-filled">+</button>
    </main>
    <footer class="fixed bottom-0 right-0 px-2 py-1 text-xs">&copy; 2026 Laddge</footer>
  </div>
</template>
