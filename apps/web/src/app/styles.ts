import { css, keyframes } from '#styled-system/css'

const lineDrawX = keyframes({
  from: { transform: 'scaleX(0)' },
  to: { transform: 'scaleX(1)' },
})

const lineDrawY = keyframes({
  from: { transform: 'scaleY(0)' },
  to: { transform: 'scaleY(1)' },
})

const backdropIn = keyframes({
  from: { opacity: '0' },
  to: { opacity: '1' },
})

const shellIn = keyframes({
  from: {
    opacity: '0',
    transform: 'translateY(calc(14 * var(--u))) scale(0.97)',
  },
  to: { opacity: '1', transform: 'translateY(0) scale(1)' },
})

const photoIn = keyframes({
  from: { opacity: '0', transform: 'scale(0.97)' },
  to: { opacity: '1', transform: 'scale(1)' },
})

const slideInRight = keyframes({
  from: { opacity: '0', transform: 'translateX(calc(100vw - 16 * var(--u)))' },
  to: { opacity: '1', transform: 'translateX(0)' },
})

const slideInLeft = keyframes({
  from: { opacity: '0', transform: 'translateX(calc(-100vw + 16 * var(--u)))' },
  to: { opacity: '1', transform: 'translateX(0)' },
})

const revealDown = keyframes({
  from: { opacity: '0', transform: 'translateY(calc(-8 * var(--u)))' },
  to: { opacity: '1', transform: 'translateY(0)' },
})

const revealUp = keyframes({
  from: { opacity: '0', transform: 'translateY(calc(18 * var(--u)))' },
  to: { opacity: '1', transform: 'translateY(0)' },
})

const fadeIn = keyframes({
  from: { opacity: '0' },
  to: { opacity: '1' },
})

const watermarkIn = keyframes({
  from: { opacity: '0', transform: 'translateY(calc(24 * var(--u)))' },
  to: { opacity: '0.03', transform: 'translateY(0)' },
})

const watermarkSwitch = keyframes({
  from: { opacity: '0', transform: 'translateY(calc(8 * var(--u)))' },
  to: { opacity: '0.03', transform: 'translateY(0)' },
})

const reducedMotion = '@media (prefers-reduced-motion: reduce)'

