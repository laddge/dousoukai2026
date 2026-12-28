<script setup lang="ts">
import { zaseki } from '../zaseki'
import { getSeatPos } from '../utils/getSeatPos'

defineProps<{
  offset: number
}>()
</script>

<template>
  <div class="relative">
    <img :src="zaseki.bgImg" />
    <div class="absolute inset-0 @container-size">
      <div v-for="i in zaseki.seats.keys()" :key="i" class="absolute p-1 transition-[top,left] duration-200" :style="{ width: `${100*zaseki.seatSize[0]/zaseki.grids[0]}cqw`, height: `${100*zaseki.seatSize[1]/zaseki.grids[1]}cqh`, left: `${100*getSeatPos(i, offset)[0]/zaseki.grids[0]}cqw`, top: `${100*getSeatPos(i, offset)[1]/zaseki.grids[1]}cqh` }">
        <div class="bg-white rounded w-full h-full flex justify-center items-center font-mono font-bold text-[2.5cqh]">{{ i + 1 }}</div>
      </div>
    </div>
  </div>
</template>
