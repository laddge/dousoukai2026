<script setup lang="ts">
import { zaseki } from '../zaseki'
import { getSeatPos } from '../utils/getSeatPos'

defineProps<{
  offset: number
}>()
</script>

<template>
  <div class="relative overflow-hidden">
    <img :src="zaseki.bgImg" class="w-full" />
    <div class="absolute inset-0 @container-size">
      <div v-for="i in zaseki.seats.keys()" :key="i" class="absolute transition-[top,left] duration-200" :style="{ padding: '.5cqw', width: `${100*zaseki.seatSize[0]/zaseki.grids[0]}cqw`, height: `${100*zaseki.seatSize[1]/zaseki.grids[1]}cqh`, left: `${100*getSeatPos(i, offset)[0]/zaseki.grids[0]}cqw`, top: `${100*getSeatPos(i, offset)[1]/zaseki.grids[1]}cqh` }">
        <div class="bg-white rounded w-full h-full flex justify-center items-center font-mono font-bold text-[2.5cqh]">{{ i + 1 }}</div>
      </div>
      <div class="absolute" :style="{ padding: '.5cqw', width: `${100*zaseki.seatSize[0]/zaseki.grids[0]}cqw`, height: `${100*zaseki.seatSize[1]/zaseki.grids[1]}cqh`, right: 0, bottom: 0 }">
        <div class="bg-primary-500 text-primary-contrast-500 rounded w-full h-full flex justify-center items-center font-mono font-bold text-[2.5cqh]">{{ offset }}</div>
      </div>
    </div>
  </div>
</template>
