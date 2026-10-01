import { describe, expect, it } from "vitest"
import { missingWheelSizeFields } from "@/lib/fitment/schema"
import { WHEEL_SIZE_QUERY_PARAMS, WHEEL_SIZE_RESPONSE_FIELDS } from "@/lib/fitment/wheel-size"

type SchemaNode = {
  properties: Record<string, { items?: SchemaNode; properties?: Record<string, unknown> }>
}

function fixture() {
  const schemas: Record<string, unknown> = {}
  const paths: Record<string, unknown> = {}
  for (const [path, fields] of Object.entries(WHEEL_SIZE_RESPONSE_FIELDS)) {
    const root: { type: string; properties: Record<string, unknown> } = { type: "object", properties: {} }
    for (const field of fields) {
      let node = root
      const parts = field.split(".")
      parts.forEach((part, index) => {
        const leaf = index === parts.length - 1
        const existing = node.properties[part] as { type?: string; items?: { type: string; properties: Record<string, unknown> }; properties?: Record<string, unknown> } | undefined
        if (leaf) {
          node.properties[part] = existing ?? { type: "string" }
          return
        }
        if (!existing) {
          const child = { type: "object", properties: {} as Record<string, unknown> }
          node.properties[part] = part === "data" || part === "wheels" ? { type: "array", items: child } : child
        }
        const next = node.properties[part] as { items?: { properties: Record<string, unknown> }; properties?: Record<string, unknown> }
        node = (next.items ?? next) as typeof root
      })
    }
    const name = path.replace(/\W/g, "") || "Root"
    schemas[name] = root
    paths[path] = {
      get: {
        parameters: (WHEEL_SIZE_QUERY_PARAMS[path] ?? []).map((name) => ({ name, in: "query", schema: { type: "string" } })),
        responses: { "200": { content: { "application/json": { schema: { $ref: `#/components/schemas/${name}` } } } } },
      },
    }
  }
  return {
    openapi: "3.1.0",
    paths,
    components: {
      securitySchemes: { user_key: { type: "apiKey", name: "user_key", in: "query" } },
      schemas,
    },
  }
}

describe("wheel-size schema check", () => {
  it("accepts a document that has the client fields and reports a missing one", () => {
    const spec = fixture()
    expect(missingWheelSizeFields(spec)).toEqual([])
    const schemas = spec.components.schemas as Record<string, SchemaNode>
    const technical = schemas.v2searchby_model.properties.data.items?.properties.technical
    delete technical?.properties?.bolt_pattern
    expect(missingWheelSizeFields(spec)).toContain("/v2/search/by_model/ data.technical.bolt_pattern")
  })
})
