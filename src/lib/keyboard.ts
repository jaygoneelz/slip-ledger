/** Next id in a vertical list for arrow/Home/End/Page keys, or null if the key isn't handled. */
export function nextListId(ids: string[], current: string | null, key: string, pageSize = 10): string | null {
  if (ids.length === 0) return null
  const i = current === null ? -1 : ids.indexOf(current)
  const clamp = (n: number) => ids[Math.max(0, Math.min(ids.length - 1, n))]!
  switch (key) {
    case 'ArrowDown':
      return i === -1 ? ids[0]! : clamp(i + 1)
    case 'ArrowUp':
      return i === -1 ? ids[ids.length - 1]! : clamp(i - 1)
    case 'Home':
      return ids[0]!
    case 'End':
      return ids[ids.length - 1]!
    case 'PageDown':
      return clamp(i + pageSize)
    case 'PageUp':
      return clamp(i - pageSize)
    default:
      return null
  }
}
