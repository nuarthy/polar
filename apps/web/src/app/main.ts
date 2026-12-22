import { Layer, Schema } from 'effect'
import type { Photo } from '@polar/rpc'
import { AsyncResult } from 'effect/reactivity'
import { Component, Head, UiSchema } from 'effect/ui'
import { Html, HtmlSubscription } from 'effect/ui/html'
import { ApiRpc } from '../platform/rpc.ts'
import {
  activeYearOf,
  formatAperture,
  formatCamera,
  formatFocalLength,
  formatIso,
  formatPhotoDate,
  formatShutterSpeed,
  monthsOf,
  nextLightboxIndex,
  type MonthGroup,
  photosInYear,
  yearsOf,
} from './photos.ts'
import { PhotosList } from './queries/PhotosList.ts'
import { styles } from './styles.ts'

const SWIPE_THRESHOLD = 80
const SWIPE_INTENT = 8
const MOBILE_QUERY = '(max-width: 56rem)'
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

const SwipeState = Schema.Struct({
  pointerId: Schema.Int,
  startX: Schema.Finite,
  startY: Schema.Finite,
  dx: Schema.Finite,
  horizontal: Schema.Boolean,
})

const PhotoMotion = Schema.Literals(['fade', 'from-left', 'from-right'])
type PhotoMotion = typeof PhotoMotion.Type
const FADE: PhotoMotion = 'fade'
const FROM_LEFT: PhotoMotion = 'from-left'
const FROM_RIGHT: PhotoMotion = 'from-right'

export const Model = Schema.Struct({
  year: Schema.NullOr(Schema.String),
  lightboxIndex: Schema.NullOr(Schema.Int),
  swipe: Schema.NullOr(SwipeState),
  motion: PhotoMotion,
  mobile: Schema.Boolean,
  reducedMotion: Schema.Boolean,
  attempt: Schema.Int,
})
export type Model = typeof Model.Type

export const Message = UiSchema.TaggedEnum({
  ClickedYear: { year: Schema.String },
  ClickedPhoto: { index: Schema.Int },
  ClosedLightbox: {},
  PressedPrevious: {},
  PressedNext: {},
  PressedPointer: {
    pointerId: Schema.Int,
    pointerType: Schema.Literals(['mouse', 'touch', 'pen', '']),
    button: Schema.Int,
    x: Schema.Finite,
    y: Schema.Finite,
  },
  MovedPointer: { pointerId: Schema.Int, x: Schema.Finite, y: Schema.Finite },
  ReleasedPointer: { pointerId: Schema.Int, x: Schema.Finite },
  CancelledPointer: { pointerId: Schema.Int },
  LeftViewer: {},
  ChangedMobileLayout: { mobile: Schema.Boolean },
  ChangedReducedMotion: { reduced: Schema.Boolean },
  ClickedRetry: {},
})
export type Message = typeof Message.Type

const CloseIcon = <M>(h: Html.H<M>) =>
  h.svg
    .class(styles.lbIcon)
    .attrs({
      width: '24',
      height: '24',
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    })
    .children(h.path.attr('d', 'M18 6 6 18'), h.path.attr('d', 'm6 6 12 12'))

const PreviousIcon = <M>(h: Html.H<M>) =>
  h.svg
    .class(styles.lbIcon)
    .attrs({
      width: '24',
      height: '24',
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    })
    .children(h.path.attr('d', 'm12 19-7-7 7-7'), h.path.attr('d', 'M19 12H5'))

const NextIcon = <M>(h: Html.H<M>) =>
  h.svg
    .class(styles.lbIcon)
    .attrs({
      width: '24',
      height: '24',
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    })
    .children(h.path.attr('d', 'M5 12h14'), h.path.attr('d', 'm12 5 7 7-7 7'))

const photoAlt = (photo: Photo): string => `Photo from ${formatPhotoDate(photo)}`

const polaroidCard = (h: Html.H<Message>, photo: Photo, index: number, baseDelay: number) => {
  const width = Math.max(photo.width, 1)
  const height = Math.max(photo.height, 1)
  const delay = baseDelay + 160 + Math.min(index, 10) * 55
  return h.button
    .key(photo.id)
    .class(styles.polaroid)
    .attr('type', 'button')
    .attr('aria-label', `Open photo from ${formatPhotoDate(photo)}`)
    .style({
      '--ratio': `calc(${width} / ${height})`,
      animationDelay: `${delay}ms`,
    })
    .on('click', Message.ClickedPhoto({ index }))
    .children(
      h.span.class(styles.polaroidPhoto).children(
        h.img.attrs({
          src: photo.url,
          width: String(photo.width),
          height: String(photo.height),
          alt: photoAlt(photo),
          loading: 'lazy',
          draggable: 'false',
        }),
      ),
    )
}

