import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import { createWebHistory, createRouter } from 'vue-router'

import HomeView from './components/HomeView.vue'
import AdminView from './components/AdminView.vue'

const routes = [
  { path: '/', component: HomeView },
  { path: '/admin', component: AdminView },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
})

createApp(App).use(router).mount('#app')
