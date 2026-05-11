// vite.config.js
export default {
  server: {
    host: true, 
    allowedHosts: true,
    // 加入 proxy 設定
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      }
    }
  }
}