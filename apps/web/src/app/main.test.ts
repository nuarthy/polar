import { assert, describe, it } from '@effect/vitest'
import { Effect } from 'effect'
import { photoMediaPath, type Photo } from '@polar/rpc'
import { HtmlLocator, HtmlScene } from 'effect/ui/html/testing'
import { Locator, Story } from 'effect/ui/testing'
import { MainNoDeps, Message } from './main.ts'

const emptyExif = {
  camera: null,
  focalLengthMm: null,
  iso: null,
  shutterSpeedSeconds: null,
  aperture: null,
} as const

const photo = (id: string, takenAt: string, overrides: Partial<Photo> = {}): Photo => ({
  id,
  url: photoMediaPath(id),
  width: 1200,
  height: 900,
  takenAt,
  uploadedAt: takenAt,
  categories: ['other'],
  exif: { ...emptyExif },
  ...overrides,
})

const archive = [
  photo('harbour-morning', '2026-12-14T10:00:00.000Z', {
    exif: {
      camera: 'Fujifilm X-T5',
      focalLengthMm: 35,
      iso: 400,
      shutterSpeedSeconds: 1 / 250,
      aperture: 2.8,
    },
  }),
  photo('warung-lunch', '2026-12-09T10:00:00.000Z', { width: 1200, height: 1500 }),
  photo('tanah-lot', '2026-11-28T10:00:00.000Z'),
  photo('rooftop-ferns', '2025-06-04T10:00:00.000Z'),
]

const openPhoto = HtmlLocator.role('button', { name: 'Open photo from 14 Dec 2026' })

