export { ApiError } from './errors.ts'
export { API_PREFIX, PHOTO_MEDIA_PATH, photoMediaPath, RPC_PATH } from './paths.ts'
export { CategoryCount, CategoryList, Photo, PhotoExif, PhotoList, PhotosRpc } from './photos.ts'
export { SystemRpc, SystemStatus } from './system.ts'

import { PhotosRpc } from './photos.ts'
import { SystemRpc } from './system.ts'

/** The complete wire contract served by the API Worker. */
export class Api extends SystemRpc.merge(PhotosRpc) {}
