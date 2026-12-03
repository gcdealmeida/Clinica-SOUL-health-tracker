/** Datas em horário local (nunca toISOString/UTC). */
export const todayStr = (): string => {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

/** "AAAA-MM-DD" local de N dias atrás (0 = hoje). */
export const daysAgoStr = (n: number): string => {
  const d = new Date(Date.now() - n * 86400000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** "AAAA-MM-DD HH:MM" local agora. */
export const nowLocalDateTime = (): string => {
  const n = new Date()
  return `${todayStr()} ${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`
}

/** "HH:MM" local a partir de um timestamp ISO/UTC (ex.: created do PocketBase). */
export const localTimeOf = (iso: string): string => {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return ''
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  } catch {
    return ''
  }
}
