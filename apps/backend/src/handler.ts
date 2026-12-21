import * as Sentry from '@sentry/cloudflare'
import { layerLogger, layerTracer } from '@sentry/effect'
import { Cause, ErrorReporter, Layer, Schema } from 'effect'
import * as HttpRouter from 'effect/http/HttpRouter'
import { RpcSerialization, RpcServer } from 'effect/rpc'
import { Api, ApiError, RPC_PATH } from '@polar/rpc'
import { PhotosHandlers } from './contexts/photos/handlers.ts'
import type { PhotoStore } from './contexts/photos/PhotoStore.ts'
import { SystemHandlers } from './contexts/system/handlers.ts'

/**
 * Sentry gets every failure Effect reports except `ApiError`: it is the declared
 * answer to a bad request, not a fault, so it stays out of the issue list.
 */
const declaredAnswer = (cause: Cause.Cause<unknown>): boolean =>
  cause.reasons.every(
    (reason) =>
      Cause.isInterruptReason(reason) ||
      (Cause.isFailReason(reason) && Schema.is(ApiError)(reason.error)),
  )

const SentryErrors = ErrorReporter.layer(
  [
    ErrorReporter.make(({ cause, error }) => {
      if (declaredAnswer(cause)) return
      Sentry.captureException(error)
    }),
  ],
  { mergeWithExisting: true },
)

/** Effect spans become Sentry spans, and Effect logs reach Sentry next to the console. */
const SentryLive = Layer.mergeAll(SentryErrors, layerTracer, layerLogger)

/**
 * The dependencies the RPC surface needs. `worker.ts` passes the D1 store as a
 * layer, and a test passes a fake layer instead.
 */
export type HandlerInput = Readonly<{
  system?: typeof SystemHandlers
  photos: Layer.Layer<PhotoStore>
}>

export const handlerFor = ({ system = SystemHandlers, photos }: HandlerInput) =>
  HttpRouter.toWebHandler(
    RpcServer.layerHttp({
      group: Api,
      path: RPC_PATH,
      protocol: 'http',
    }).pipe(
      Layer.provide(Layer.mergeAll(system, PhotosHandlers.pipe(Layer.provide(photos)))),
      Layer.provideMerge(RpcSerialization.layerJson),
      Layer.provide(SentryLive),
    ),
  )
