// 只用于编译骨架屏工具类，关闭 preflight 以免影响现有样式。
// 重新编译：npx tailwindcss -c tailwind.config.js -i web/assets/tailwind.input.css -o web/assets/tailwind.css --minify
module.exports = {
  content: ['./web/**/*.html', './web/assets/app.js'],
  corePlugins: { preflight: false },
  theme: {
    extend: {
      colors: { sk: '#f2f2f2' },
      keyframes: {
        'sk-sweep': {
          '0%': { backgroundPosition: '100% 50%' },
          '100%': { backgroundPosition: '0 50%' },
        },
      },
    },
  },
  plugins: [],
};