const monthRow = (h: Html.H<Message>, month: MonthGroup, rowIndex: number) => {
  const baseDelay = Math.min(rowIndex, 8) * 70
  return h.section
    .key(month.key)
    .class(styles.monthRow)
    .attr('aria-label', `${month.label} ${month.year}`)
    .children(
      h.span
        .class(styles.monthLabel)
        .style({ animationDelay: `${baseDelay}ms` })
        .children(month.label),
      h.div
        .class(styles.dotCol)
        .attr('aria-hidden', 'true')
        .style({ animationDelay: `${baseDelay + 30}ms` })
        .children(h.span.class(styles.dot)),
      h.div
        .class(styles.monthPhotos)
        .children(
          h.div
            .class(styles.polaroidRow)
            .children(month.photos.map((photo, index) => polaroidCard(h, photo, index, baseDelay))),
        ),
    )
}

const metaRow = (h: Html.H<Message>, label: string, value: string) =>
  h.div.class(styles.lbMetaRow).children(h.dt.children(label), h.dd.children(value))

const lightbox = (h: Html.H<Message>, model: Model, photo: Photo | undefined, count: number) => {
  const open = photo !== undefined && model.lightboxIndex !== null
  const swipe = model.swipe
  const swiping = swipe !== null && swipe.horizontal
  const frameTransform = swiping && !model.reducedMotion ? `translateX(${swipe.dx}px)` : undefined
  const motionClass =
    model.motion === FROM_RIGHT
      ? styles.photoFromRight
      : model.motion === FROM_LEFT
        ? styles.photoFromLeft
        : styles.photoFadeIn

  return h.dialog
    .class(styles.lightbox)
    .attr('aria-label', 'Photo viewer')
    .modal(open)
    .on('cancel', Message.ClosedLightbox())
    .on('close', Message.ClosedLightbox())
    .on('click', Message.ClosedLightbox())
    .on(
      'keydown',
      ({ key }) =>
        key === 'ArrowLeft'
          ? Message.PressedPrevious()
          : key === 'ArrowRight'
            ? Message.PressedNext()
            : undefined,
      { preventDefault: true },
    )
    .children(
      open && photo !== undefined
        ? h.div
            .class(styles.shell)
            .on('click', () => undefined)
            .children(
              h.header.class(styles.lbTopbar).children(
                h.span
                  .class(styles.lbCount)
                  .attr('aria-live', 'polite')
                  .children(`${(model.lightboxIndex ?? 0) + 1} / ${count}`),
                h.button
                  .class(styles.lbControl)
                  .attr('type', 'button')
                  .attr('aria-label', 'Close photo viewer')
                  .on('click', Message.ClosedLightbox())
                  .children(CloseIcon(h)),
              ),
              h.div.class(styles.lbBody).children(
                h.div
                  .class(styles.lbViewer)
                  .on('pointerdown', (pointer) => {
                    if (!model.mobile || model.swipe !== null) return undefined
                    if (pointer.pointerType === 'mouse' && pointer.button !== 0) return undefined
                    return Message.PressedPointer({
                      pointerId: pointer.pointerId,
                      pointerType: pointer.pointerType,
                      button: pointer.button,
                      x: pointer.x,
                      y: pointer.y,
                    })
                  })
                  .on(
                    'pointermove',
                    (pointer) => {
                      const current = model.swipe
                      if (current === null || current.pointerId !== pointer.pointerId)
                        return undefined
                      return Message.MovedPointer({
                        pointerId: pointer.pointerId,
                        x: pointer.x,
                        y: pointer.y,
                      })
                    },
                    { preventDefault: swiping },
                  )
                  .on('pointerup', (pointer) => {
                    const current = model.swipe
                    if (current === null || current.pointerId !== pointer.pointerId)
                      return undefined
                    return Message.ReleasedPointer({ pointerId: pointer.pointerId, x: pointer.x })
                  })
                  .on('pointercancel', (pointer) => {
                    const current = model.swipe
                    if (current === null || current.pointerId !== pointer.pointerId)
                      return undefined
                    return Message.CancelledPointer({ pointerId: pointer.pointerId })
                  })
                  .on('pointerleave', () => {
                    const current = model.swipe
                    if (current === null || current.horizontal) return undefined
                    return Message.LeftViewer()
                  })
                  .children(
                    h.button
                      .class(styles.lbControl, styles.lbArrow)
                      .attr('type', 'button')
                      .attr('aria-label', 'Previous photo')
                      .disabled(count < 2)
                      .on('click', Message.PressedPrevious())
                      .children(PreviousIcon(h)),
                    h.div
                      .class(styles.lbFrame)
                      .style({
                        transform: frameTransform,
                        transition: swiping ? 'none' : undefined,
                      })
                      .children(
                        h.img
                          .key(photo.id)
                          .class(styles.lbFrameImage, motionClass)
                          .attrs({
                            src: photo.url,
                            width: String(photo.width),
                            height: String(photo.height),
                            alt: photoAlt(photo),
                            draggable: 'false',
                          }),
                      ),
                    h.button
                      .class(styles.lbControl, styles.lbArrow)
                      .attr('type', 'button')
                      .attr('aria-label', 'Next photo')
                      .disabled(count < 2)
                      .on('click', Message.PressedNext())
                      .children(NextIcon(h)),
                  ),
              ),
              h.aside
                .class(styles.lbDetails)
                .attr('aria-label', 'Photo details')
                .children(
                  h.dl
                    .class(styles.lbMeta)
                    .children(
                      metaRow(h, 'Camera', formatCamera(photo.exif.camera)),
                      metaRow(h, 'Focal length', formatFocalLength(photo.exif.focalLengthMm)),
                      metaRow(h, 'ISO', formatIso(photo.exif.iso)),
                      metaRow(
                        h,
                        'Shutter speed',
                        formatShutterSpeed(photo.exif.shutterSpeedSeconds),
                      ),
                      metaRow(h, 'Aperture', formatAperture(photo.exif.aperture)),
                      metaRow(h, 'Taken', formatPhotoDate(photo)),
                    ),
                ),
            )
        : null,
    )
}

