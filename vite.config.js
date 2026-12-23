import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { localDataApi } from './server/api.js'

export default defineConfig({
  plugins: [vue(), localDataApi()],
})