describe('Chronology gallery', () => {
  it.effect('renders the live photo list with media paths and lightbox details', () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(MainNoDeps, {})
      scene.given((model) => model, { photos: archive })

      scene
        .expect(openPhoto)
        .toExist()
        .expect(HtmlLocator.role('img', { name: 'Photo from 14 Dec 2026' }))
        .toHaveAttribute('src', '/api/media/harbour-morning')
        .expect(HtmlLocator.role('button', { name: '2026' }))
        .toHaveAttribute('aria-pressed', 'true')
        .expect(HtmlLocator.role('button', { name: '2025' }))
        .toHaveAttribute('aria-pressed', 'false')
        .click(openPhoto)
        .expect(HtmlLocator.role('dialog'))
        .toExist()
        .expect(Locator.text('1 / 3'))
        .toExist()
        .expect(Locator.text('Fujifilm X-T5'))
        .toExist()
        .expect(Locator.text('35 mm'))
        .toExist()
        .expect(Locator.text('1/250 s'))
        .toExist()
        .expect(Locator.text('f/2.8'))
        .toExist()
        .click(HtmlLocator.role('button', { name: 'Next photo' }))
        .expect(Locator.text('2 / 3'))
        .toExist()
        .expect(HtmlLocator.role('img', { name: 'Photo from 9 Dec 2026' }))
        .toHaveAttribute('src', '/api/media/warung-lunch')
        .click(HtmlLocator.role('button', { name: 'Close photo viewer' }))
        .expect(HtmlLocator.role('dialog'))
        .toBeAbsent()
    }),
  )

  it.effect('switches years and hides the lightbox photo from the other year', () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(MainNoDeps, {})
      scene.given((model) => model, { photos: archive })

      scene
        .click(HtmlLocator.role('button', { name: '2025' }))
        .expect(HtmlLocator.role('button', { name: 'Open photo from 4 Jun 2025' }))
        .toExist()
        .expect(openPhoto)
        .toBeAbsent()
        .expect(HtmlLocator.role('button', { name: '2025' }))
        .toHaveAttribute('aria-pressed', 'true')
    }),
  )

  it.effect('shows the empty timeline when the bucket has no photos yet', () =>
    Effect.gen(function* () {
      const empty = yield* HtmlScene.make(MainNoDeps, {})
      empty.given((model) => model, { photos: [] })
      empty
        .expect(Locator.text('No photos yet.'))
        .toExist()
        .expect(Locator.text('New uploads appear here automatically.'))
        .toExist()
        .expect(openPhoto)
        .toBeAbsent()
    }),
  )

  it.effect('shows the failed timeline and lets the user retry', () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(MainNoDeps, {})
      scene
        .loadFailed('photos', 'offline')
        .expect(Locator.text("The timeline couldn't be loaded."))
        .toExist()
        .expect(HtmlLocator.role('button', { name: 'Try again' }))
        .toExist()
        .click(HtmlLocator.role('button', { name: 'Try again' }))
        .keepPending('photos')

      const retry = Story.start(MainNoDeps, {})
      retry.given((model) => model, { photos: archive })
      retry.send(Message.ClickedRetry())
      assert.strictEqual(retry.model.attempt, 1)
    }),
  )

  it.effect('opens, steps through and closes the lightbox model', () =>
    Effect.gen(function* () {
      const story = yield* Story.make(MainNoDeps, {})
      story.given((model) => model, { photos: archive })

      assert.isNull(story.model.lightboxIndex)
      story.send(Message.ClickedPhoto({ index: 0 }))
      assert.strictEqual(story.model.lightboxIndex, 0)
      story.send(Message.PressedNext())
      assert.strictEqual(story.model.lightboxIndex, 1)
      story.send(Message.PressedPrevious()).send(Message.PressedPrevious())
      assert.strictEqual(story.model.lightboxIndex, 2)
      story.send(Message.ClosedLightbox())
      assert.isNull(story.model.lightboxIndex)
      assert.isNull(story.model.swipe)
    }),
  )

  it.effect('a mobile swipe past the threshold advances and a short drag snaps back', () =>
    Effect.gen(function* () {
      const story = yield* Story.make(MainNoDeps, {})
      story.given((model) => ({ ...model, mobile: true, lightboxIndex: 0 }), {
        photos: archive,
      })

      story
        .send(
          Message.PressedPointer({
            pointerId: 1,
            pointerType: 'touch',
            button: 0,
            x: 300,
            y: 100,
          }),
        )
        .send(Message.MovedPointer({ pointerId: 1, x: 288, y: 101 }))
      assert.isTrue(story.model.swipe?.horizontal)
      story
        .send(Message.MovedPointer({ pointerId: 1, x: 180, y: 110 }))
        .send(Message.ReleasedPointer({ pointerId: 1, x: 170 }))
      assert.strictEqual(story.model.lightboxIndex, 1)
      assert.strictEqual(story.model.motion, 'from-right')
      assert.isNull(story.model.swipe)

      story
        .send(
          Message.PressedPointer({
            pointerId: 2,
            pointerType: 'touch',
            button: 0,
            x: 200,
            y: 100,
          }),
        )
        .send(Message.MovedPointer({ pointerId: 2, x: 160, y: 101 }))
        .send(Message.ReleasedPointer({ pointerId: 2, x: 150 }))
      assert.strictEqual(story.model.lightboxIndex, 1)
      assert.isNull(story.model.swipe)
    }),
  )

  it.effect('a vertical drag does not turn into a photo swipe', () =>
    Effect.gen(function* () {
      const story = yield* Story.make(MainNoDeps, {})
      story.given((model) => ({ ...model, mobile: true, lightboxIndex: 1 }), {
        photos: archive,
      })

      story
        .send(
          Message.PressedPointer({
            pointerId: 3,
            pointerType: 'touch',
            button: 0,
            x: 100,
            y: 100,
          }),
        )
        .send(Message.MovedPointer({ pointerId: 3, x: 104, y: 150 }))
      assert.isNull(story.model.swipe)
      story.send(Message.ReleasedPointer({ pointerId: 3, x: 104 }))
      assert.strictEqual(story.model.lightboxIndex, 1)
    }),
  )

  it.effect('desktop pointer drags are ignored', () =>
    Effect.gen(function* () {
      const story = yield* Story.make(MainNoDeps, {})
      story.given((model) => ({ ...model, lightboxIndex: 0 }), { photos: archive })

      story.send(
        Message.PressedPointer({
          pointerId: 4,
          pointerType: 'mouse',
          button: 0,
          x: 200,
          y: 100,
        }),
      )
      assert.isNull(story.model.swipe)
    }),
  )
})
