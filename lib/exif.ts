/** Read JPEG EXIF orientation (1–8). Returns 1 when the tag is missing. */
export function readJpegOrientation(bytes: Uint8Array) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1
  let offset = 2
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) return 1
    const marker = bytes[offset + 1]
    const size = (bytes[offset + 2] << 8) + bytes[offset + 3]
    if (marker === 0xe1 && size > 8) {
      const start = offset + 4
      if (
        bytes[start] === 0x45 &&
        bytes[start + 1] === 0x78 &&
        bytes[start + 2] === 0x69 &&
        bytes[start + 3] === 0x66
      ) {
        return orientationFromTiff(bytes, start + 6, offset + 2 + size)
      }
    }
    if (marker === 0xda || size < 2) break
    offset += 2 + size
  }
  return 1
}

function orientationFromTiff(bytes: Uint8Array, tiff: number, end: number) {
  if (tiff + 8 > bytes.length) return 1
  const le = bytes[tiff] === 0x49
  const read16 = (at: number) => (le ? bytes[at] + (bytes[at + 1] << 8) : (bytes[at] << 8) + bytes[at + 1])
  const read32 = (at: number) =>
    le
      ? bytes[at] + (bytes[at + 1] << 8) + (bytes[at + 2] << 16) + (bytes[at + 3] << 24)
      : (bytes[at] << 24) + (bytes[at + 1] << 16) + (bytes[at + 2] << 8) + bytes[at + 3]
  if (read16(tiff + 2) !== 42) return 1
  let ifd = tiff + read32(tiff + 4)
  if (ifd < tiff || ifd + 2 > end) return 1
  const count = read16(ifd)
  ifd += 2
  for (let i = 0; i < count; i++) {
    const entry = ifd + i * 12
    if (entry + 12 > end) break
    if (read16(entry) === 0x0112) return read16(entry + 8) || 1
  }
  return 1
}
