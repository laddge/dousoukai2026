<script setup lang="ts">
import { ref } from 'vue'
import { zaseki } from './zaseki'
import SeatMap from './components/SeatMap.vue'
import Roulette from './components/Roulette.vue'

const offset = ref(0)
</script>

<template>
  <main class="container mx-auto p-4">
    <h1>hello</h1>
    <SeatMap :offset="offset" />
    <button type="button" @click="offset--" class="btn preset-filled">-</button>
    {{ offset }}
    <button type="button" @click="offset++" class="btn preset-filled">+</button>
    <Roulette />
  </main>
</template>
