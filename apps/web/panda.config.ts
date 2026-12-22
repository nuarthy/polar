import { defineConfig } from '@pandacss/dev'

export default defineConfig({
  presets: ['@pandacss/preset-base', '@pandacss/preset-panda'],
  preflight: true,
  optimize: { removeUnusedTokens: true, removeUnusedKeyframes: true },
  include: ['./src/**/*.ts'],
  exclude: [],
  outdir: 'styled-system',
  // The app imports the generated code as `#styled-system/*` (see `imports` in package.json).
  importMap: '#styled-system',
  globalFontface: {
    Diphylleia: {
      src: "url('/fonts/diphylleia.woff2') format('woff2')",
      fontStyle: 'normal',
      fontWeight: '400',
      fontDisplay: 'block',
    },
  },
  globalCss: {
    ':root': {
      '--u': 'calc(1rem / 16)',
    },
    html: {
      color: 'ink',
      bg: 'bg',
      fontFamily: 'sans',
      fontSize: '140%',
      fontSynthesis: 'none',
      textRendering: 'optimizeLegibility',
    },
    body: {
      margin: '0',
      bg: 'bg',
      fontFamily: 'sans',
      fontSize: '100%',
      minW: '320px',
      minH: '100vh',
      WebkitFontSmoothing: 'antialiased',
    },
    'html:has(dialog[open])': {
      overflow: 'hidden',
    },
    button: {
      fontFamily: 'inherit',
      fontSize: 'inherit',
      fontWeight: 'inherit',
      lineHeight: 'inherit',
      color: 'inherit',
    },
    img: {
      display: 'block',
      maxW: '100%',
    },
    a: {
      color: 'inherit',
    },
  },
  theme: {
    extend: {
      tokens: {
        colors: {
          bg: { value: '#f8f3fc' },
          ink: { value: '#1e1e44' },
          muted: { value: '#78739a' },
          line: { value: '#c9c1dc' },
          btnBg: { value: '#f6edfa' },
          white: { value: '#ffffff' },
          photoBg: { value: '#e8e1f1' },
        },
        fonts: {
          sans: { value: "'Diphylleia', serif" },
        },
      },
    },
  },
})
