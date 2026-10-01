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
