export function mergeManifest(builtin, custom) {
  const result = Object.create(null)
  for (const [text, entry] of Object.entries(builtin)) result[text] = { ...entry }
  for (const [text, entry] of Object.entries(custom)) {
    for (const lang of ['zh', 'ja']) {
      if (!entry?.[lang]) continue
      const row = result[text] ||= {}
      if (lang === 'ja') {
        if (entry.textJa) row.textJa = entry.textJa
        else delete row.textJa
      }
      row[lang] = entry[lang]
      row[lang + 'Ms'] = entry[lang + 'Ms'] || 0
    }
  }
  return result
}
