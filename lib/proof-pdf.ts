export function proofPdf(input: {
  jpeg: Buffer
  width: number
  height: number
  title: string
  lines: string[]
}) {
  const pageWidth = 792
  const pageHeight = 612
  const imageWidth = 520
  const imageHeight = Math.max(180, Math.round((imageWidth * input.height) / input.width))
  const imageTop = pageHeight - 56 - imageHeight
  const text = pdfText(input.title, input.lines, 36, 40)
  const content = `q\n${imageWidth} 0 0 ${imageHeight} 36 ${imageTop} cm\n/Im0 Do\nQ\n${text}\n`
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> /Font << /F1 6 0 R >> >> >>`,
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`,
    `<< /Type /XObject /Subtype /Image /Width ${input.width} /Height ${input.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${input.jpeg.length} >>\nstream\n`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ]
  let pdf = "%PDF-1.4\n"
  const offsets: number[] = [0]
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf))
    if (i === 4) {
      pdf += `${i + 1} 0 obj\n${objects[i]}`
      const binary = input.jpeg
      const header = Buffer.from(pdf)
      const footer = Buffer.from("\nendstream\nendobj\n")
      const restStart = header.length + binary.length + footer.length
      const tailObjects = objects.slice(5)
      let tail = ""
      const tailOffsets = [restStart]
      for (let j = 0; j < tailObjects.length; j++) {
        if (j > 0) tailOffsets.push(restStart + Buffer.byteLength(tail))
        tail += `${i + 2 + j} 0 obj\n${tailObjects[j]}\nendobj\n`
      }
      const xrefAt = restStart + Buffer.byteLength(tail)
      const body = Buffer.concat([header, binary, footer, Buffer.from(tail)])
      const allOffsets = [...offsets, ...tailOffsets]
      const xref = xrefTable(allOffsets, xrefAt)
      return Buffer.concat([body, Buffer.from(xref)])
    }
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`
  }
  return Buffer.from(pdf)
}

function xrefTable(offsets: number[], xrefAt: number) {
  let xref = `xref\n0 ${offsets.length}\n`
  xref += "0000000000 65535 f \n"
  for (let i = 1; i < offsets.length; i++) {
    xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`
  }
  xref += `trailer << /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`
  return xref
}

function pdfText(title: string, lines: string[], x: number, y: number) {
  const rows = [title, ...lines].slice(0, 14)
  return rows
    .map((line, index) => {
      const size = index === 0 ? 16 : 11
      const baseline = y + (rows.length - index) * 16
      return `BT /F1 ${size} Tf ${x + 540} ${baseline} Td (${pdfString(line)}) Tj ET`
    })
    .join("\n")
}

function pdfString(value: string) {
  return value.replace(/[^\x20-\x7e]/g, " ").replace(/[\\()]/g, (char) => `\\${char}`).slice(0, 90)
}