export const styles = {
  app: css({
    position: 'relative',
    zIndex: 1,
    maxWidth: 'calc(1200 * var(--u))',
    margin: '0 auto',
    padding: 'calc(16 * var(--u)) calc(32 * var(--u)) calc(32 * var(--u))',
    '@media (max-width: 56rem)': {
      padding: 'calc(12 * var(--u)) calc(18 * var(--u)) calc(22 * var(--u))',
    },
  }),
  yearWatermark: css({
    position: 'fixed',
    right: 'calc(-3em / 25)',
    bottom: 'calc(-6em / 25)',
    zIndex: 0,
    fontFamily: 'sans',
    fontSize: 'clamp(12rem, 38vw, 38rem)',
    fontWeight: '400',
    lineHeight: '72%',
    letterSpacing: 'calc(-1em / 20)',
    color: 'ink',
    opacity: '0.03',
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
    userSelect: 'none',
  }),
  yearWatermarkIntro: css({
    animation: `${watermarkIn} 1300ms ease-out 220ms backwards`,
    [reducedMotion]: { animation: 'none' },
  }),
  yearWatermarkSwitch: css({
    animation: `${watermarkSwitch} 520ms ease-out`,
    [reducedMotion]: { animation: 'none' },
  }),
  topbar: css({
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'calc(24 * var(--u))',
    marginBottom: 'calc(14 * var(--u))',
    paddingBottom: 'calc(14 * var(--u))',
    '&::after': {
      content: "''",
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: 'var(--u)',
      bg: 'line',
      transformOrigin: 'left',
      animation: `${lineDrawX} 800ms ease-out 140ms backwards`,
    },
    [reducedMotion]: {
      '&::after': { animation: 'none' },
    },
    '@media (max-width: 56rem)': {
      gap: 'calc(14 * var(--u))',
      marginBottom: 'calc(12 * var(--u))',
      paddingBottom: 'calc(12 * var(--u))',
    },
  }),
  brand: css({
    fontFamily: 'sans',
    fontSize: '150%',
    fontWeight: '400',
    lineHeight: '100%',
    letterSpacing: 'calc(-1em / 50)',
    textDecoration: 'none',
    animation: `${revealDown} 520ms ease-out backwards`,
    [reducedMotion]: { animation: 'none' },
  }),
  headerNotes: css({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: 'calc(3 * var(--u))',
    animation: `${revealDown} 520ms ease-out 80ms backwards`,
    [reducedMotion]: { animation: 'none' },
    '@media (max-width: 56rem)': {
      gap: 'calc(2 * var(--u))',
    },
  }),
  tagline: css({
    maxWidth: '52ch',
    margin: '0',
    fontFamily: 'sans',
    fontSize: '68%',
    fontWeight: '400',
    lineHeight: '135%',
    letterSpacing: 'calc(1em / 100)',
    textAlign: 'right',
    color: 'muted',
    '@media (max-width: 56rem)': {
      fontSize: '62%',
    },
  }),
  signature: css({
    maxWidth: '100%',
    fontFamily: 'sans',
    fontSize: '64%',
    fontWeight: '400',
    lineHeight: '120%',
    letterSpacing: 'calc(2em / 25)',
    color: 'muted',
    whiteSpace: 'nowrap',
    '@media (max-width: 56rem)': {
      fontSize: '58%',
    },
  }),
  content: css({
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    columnGap: 'calc(20 * var(--u))',
    alignItems: 'start',
    '@media (max-width: 56rem)': {
      columnGap: 'calc(10 * var(--u))',
    },
  }),
  yearTabs: css({
    gridColumn: '2',
    gridRow: '1',
    justifySelf: 'end',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: 'calc(2 * var(--u))',
    width: 'max-content',
    animation: `${revealDown} 520ms ease-out 160ms backwards`,
    [reducedMotion]: { animation: 'none' },
  }),
  yearTab: css({
    display: 'block',
    padding: '0',
    border: '0',
    background: 'transparent',
    color: 'muted',
    fontFamily: 'sans',
    fontSize: '64%',
    fontWeight: '400',
    lineHeight: '110%',
    letterSpacing: 'calc(2em / 25)',
    textTransform: 'uppercase',
    textAlign: 'right',
    cursor: 'pointer',
    transition: 'color 120ms ease',
    '&:hover:not([aria-pressed="true"])': {
      color: 'ink',
    },
    '&[aria-pressed="true"]': {
      color: 'muted',
    },
    '&:focus-visible': {
      outline: 'calc(2 * var(--u)) solid',
      outlineColor: 'ink',
      outlineOffset: 'calc(2 * var(--u))',
    },
    [reducedMotion]: { transition: 'none' },
    '@media (max-width: 56rem)': {
      fontSize: '56%',
    },
  }),
  yearTabActive: css({
    animation: `${fadeIn} 320ms ease-out`,
    [reducedMotion]: { animation: 'none' },
  }),
  timeline: css({
    '--photo-h': 'clamp(calc(80 * var(--u)), 9vw, calc(109 * var(--u)))',
    '--frame-x': 'calc(12 * var(--u))',
    '--rail-label': 'calc(58 * var(--u))',
    '--rail-dot': 'calc(24 * var(--u))',
    gridColumn: '1',
    gridRow: '1',
    position: 'relative',
    '@media (max-width: 56rem)': {
      '--frame-x': 'calc(10 * var(--u))',
      '--rail-label': 'calc(42 * var(--u))',
      '--rail-dot': 'calc(20 * var(--u))',
    },
  }),
  monthRow: css({
    position: 'relative',
    display: 'grid',
    gridTemplateColumns: 'var(--rail-label) var(--rail-dot) minmax(0, 1fr)',
    alignItems: 'start',
    paddingBottom: 'calc(26 * var(--u))',
    '&:last-child': {
      paddingBottom: '0',
    },
    '&:not(:last-child)::before': {
      content: "''",
      position: 'absolute',
      left: 'calc(var(--rail-label) + var(--rail-dot) / 2)',
      top: 'calc(8 * var(--u))',
      bottom: 'calc(-8 * var(--u))',
      width: 'var(--u)',
      bg: 'line',
      transformOrigin: 'top',
      animation: `${lineDrawY} 900ms ease-out 160ms backwards`,
    },
    [reducedMotion]: {
      '&:not(:last-child)::before': { animation: 'none' },
    },
  }),
  monthLabel: css({
    padding: 'calc(3 * var(--u)) calc(10 * var(--u)) 0 0',
    textAlign: 'right',
    fontFamily: 'sans',
    fontSize: '64%',
    fontWeight: '400',
    lineHeight: '110%',
    letterSpacing: 'calc(2em / 25)',
    textTransform: 'uppercase',
    color: 'muted',
    whiteSpace: 'nowrap',
    animation: `${fadeIn} 480ms ease-out backwards`,
    [reducedMotion]: { animation: 'none' },
    '@media (max-width: 56rem)': {
      paddingRight: 'calc(8 * var(--u))',
      fontSize: '56%',
    },
  }),
  dotCol: css({
    position: 'relative',
    zIndex: 1,
    display: 'flex',
    justifyContent: 'center',
    paddingTop: 'calc(4 * var(--u))',
    animation: `${fadeIn} 480ms ease-out backwards`,
    [reducedMotion]: { animation: 'none' },
  }),
  dot: css({
    display: 'block',
    width: 'calc(8 * var(--u))',
    height: 'calc(8 * var(--u))',
    borderRadius: '50%',
    bg: 'ink',
    boxShadow: '0 0 0 calc(4 * var(--u)) #f8f3fc',
  }),
  monthPhotos: css({
    minWidth: 0,
    paddingLeft: 'calc(10 * var(--u))',
    '@media (max-width: 56rem)': {
      paddingLeft: 'calc(8 * var(--u))',
    },
  }),
  polaroidRow: css({
    display: 'flex',
    flexWrap: 'wrap',
    gap: 'calc(12 * var(--u)) calc(10 * var(--u))',
    alignItems: 'flex-start',
    minWidth: 0,
    '&::after': {
      content: "''",
      flex: '9999 1 0',
    },
    '@media (max-width: 56rem)': {
      gap: 'calc(10 * var(--u)) calc(8 * var(--u))',
    },
  }),
  polaroid: css({
    flex: 'calc(var(--ratio) * 2) 1 calc(var(--photo-h) * var(--ratio) + var(--frame-x))',
    minWidth: 0,
    maxWidth: '100%',
    display: 'flex',
    flexDirection: 'column',
    padding: 'calc(6 * var(--u)) calc(6 * var(--u)) calc(22 * var(--u))',
    border: '0',
    borderRadius: 'var(--u)',
    bg: 'white',
    boxShadow:
      '0 var(--u) calc(2 * var(--u)) rgb(30 30 68 / 12%), 0 calc(8 * var(--u)) calc(16 * var(--u)) calc(-11 * var(--u)) rgb(30 30 68 / 32%)',
    cursor: 'zoom-in',
    transition: 'transform 180ms ease, box-shadow 180ms ease',
    animation: `${revealUp} 660ms ease-out backwards`,
    '&:focus-visible': {
      outline: 'calc(2 * var(--u)) solid',
      outlineColor: 'ink',
      outlineOffset: 'calc(3 * var(--u))',
    },
    '@media (hover: hover)': {
      '&:hover': {
        transform: 'translateY(calc(-3 * var(--u)))',
        boxShadow:
          '0 calc(2 * var(--u)) calc(3 * var(--u)) rgb(30 30 68 / 12%), 0 calc(14 * var(--u)) calc(22 * var(--u)) calc(-12 * var(--u)) rgb(30 30 68 / 36%)',
      },
    },
    [reducedMotion]: {
      transition: 'none',
      animation: 'none',
    },
    '@media (max-width: 56rem)': {
      padding: 'calc(5 * var(--u)) calc(5 * var(--u)) calc(18 * var(--u))',
    },
  }),
  polaroidPhoto: css({
    display: 'block',
    width: '100%',
    overflow: 'hidden',
    bg: 'photoBg',
    '& img': {
      display: 'block',
      width: '100%',
      height: 'auto',
    },
  }),
  status: css({
    margin: '0',
    padding: 'calc(20 * var(--u)) 0',
    color: 'muted',
    fontFamily: 'sans',
    fontSize: '68%',
    lineHeight: '135%',
    letterSpacing: 'calc(1em / 100)',
  }),
  statusTitle: css({
    margin: '0',
  }),
  statusNote: css({
    margin: 'calc(4 * var(--u)) 0 0',
  }),
  retry: css({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 'calc(12 * var(--u))',
    padding: 'calc(4 * var(--u)) calc(10 * var(--u))',
    border: 'var(--u) solid',
    borderColor: 'ink',
    borderRadius: '0',
    bg: 'btnBg',
    color: 'ink',
    fontFamily: 'sans',
    fontSize: 'calc(7rem / 8)',
    lineHeight: '125%',
    cursor: 'pointer',
    transition: 'background-color 120ms ease, color 120ms ease',
    '&:hover': {
      bg: 'ink',
      color: 'btnBg',
    },
    '&:focus-visible': {
      outline: 'calc(2 * var(--u)) solid',
      outlineColor: 'ink',
      outlineOffset: 'calc(2 * var(--u))',
    },
    [reducedMotion]: { transition: 'none' },
  }),
  lightbox: css({
    width: 'min(calc(100vw - 28 * var(--u)), calc(1120 * var(--u)))',
    maxWidth: 'none',
    maxHeight: 'none',
    margin: 'auto',
    padding: '0',
    border: '0',
    background: 'transparent',
    color: 'ink',
    overflow: 'visible',
    '&::backdrop': {
      background: 'rgb(30 30 68 / 82%)',
      backdropFilter: 'blur(calc(7 * var(--u)))',
    },
    '&[open]::backdrop': {
      animation: `${backdropIn} 220ms ease-out`,
    },
    [reducedMotion]: {
      '&[open]::backdrop': { animation: 'none' },
    },
    '@media (max-width: 56rem)': {
      width: 'calc(100vw - 16 * var(--u))',
    },
  }),
  shell: css({
    display: 'flex',
    flexDirection: 'column',
    maxHeight: 'calc(100dvh - 24 * var(--u))',
    overflow: 'hidden',
    border: 'var(--u) solid',
    borderColor: 'line',
    borderRadius: 'calc(2 * var(--u))',
    bg: 'bg',
    boxShadow: '0 calc(24 * var(--u)) calc(60 * var(--u)) rgb(17 17 44 / 42%)',
    'dialog[open] &': {
      animation: `${shellIn} 280ms ease-out`,
    },
    [reducedMotion]: {
      'dialog[open] &': { animation: 'none' },
    },
    '@media (max-width: 56rem)': {
      maxHeight: 'calc(100dvh - 16 * var(--u))',
    },
  }),
  lbTopbar: css({
    flex: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'calc(12 * var(--u))',
    padding: 'calc(8 * var(--u)) calc(14 * var(--u))',
    borderBottom: 'var(--u) solid',
    borderColor: 'line',
    '@media (max-width: 56rem)': {
      padding: 'calc(6 * var(--u)) calc(10 * var(--u))',
    },
  }),
  lbCount: css({
    fontFamily: 'sans',
    fontSize: '62%',
    lineHeight: '110%',
    letterSpacing: 'calc(2em / 25)',
    textTransform: 'uppercase',
    color: 'muted',
    fontVariantNumeric: 'tabular-nums',
  }),
  lbControl: css({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 'calc(32 * var(--u))',
    height: 'calc(32 * var(--u))',
    padding: '0',
    border: '0',
    borderRadius: '0',
    bg: 'transparent',
    color: 'ink',
    cursor: 'pointer',
    transition: 'color 120ms ease, opacity 120ms ease',
    '&:hover:not(:disabled)': {
      color: 'muted',
    },
    '&:disabled': {
      opacity: '0.3',
      cursor: 'default',
    },
    '&:focus-visible': {
      outline: 'calc(2 * var(--u)) solid',
      outlineColor: 'ink',
      outlineOffset: 'calc(2 * var(--u))',
    },
    [reducedMotion]: { transition: 'none' },
  }),
  lbBody: css({
    flex: 'none',
    height: 'min(calc(100dvh - 140 * var(--u)), calc(506 * var(--u)))',
    minHeight: 0,
    overflow: 'hidden',
    '@media (max-width: 56rem)': {
      display: 'block',
      flex: '1 1 auto',
      height: 'auto',
      overflowX: 'hidden',
      overflowY: 'auto',
    },
  }),
  lbViewer: css({
    height: '100%',
    minWidth: 0,
    minHeight: 0,
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr) auto',
    alignItems: 'center',
    gap: 'calc(10 * var(--u))',
    padding: 'calc(12 * var(--u))',
    '@media (max-width: 56rem)': {
      gridTemplateColumns: 'minmax(0, 1fr)',
      height: 'auto',
      padding: 'calc(10 * var(--u)) calc(12 * var(--u))',
      touchAction: 'pan-y',
    },
  }),
  lbArrow: css({
    '@media (max-width: 56rem)': {
      display: 'none',
    },
  }),
  lbFrame: css({
    justifySelf: 'center',
    display: 'flex',
    maxWidth: '100%',
    padding: 'calc(8 * var(--u)) calc(8 * var(--u)) calc(22 * var(--u))',
    bg: 'white',
    boxShadow:
      '0 calc(2 * var(--u)) calc(4 * var(--u)) rgb(30 30 68 / 12%), 0 calc(14 * var(--u)) calc(30 * var(--u)) calc(-16 * var(--u)) rgb(30 30 68 / 34%)',
    transition: 'transform 180ms ease-out',
    [reducedMotion]: { transition: 'none' },
    '@media (max-width: 56rem)': {
      width: 'max-content',
      maxWidth: '100%',
      padding: 'calc(7 * var(--u)) calc(7 * var(--u)) calc(20 * var(--u))',
      userSelect: 'none',
    },
  }),
  lbFrameImage: css({
    display: 'block',
    width: 'auto',
    height: 'auto',
    maxWidth: '100%',
    maxHeight: 'min(calc(100dvh - 196 * var(--u)), calc(450 * var(--u)))',
    objectFit: 'contain',
    '@media (max-width: 56rem)': {
      maxWidth: '100%',
      maxHeight: '46dvh',
    },
  }),
  photoFadeIn: css({
    animation: `${photoIn} 240ms ease-out`,
    [reducedMotion]: { animation: 'none' },
  }),
  photoFromLeft: css({
    animation: `${slideInLeft} 220ms ease-out`,
    [reducedMotion]: { animation: 'none' },
  }),
  photoFromRight: css({
    animation: `${slideInRight} 220ms ease-out`,
    [reducedMotion]: { animation: 'none' },
  }),
  lbIcon: css({
    display: 'block',
    width: 'calc(18 * var(--u))',
    height: 'calc(18 * var(--u))',
    pointerEvents: 'none',
  }),
  lbDetails: css({
    flex: 'none',
    display: 'flex',
    justifyContent: 'center',
    padding: 'calc(8 * var(--u)) calc(16 * var(--u)) calc(10 * var(--u))',
    borderTop: 'var(--u) solid',
    borderColor: 'line',
    '@media (max-width: 56rem)': {
      padding: 'calc(10 * var(--u)) calc(14 * var(--u)) calc(12 * var(--u))',
    },
  }),
  lbMeta: css({
    display: 'flex',
    justifyContent: 'space-between',
    gap: 'calc(8 * var(--u))',
    width: '100%',
    maxWidth: '45%',
    margin: '0',
    '& dt': {
      margin: '0',
      fontFamily: 'sans',
      fontSize: '46%',
      lineHeight: '125%',
      letterSpacing: 'calc(2em / 25)',
      textTransform: 'uppercase',
      color: 'muted',
    },
    '& dd': {
      margin: '0',
      fontFamily: 'sans',
      fontSize: '62%',
      lineHeight: '125%',
      overflowWrap: 'anywhere',
    },
    '@media (max-width: 73rem)': {
      maxWidth: '50%',
      gap: 'calc(6 * var(--u))',
      '& dt': { fontSize: '38%' },
      '& dd': { fontSize: '52%' },
    },
    '@media (max-width: 56rem)': {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      columnGap: 'calc(14 * var(--u))',
      rowGap: 'calc(10 * var(--u))',
      maxWidth: 'none',
      '& dt': { fontSize: '40%' },
      '& dd': { fontSize: '56%' },
    },
  }),
  lbMetaRow: css({
    display: 'grid',
    gap: 'calc(2 * var(--u))',
    minWidth: 0,
  }),
} as const
