import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  build: {
    outDir: '../web',
    emptyOutDir: true,
    assetsDir: 'assets',
    rollupOptions: {
      output: {
        // node_modules 统一进 vendor 长缓存：业务代码改动不再拖累返回用户全量重下。
        // 不按 react/ui 细分是因为 Radix 与 react 内部存在循环依赖，细分会产生循环 chunk。
        manualChunks(id) {
          if (id.includes('node_modules')) return 'vendor'
          return undefined
        },
      },
    },
  },
})
