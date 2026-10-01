import { WHEEL_SIZE_QUERY_PARAMS, WHEEL_SIZE_RESPONSE_FIELDS } from "@/lib/fitment/wheel-size"

type Json = Record<string, unknown>

/** Names the client expects that are absent from an OpenAPI document. */
export function missingWheelSizeFields(spec: unknown): string[] {
  const root = asObject(spec)
  if (!root) return ["document is not an OpenAPI object"]
  const missing: string[] = []
  const scheme = asObject(asObject(asObject(root.components)?.securitySchemes)?.user_key)
  if (scheme?.name !== "user_key" || scheme.in !== "query") {
    missing.push("security scheme user_key in query")
  }
  const paths = asObject(root.paths)
  for (const [path, fields] of Object.entries(WHEEL_SIZE_RESPONSE_FIELDS)) {
    const operation = asObject(asObject(paths?.[path])?.get)
    if (!operation) {
      missing.push(`${path} GET`)
      continue
    }
    const names = new Set(parameterNames(operation, root))
    for (const name of WHEEL_SIZE_QUERY_PARAMS[path] ?? []) {
      if (!names.has(name)) missing.push(`${path} param ${name}`)
    }
    const schema = responseSchema(operation, root)
    if (!schema) {
      missing.push(`${path} 200 application/json`)
      continue
    }
    for (const field of fields) {
      if (!hasField(schema, field.split("."), root)) missing.push(`${path} ${field}`)
    }
  }
  return missing
}

function parameterNames(operation: Json, root: Json) {
  const params = Array.isArray(operation.parameters) ? operation.parameters : []
  const names: string[] = []
  for (const item of params) {
    const param = resolve(item, root)
    if (typeof param?.name === "string") names.push(param.name)
  }
  return names
}

function responseSchema(operation: Json, root: Json) {
  const responses = asObject(operation.responses)
  const ok = asObject(responses?.["200"])
  const content = asObject(ok?.content)
  const json = asObject(content?.["application/json"])
  return resolve(json?.schema, root)
}

function hasField(schema: Json | null, parts: string[], root: Json): boolean {
  let current = schema
  for (const part of parts) {
    current = objectSchema(current, root)
    if (!current) return false
    const properties = asObject(current.properties)
    const next = properties?.[part]
    if (!next) return false
    current = resolve(next, root)
  }
  return true
}

/** Arrays contribute their item schema. allOf is merged until properties show up. */
function objectSchema(schema: Json | null, root: Json): Json | null {
  let current = resolve(schema, root)
  for (let hop = 0; current && hop < 8; hop += 1) {
    if (current.type === "array" || asObject(current.items)) {
      current = resolve(current.items, root)
      continue
    }
    if (asObject(current.properties)) return current
    const allOf = Array.isArray(current.allOf) ? current.allOf : null
    if (!allOf) return current
    const merged: Json = { type: "object", properties: {} }
    const properties = merged.properties as Json
    for (const item of allOf) {
      const part = objectSchema(resolve(item, root), root)
      const partProps = asObject(part?.properties)
      if (partProps) Object.assign(properties, partProps)
    }
    return merged
  }
  return current
}

function resolve(node: unknown, root: Json, seen = new Set<string>()): Json | null {
  if (!node || typeof node !== "object" || Array.isArray(node)) return null
  const record = node as Json
  const ref = record.$ref
  if (typeof ref !== "string") return record
  if (seen.has(ref) || !ref.startsWith("#/")) return null
  let current: unknown = root
  for (const part of ref.slice(2).split("/")) {
    current = asObject(current)?.[part]
  }
  return resolve(current, root, new Set(seen).add(ref))
}

function asObject(value: unknown): Json | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Json
}
