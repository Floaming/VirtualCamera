import { createRouter, createWebHashHistory } from 'vue-router'
import Workbench from '../views/Workbench.vue'

export const router = createRouter({
    history: createWebHashHistory(),
    routes: [
        { path: '/', name: 'workbench', component: Workbench },
        { path: '/camera', name: 'camera', component: () => import('../views/Camera.vue') },
        { path: '/frequency', name: 'frequency', component: () => import('../views/Frequency.vue') },
        { path: '/:path(.*)', redirect: '/' },
    ],
})