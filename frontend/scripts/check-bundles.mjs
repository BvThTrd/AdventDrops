import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const ADMIN_MARKER = 'advent-drops-admin-bundle'
// Utilities only the console's components use: missing means Tailwind scanned the wrong folders.
const ADMIN_STYLES = ['.btn-danger', '.field', '.size-36']

function filesIn(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
}

const problems = []
const publicFiles = filesIn('dist/public')
const adminFiles = filesIn('dist/admin')

for (const file of [...publicFiles, ...adminFiles]) {
  if (file.endsWith('.map')) problems.push(`source map shipped: ${file}`)
}
for (const file of publicFiles) {
  if (readFileSync(file, 'latin1').includes(ADMIN_MARKER)) problems.push(`admin code in public bundle: ${file}`)
}
if (!adminFiles.some((file) => readFileSync(file, 'latin1').includes(ADMIN_MARKER))) {
  problems.push('admin marker missing from the admin bundle, the check above proves nothing')
}

const adminCss = adminFiles.filter((file) => file.endsWith('.css')).map((file) => readFileSync(file, 'utf8')).join('')
for (const rule of ADMIN_STYLES) {
  if (!adminCss.includes(rule)) problems.push(`admin stylesheet lacks ${rule}: the console would render unstyled`)
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(`bundles ok: ${publicFiles.length} public files, ${adminFiles.length} admin files`)
