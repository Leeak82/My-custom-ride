export function previewLogoCardLayout(markWidth: number, markHeight: number, lineCount: number) {
  const textHeight = lineCount ? Math.max(64, lineCount * 52 + 16) : 0
  return {
    width: Math.max(markWidth, lineCount ? 720 : 0) + 40,
    height: markHeight + (textHeight ? textHeight + 16 : 0) + 16,
  }
}
