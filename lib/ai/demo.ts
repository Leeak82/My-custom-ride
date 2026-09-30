import { demoEdit } from "@/lib/demo-edit"
import type { Product, RenderOptions } from "@/lib/catalog"
import type { EditRequest, EditResponse } from "@/lib/ai/types"

export async function editWithDemo(
  input: EditRequest & { product: Product; options: RenderOptions },
): Promise<EditResponse> {
  const image = await demoEdit(input.image, input.product, input.options, input.width, input.height)
  return {
    image,
    provider: "demo",
    model: "stillframe-demo",
    estimatedCostUsd: 0,
    demo: true,
  }
}
