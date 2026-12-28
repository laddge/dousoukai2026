import seedrandom from 'seedrandom'
import { zaseki } from '../zaseki'

const rand = seedrandom((new Date()).toDateString())
const arr = [...zaseki.seats.keys()]
for (let i = arr.length - 1; i > 0; i--) {
  const j = Math.floor(rand() * (i + 1))
  ;[arr[i], arr[j]] = [arr[j], arr[i]]
}

export function getSeatPos(idx: number, offset: number) {
  return zaseki.seats[arr[(idx + offset) % zaseki.seats.length]]
}
