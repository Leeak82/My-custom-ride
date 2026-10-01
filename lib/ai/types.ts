export type ProviderId = "openai" | "gemini" | "flux" | "demo"

export type EditRequest = {
  image: Buffer
  width: number
  height: number
  prompt: string
  maskPng?: Buffer
  /** Catalog part, sent with wheel edits so the model matches that face. */
  referenceImage?: Buffer
}

export type EditResponse = {
  image: Buffer
  provider: ProviderId
  model: string
  estimatedCostUsd: number
  demo: boolean
}

export interface ImageEditor {
  id: ProviderId
  model: string
  edit(input: EditRequest): Promise<EditResponse>
}
