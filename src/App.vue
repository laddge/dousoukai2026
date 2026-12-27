<script setup lang="ts">
  import { zaseki } from './zaseki'
</script>

<template>
  <main class="container mx-auto p-4">
    <h1>hello</h1>
    <div class="relative">
      <img :src="zaseki.bgImg" />
      <div class="absolute inset-0 @container-size">
        <div v-for="(seat, i) in zaseki.seats" :key="i" class="absolute p-1" :style="{ width: `${100*zaseki.seatSize[0]/zaseki.grids[0]}cqw`, height: `${100*zaseki.seatSize[1]/zaseki.grids[1]}cqh`, left: `${100*seat[0]/zaseki.grids[0]}cqw`, top: `${100*seat[1]/zaseki.grids[1]}cqh` }">
          <div class="bg-white rounded w-full h-full flex justify-center items-center font-mono font-bold text-[2.5cqh]">{{ i + 1 }}</div>
        </div>
      </div>
    </div>
  </main>
</template>
