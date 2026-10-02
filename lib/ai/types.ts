export type ProviderId = "openai" | "gemini" | "flux" | "demo"

export type EditRequest = {
  image: Buffer
  width: number
  height: number
  prompt: string
  maskPng?: Buffer
  /** Extra reference images, such as a product shot of the part. The car photo stays first. */
  references?: Buffer[]
  /** Single catalog reference. Prefer `references` when there is more than one. */
  referenceImage?: Buffer
  /** Free renders use medium. Paid HD uses high. The model id does not change. */
  quality?: "low" | "medium" | "high" | "xhigh" | "max"
  /** OpenAI long edge. Phone renders use 1024. The default stays 1536. */
  longEdge?: number
  /** Gemini image size. 2K is the paid upscale and falls back to 1K when the model rejects it. */
  imageSize?: "1K" | "2K"
}

export type EditResponse = {
  image: Buffer
  provider: ProviderId
  model: string
  estimatedCostUsd: number
  demo: boolean
  usage?: unknown
}

export interface ImageEditor {
  id: ProviderId
  model: string
  edit(input: EditRequest): Promise<EditResponse>
}
