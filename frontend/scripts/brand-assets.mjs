// Renders the PNG brand assets from the two masters: public/favicon.svg (the bow icon) gives the
// 32px tab icon, the 180px Apple touch icon and the 192/512px home screen icons, public/logo.svg (the wave bow) gives the 1200x630
// link preview (og.png). Run after changing either: npm run brand:assets
// (set PW_CHANNEL=chrome to use the installed Chrome instead of Playwright's own browser).
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const favicon = readFileSync(`${root}public/favicon.svg`, 'utf8')
const logo = readFileSync(`${root}public/logo.svg`, 'utf8')
const artwork = (svg, file) => {
  const found = svg.match(/<g fill="none"[\s\S]*<\/g>/)?.[0]
  if (!found) throw new Error(`public/${file} has no <g fill="none"> artwork to reuse`)
  return found
}
const bow = artwork(favicon, 'favicon.svg')
const waveBow = artwork(logo, 'logo.svg')
const iconBox = favicon.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 64 64'
const font = readFileSync(
  `${root}node_modules/@fontsource-variable/mona-sans/files/mona-sans-latin-wdth-normal.woff2`,
).toString('base64')

const GELS = { red: [255, 90, 100], warm: [255, 228, 180], green: [79, 214, 140] }

function smoothstep(edge0, edge1, value) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

// Same cone as the site's StageLights: a soft body and a near-white core around the lens.
function cone(gel, spread, whiteCore) {
  const profile = [0, 0.06, 0.12, 0.2, 0.3, 0.42, 0.55, 0.7, 0.85, 1]
  const offsets = [...profile.slice(1).reverse().map((u) => -u), ...profile]
  const stops = offsets.map((u) => {
    const across = Math.abs(u)
    const alpha = 0.5 * (0.62 * smoothstep(1, 0.45, across) + 0.38 * Math.exp(-((across / 0.2) ** 2)))
    const white = whiteCore * Math.exp(-((across / 0.16) ** 2))
    const [r, g, b] = gel.map((channel) => Math.round(channel + (255 - channel) * white))
    return `rgb(${r} ${g} ${b} / ${alpha.toFixed(3)}) ${((u + 1) * spread).toFixed(3)}deg`
  })
  return `conic-gradient(from ${180 - spread}deg at 50% 0%, ${stops.join(', ')}, transparent ${2 * spread}deg)`
}

function beam(x, rotate, gel, spread, whiteCore) {
  const reach = 860
  const width = 2 * reach * Math.tan((spread * Math.PI) / 180) * 1.1 + 8
  return `<div class="beam" style="left:${x - width / 2}px;width:${width}px;height:${reach}px;rotate:${rotate}deg;background:${cone(gel, spread, whiteCore)}"></div>`
}

function flakes() {
  let seed = 7
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  return Array.from({ length: 46 }, () => {
    const size = 1.6 + random() * 4.4
    const blur = size > 4.6 ? 'filter:blur(1.2px);' : ''
    return `<i style="left:${(random() * 1200).toFixed(0)}px;top:${(random() * 630).toFixed(0)}px;width:${size.toFixed(1)}px;height:${size.toFixed(1)}px;opacity:${(0.45 + random() * 0.45).toFixed(2)};${blur}"></i>`
  }).join('')
}

const preview = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Mona;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:200 900;font-stretch:75% 125%}
html,body{margin:0;background:#000}
body{width:1200px;height:630px;overflow:hidden;position:relative;font-family:Mona,sans-serif;color:#fff}
.stage{position:absolute;inset:0;isolation:isolate;mask-image:linear-gradient(to bottom,#000 50%,transparent 92%)}
.beam{position:absolute;top:-40px;transform-origin:50% 0;mix-blend-mode:screen;mask-image:radial-gradient(farthest-corner at 50% 0%,#000,rgb(0 0 0/.55) 35%,rgb(0 0 0/.18) 70%,transparent)}
i{position:absolute;border-radius:50%;background:#fff}
svg{position:absolute;left:50%;top:92px;width:660px;translate:-50% 0}
h1{position:absolute;inset:318px 0 auto;margin:0;text-align:center;font-size:136px;font-weight:640;font-stretch:96%;letter-spacing:-.045em;line-height:.95}
p{position:absolute;inset:476px 0 auto;margin:0;text-align:center;font-size:38px;font-weight:500;letter-spacing:-.015em;color:#d6d8e1}
</style></head><body>
<div class="stage">${beam(360, -41.6, GELS.red, 3.4, 0.45)}${beam(600, 0, GELS.warm, 2.6, 0.8)}${beam(840, 41.6, GELS.green, 3.4, 0.45)}</div>
${flakes()}
<svg viewBox="0 0 200 60">${waveBow}</svg>
<h1>Advent Drops</h1>
<p>One song a day, unwrapped at midnight.</p>
</body></html>`

const page = (body) =>
  `<!doctype html><html><head><style>html,body{margin:0;background:transparent}svg{display:block}</style></head><body>${body}</body></html>`
const sized = (svg, size) => svg.replace('<svg ', `<svg width="${size}" height="${size}" `)
const fullBleed = (size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${iconBox}" width="${size}" height="${size}"><rect x="-1000" y="-1000" width="3000" height="3000" fill="#000"/>${bow}</svg>`

// A maskable icon is cropped to a circle or squircle by the launcher: the bow stays inside the
// central 80%, so the same artwork sits on a wider black field.
const maskable = (size) => {
  const [x, y, width, height] = iconBox.split(' ').map(Number)
  const pad = (width * 1.25 - width) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - pad} ${y - pad} ${width + 2 * pad} ${height + 2 * pad}" width="${size}" height="${size}"><rect x="-1000" y="-1000" width="3000" height="3000" fill="#000"/>${bow}</svg>`
}

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined })
const render = async (html, width, height, path) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  await page.setContent(html)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path, omitBackground: true, clip: { x: 0, y: 0, width, height } })
  await page.close()
}
await render(page(sized(favicon, 32)), 32, 32, `${root}public/favicon-32.png`)
await render(page(fullBleed(180)), 180, 180, `${root}public/apple-touch-icon.png`)
await render(preview, 1200, 630, `${root}public/og.png`)
// Home screen icons named by each calendar's web manifest (served by the backend).
await render(page(fullBleed(192)), 192, 192, `${root}public/icon-192.png`)
await render(page(fullBleed(512)), 512, 512, `${root}public/icon-512.png`)
await render(page(maskable(512)), 512, 512, `${root}public/icon-maskable-512.png`)
await browser.close()