export const MainNoDeps = Html.component({
  name: 'Main',
  model: Model,
  message: Message,
  queries: {
    photos: {
      query: PhotosList,
      args: ({ model }) => ({ attempt: model.attempt }),
      dropPrevious: true,
    },
  },
}).make({
  init: () => ({
    year: null,
    lightboxIndex: null,
    swipe: null,
    motion: FADE,
    mobile: false,
    reducedMotion: false,
    attempt: 0,
  }),
  update: {
    ClickedYear: ($, { year }) =>
      $.evolve({
        year,
        lightboxIndex: null,
        swipe: null,
        motion: FADE,
      }),
    ClickedPhoto: ($, { index }) =>
      $.evolve({
        lightboxIndex: index,
        swipe: null,
        motion: FADE,
      }),
    ClosedLightbox: ($) => $.evolve({ lightboxIndex: null, swipe: null }),
    PressedPrevious: ($) => {
      if (!AsyncResult.isSuccess($.queries.photos)) return $.model
      const index = nextLightboxIndex(
        $.queries.photos.value,
        $.model.year,
        $.model.lightboxIndex,
        -1,
      )
      return index === null
        ? $.model
        : $.evolve({ lightboxIndex: index, swipe: null, motion: FADE })
    },
    PressedNext: ($) => {
      if (!AsyncResult.isSuccess($.queries.photos)) return $.model
      const index = nextLightboxIndex(
        $.queries.photos.value,
        $.model.year,
        $.model.lightboxIndex,
        1,
      )
      return index === null
        ? $.model
        : $.evolve({ lightboxIndex: index, swipe: null, motion: FADE })
    },
    PressedPointer: ($, pointer) => {
      if (!$.model.mobile || $.model.lightboxIndex === null || $.model.swipe !== null) {
        return $.model
      }
      if (pointer.pointerType === 'mouse' && pointer.button !== 0) return $.model
      if (!AsyncResult.isSuccess($.queries.photos)) return $.model
      const year = activeYearOf($.model.year, $.queries.photos.value)
      if (year === null) return $.model
      if (photosInYear($.queries.photos.value, year).length < 2) return $.model
      return $.evolve({
        swipe: {
          pointerId: pointer.pointerId,
          startX: pointer.x,
          startY: pointer.y,
          dx: 0,
          horizontal: false,
        },
      })
    },
    MovedPointer: ($, pointer) => {
      const swipe = $.model.swipe
      if (swipe === null || swipe.pointerId !== pointer.pointerId) return $.model
      const dx = pointer.x - swipe.startX
      const dy = pointer.y - swipe.startY
      if (!swipe.horizontal) {
        if (Math.abs(dx) < SWIPE_INTENT && Math.abs(dy) < SWIPE_INTENT) return $.model
        if (Math.abs(dy) >= Math.abs(dx)) return $.evolve({ swipe: null })
        return $.evolve({ swipe: { ...swipe, horizontal: true, dx } })
      }
      return $.evolve({ swipe: { ...swipe, dx } })
    },
    ReleasedPointer: ($, pointer) => {
      const swipe = $.model.swipe
      if (swipe === null || swipe.pointerId !== pointer.pointerId) return $.model
      if (!swipe.horizontal) return $.evolve({ swipe: null })
      if (!AsyncResult.isSuccess($.queries.photos)) return $.evolve({ swipe: null })
      const dx = pointer.x - swipe.startX
      if (Math.abs(dx) <= SWIPE_THRESHOLD) return $.evolve({ swipe: null })
      const direction = dx < 0 ? 1 : -1
      const index = nextLightboxIndex(
        $.queries.photos.value,
        $.model.year,
        $.model.lightboxIndex,
        direction,
      )
      if (index === null) return $.evolve({ swipe: null })
      const motion = $.model.reducedMotion ? FADE : direction > 0 ? FROM_RIGHT : FROM_LEFT
      return $.set({ ...$.model, lightboxIndex: index, swipe: null, motion })
    },
    CancelledPointer: ($, pointer) => {
      const swipe = $.model.swipe
      if (swipe === null || swipe.pointerId !== pointer.pointerId) return $.model
      return $.evolve({ swipe: null })
    },
    LeftViewer: ($) => {
      const swipe = $.model.swipe
      if (swipe === null || swipe.horizontal) return $.model
      return $.evolve({ swipe: null })
    },
    ChangedMobileLayout: ($, { mobile }) =>
      $.evolve({ mobile, swipe: mobile ? $.model.swipe : null }),
    ChangedReducedMotion: ($, { reduced }) => $.evolve({ reducedMotion: reduced }),
    ClickedRetry: ($) => $.evolve({ attempt: $.model.attempt + 1 }),
  },
  subscriptions: () => [
    HtmlSubscription.onMediaQuery(MOBILE_QUERY, (mobile) =>
      Message.ChangedMobileLayout({ mobile }),
    ),
    HtmlSubscription.onMediaQuery(REDUCED_MOTION_QUERY, (reduced) =>
      Message.ChangedReducedMotion({ reduced }),
    ),
  ],
  head: () => [Head.title('Polar')],
  view: (h, model) => {
    const result = h.queries.photos
    const photos = AsyncResult.isSuccess(result) ? result.value : []
    const activeYear = activeYearOf(model.year, photos)
    const visible = activeYear === null ? [] : photosInYear(photos, activeYear)
    const activePhoto = model.lightboxIndex === null ? undefined : visible[model.lightboxIndex]

    return h.div(
      h.div
        .class(styles.app)
        .attr('id', 'top')
        .children(
          h.header
            .class(styles.topbar)
            .children(
              h.a
                .class(styles.brand)
                .attr('href', '#top')
                .attr('aria-label', 'Polar home')
                .children('Polar'),
              h.div
                .class(styles.headerNotes)
                .children(
                  h.p
                    .class(styles.tagline)
                    .children('a collection of anything interesting in the eyes of mine'),
                  h.span.class(styles.signature).children('— nuarthy'),
                ),
            ),
          h.div.class(styles.content).children(
            h.div
              .class(styles.yearTabs)
              .attr('role', 'group')
              .attr('aria-label', 'Year')
              .children(
                yearsOf(photos).map((year) => {
                  const active = year === activeYear
                  return h.button
                    .key(year)
                    .class(styles.yearTab, active && styles.yearTabActive)
                    .attr('type', 'button')
                    .attr('aria-label', year)
                    .attr('aria-pressed', `${active}`)
                    .on('click', Message.ClickedYear({ year }))
                    .children(active ? year : '—')
                }),
              ),
            h.main
              .class(styles.timeline)
              .attr('aria-label', 'Photos by month')
              .children(
                AsyncResult.match(result, {
                  onInitial: () =>
                    h.p.class(styles.status).attr('role', 'status').children('Loading photos…'),
                  onFailure: () =>
                    h.div
                      .class(styles.status)
                      .children(
                        h.p
                          .class(styles.statusTitle)
                          .attr('role', 'alert')
                          .children("The timeline couldn't be loaded."),
                        h.button
                          .class(styles.retry)
                          .attr('type', 'button')
                          .on('click', Message.ClickedRetry())
                          .children('Try again'),
                      ),
                  onSuccess: ({ value }) => {
                    if (value.length === 0) {
                      return h.div
                        .class(styles.status)
                        .children(
                          h.p.class(styles.statusTitle).children('No photos yet.'),
                          h.p
                            .class(styles.statusNote)
                            .children('New uploads appear here automatically.'),
                        )
                    }
                    if (activeYear === null) return null
                    return monthsOf(visible).map((month, index) => monthRow(h, month, index))
                  },
                }),
              ),
          ),
        ),
      activeYear !== null &&
        h.div
          .key(activeYear)
          .class(
            styles.yearWatermark,
            model.year === null ? styles.yearWatermarkIntro : styles.yearWatermarkSwitch,
          )
          .attr('aria-hidden', 'true')
          .children(activeYear),
      lightbox(h, model, activePhoto, visible.length),
    )
  },
})

export const Main = MainNoDeps.pipe(
  Component.provide(PhotosList.layer.pipe(Layer.provide(ApiRpc.layer))),
)
