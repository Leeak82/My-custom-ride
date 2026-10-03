import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import { createMediaStorage, mediaKey } from "../lib/media-storage.ts"

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "mcr-media-"))
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }))
  const records = new Map()
  const keyOf = (key) => `${key.kind}:${key.id}`
  const backend = {
    async read(key) { return records.get(keyOf(key)) ?? null },
    async write(key, bytes) { records.set(keyOf(key), Uint8Array.from(bytes)) },
    async remove(key) { records.delete(keyOf(key)) },
  }
  return { directory, records, backend, storage: createMediaStorage(backend) }
}

test("uploaded before photo and both after images survive total local cache loss", async (t) => {
  const { directory, storage, backend } = fixture(t)
  const files = ["uploads/photo.jpg", "renders/edit.jpg", "renders/edit.display.jpg"]
  for (const file of files) await storage.write(path.join(directory, file), Buffer.from(file))
  fs.rmSync(directory, { recursive: true })
  const restarted = createMediaStorage(backend)
  for (const file of files) {
    const newPath = path.join(directory, "other-instance", file)
    assert.equal(await restarted.exists(newPath), true)
    assert.equal((await restarted.read(newPath)).toString(), file)
  }
})

test("a surviving legacy file is backed up on first read", async (t) => {
  const { directory, storage, records } = fixture(t)
  const file = path.join(directory, "uploads/legacy.jpg")
  fs.mkdirSync(path.dirname(file))
  fs.writeFileSync(file, "legacy photo")
  assert.equal((await storage.read(file)).toString(), "legacy photo")
  assert.equal(records.size, 1)
  fs.rmSync(file)
  assert.equal((await storage.read(file)).toString(), "legacy photo")
})

test("missing legacy images remain missing instead of becoming black images", async (t) => {
  const { directory, storage } = fixture(t)
  const file = path.join(directory, "renders/lost.display.jpg")
  assert.equal(await storage.exists(file), false)
  await assert.rejects(storage.read(file), { code: "ENOENT" })
})

test("database failure fails the save without leaving a misleading local success", async (t) => {
  const { directory, backend } = fixture(t)
  const storage = createMediaStorage({ ...backend, async write() { throw new Error("database unavailable") } })
  const file = path.join(directory, "uploads/photo.jpg")
  await assert.rejects(storage.write(file, Buffer.from("photo")), /database unavailable/)
  assert.equal(fs.existsSync(file), false)
})

test("copy and deletion work after cache loss without retaining deleted bytes", async (t) => {
  const { directory, storage, records } = fixture(t)
  const original = path.join(directory, "renders/original.jpg")
  const duplicate = path.join(directory, "renders/duplicate.jpg")
  await storage.write(original, Buffer.from("edited photo"))
  fs.rmSync(original)
  await storage.copy(original, duplicate)
  assert.equal((await storage.read(duplicate)).toString(), "edited photo")
  await storage.remove(original)
  assert.equal(await storage.exists(original), false)
  assert.equal(records.has("clean:original"), false)
  assert.equal(await storage.exists(duplicate), true)
})

test("durable storage does not accept unrelated files or placeholder paths", () => {
  assert.equal(mediaKey("pending"), null)
  assert.equal(mediaKey("/tmp/secrets/session.jpg"), null)
  assert.deepEqual(mediaKey("/var/data/renders/build.display.jpg"), { kind: "display", id: "build" })
})
