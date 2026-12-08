import { readFileSync, writeFileSync } from 'node:fs'

// Translation files may be edited with real accents; the repository keeps them ASCII-only.
const escapeNonAscii = (text) =>
  text.replace(/[^\n -~]/g, (char) => '\\' + 'u' + char.charCodeAt(0).toString(16).padStart(4, '0'))

for (const file of process.argv.slice(2)) {
  const data = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, `${escapeNonAscii(JSON.stringify(data, null, 2))}\n`)
}
