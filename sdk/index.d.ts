export declare const DEFAULT_URL: string

export type SimpleEncodeErrorCode = 'popup_blocked' | 'closed' | 'cancelled' | 'aborted' | 'bad_result'

export declare class SimpleEncodeError extends Error {
  constructor(code: SimpleEncodeErrorCode, message: string)
  readonly code: SimpleEncodeErrorCode
}

export interface OpenEncoderOptions {
  /** Video to encode. Without it the user picks one in the popup. */
  file?: File | Blob | null
  /** Starting preset; the user can change it. */
  preset?: 'light' | 'medium' | 'strong'
  /** Starting size limit (short side of the picture); the user can change it. */
  resolution?: 'original' | '1080' | '720'
  /** Start encoding as soon as the engine is ready (needs `file`). */
  autoStart?: boolean
  /**
   * Hardware acceleration (the browser's own H.264 encoder, on the graphics chip
   * where there is one) on or off to start with; the user can change it.
   * Default: the user's last choice, else on where the browser supports it.
   * Videos it cannot handle go to the standard engine by themselves.
   */
  hardware?: boolean
  onProgress?: (p: { stage: string; progress: number | null }) => void
  /** Abort closes the popup or layer and rejects with code 'aborted'. */
  signal?: AbortSignal
  /** Encoder URL. Default: the hosted one. */
  url?: string
  /**
   * 'auto' (default): a full-screen layer on your page on touch devices (a popup
   * there is a new tab, and Firefox for Android deletes picked files when another
   * tab opens a site), a popup elsewhere. 'popup' or 'layer' forces one.
   */
  display?: 'auto' | 'popup' | 'layer'
}

export interface OpenEncoderResult {
  /** The video to upload: the encoded MP4, or the original if the user chose that. */
  file: File
  /** false when the user sent the original back (the encoded file came out bigger). */
  encoded: boolean
  originalSize: number | null
  /** What encoded it: the graphics chip, the browser's software encoder, or ffmpeg. null when the original was sent. */
  engine: 'gpu' | 'browser' | 'ffmpeg' | null
}

/** Call straight from a click handler, before any await, or the popup is blocked. */
export declare function openEncoder(options?: OpenEncoderOptions): Promise<OpenEncoderResult>
