/**
 * Path prefix served by the API Worker. The website Worker forwards this
 * prefix to the API through its service binding, so `alchemy.run.ts` derives
 * its `runWorkerFirst` rule from this value.
 */
export const API_PREFIX = '/api'

export const RPC_PATH = `${API_PREFIX}/rpc`

/** Prefix for WebP photo responses served by the API Worker. */
export const PHOTO_MEDIA_PATH = `${API_PREFIX}/media`

/** The same-origin path that serves a photo's WebP image. */
export const photoMediaPath = (photoId: string): string =>
  `${PHOTO_MEDIA_PATH}/${encodeURIComponent(photoId)}`
