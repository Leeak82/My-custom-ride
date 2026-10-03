import fs from "node:fs"
import path from "node:path"

export type MediaKey = { kind: "upload" | "clean" | "display"; id: string }
export type MediaBackend = {
  read: (key: MediaKey) => Promise<Uint8Array | null>
  write: (key: MediaKey, bytes: Uint8Array) => Promise<void>
  remove: (key: MediaKey) => Promise<void>
}

/** The key is independent of a service's local DATA_DIR. Paths are never public URLs. */
export function mediaKey(file: string): MediaKey | null {
  const name = path.basename(file)
  const directory = path.basename(path.dirname(file))
  const match = name.match(/^([a-zA-Z0-9_-]+)(\.display)?\.jpg$/)
  if (!match) return null
  if (directory === "uploads" && !match[2]) return { kind: "upload", id: match[1] }
  if (directory === "renders") return { kind: match[2] ? "display" : "clean", id: match[1] }
  return null
}

export function createMediaStorage(backend: MediaBackend) {
  async function read(file: string): Promise<Buffer> {
    const key = mediaKey(file)
    if (!key) throw new Error("Invalid saved image path")
    const durable = await backend.read(key)
    if (durable?.length) return Buffer.from(durable)
    // Preserve surviving legacy files before their instance disappears.
    const bytes = fs.readFileSync(file)
    await backend.write(key, new Uint8Array(bytes))
    return bytes
  }

  async function write(file: string, bytes: Buffer) {
    const key = mediaKey(file)
    if (!key || !bytes.length) throw new Error("Invalid saved image")
    // A failed database write must fail the save; the filesystem is only a cache.
    await backend.write(key, new Uint8Array(bytes))
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, bytes)
    } catch {
      // The durable copy is already saved and can be served without a local file.
    }
  }

  async function exists(file: string) {
    const key = mediaKey(file)
    if (!key) return false
    const bytes = await backend.read(key)
    return Boolean(bytes?.length) || fs.existsSync(file)
  }

  async function remove(file: string) {
    const key = mediaKey(file)
    if (!key) return
    await backend.remove(key)
    fs.rmSync(file, { force: true })
  }

  async function copy(source: string, destination: string) {
    await write(destination, await read(source))
  }

  return { read, write, exists, remove, copy }
}
