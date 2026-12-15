import DefaultTheme from 'vitepress/theme'
import type { Theme } from 'vitepress'
import HeroDemo from './HeroDemo.vue'
import './custom.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('HeroDemo', HeroDemo)
  },
} satisfies Theme
