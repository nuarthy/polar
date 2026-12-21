/**
 * Structural views of the Cloudflare bindings the platform adapters use.
 * Keeping them minimal lets unit tests pass fakes without importing Workers
 * runtime types, while the real bindings satisfy the same shapes.
 */

export type SqlValue = string | number | null

export type D1Row = Readonly<Record<string, unknown>>

export interface D1StatementLike {
  bind(...values: SqlValue[]): D1StatementLike
  all(): Promise<Readonly<{ results: ReadonlyArray<D1Row> }>>
  first(): Promise<D1Row | null>
  run(): Promise<unknown>
}

export interface D1DatabaseLike {
  prepare(query: string): D1StatementLike
  batch(statements: D1StatementLike[]): Promise<unknown>
}

export type R2ObjectBodyLike = Readonly<{
  arrayBuffer: () => Promise<ArrayBuffer>
  etag: string
  httpEtag: string
  size: number
  uploaded: Date
  httpMetadata?: Readonly<{ contentType?: string }>
}>

export interface R2BucketLike {
  get(key: string): Promise<R2ObjectBodyLike | null>
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | string,
    options?: Readonly<{
      httpMetadata?: Readonly<{ contentType?: string; cacheControl?: string }>
    }>,
  ): Promise<unknown>
  delete(key: string): Promise<void>
}

export type ImageInfoLike = Readonly<{
  format: string
  width?: number
  height?: number
  fileSize?: number
}>

export interface ImageTransformerLike {
  output(options: Readonly<{ format: 'image/webp'; quality?: number }>): Promise<
    Readonly<{
      response(): Response
    }>
  >
}

export interface ImagesBindingLike {
  info(stream: ReadableStream<Uint8Array>): Promise<ImageInfoLike>
  input(stream: ReadableStream<Uint8Array>): ImageTransformerLike
}

export interface AiLike {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>
}

export interface ServingQueueMessageLike {
  readonly body: unknown
  ack(): void
  retry(): void
}

export interface ServingQueueBatchLike {
  readonly messages: ReadonlyArray<ServingQueueMessageLike>
}
