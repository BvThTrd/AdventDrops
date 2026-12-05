---
name: Advent Drops
description: Musical advent calendars set as a festival lineup poster, one act announced each midnight.
colors:
  stage-black: "#000000"
  ink-white: "#ffffff"
  body-silver: "#d6d8e1"
  mute-gray: "#9b9eac"
  faint-gray: "#767986"
  rule-hairline: "rgb(255 255 255 / 0.14)"
  rule-strong: "rgb(255 255 255 / 0.3)"
  panel-black: "#0c0d10"
  holly-red: "#c8102e"
  holly-bright: "#d4213d"
  headliner-gold: "#f2c14e"
  pine-green: "#2f9e63"
  light-red: "#ff5a64"
  light-green: "#4fd68c"
  light-gold: "#ffd479"
  alert-coral: "#ff8170"
  caution-amber: "#ffd27f"
typography:
  display:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.75rem, 11.5vw, 6rem)"
    fontWeight: 640
    lineHeight: 0.95
    letterSpacing: "-0.04em"
    fontVariation: "'wdth' 96"
  poster:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.6rem, 6.6vw, 2.75rem)"
    fontWeight: 820
    lineHeight: 0.9
    letterSpacing: "-0.005em"
    fontVariation: "'wdth' 76"
  headliner:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "224px"
    fontWeight: 820
    lineHeight: 0.9
    fontVariation: "'wdth' 76 to 125"
  title:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 640
    lineHeight: 0.95
    letterSpacing: "-0.04em"
  body:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Mona Sans Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 560
    letterSpacing: "0.07em"
    fontFeature: "'tnum'"
rounded:
  sleeve: "3px"
  field: "8px"
  tray: "12px"
  sheet: "16px"
  pill: "9999px"
spacing:
  hair: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  section: "40px"
  stage: "64px"
components:
  button-holly:
    backgroundColor: "{colors.holly-red}"
    textColor: "{colors.ink-white}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "48px"
  button-holly-hover:
    backgroundColor: "{colors.holly-bright}"
  button-gold:
    backgroundColor: "{colors.headliner-gold}"
    textColor: "{colors.stage-black}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  button-primary:
    backgroundColor: "{colors.ink-white}"
    textColor: "{colors.stage-black}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-white}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  button-danger:
    backgroundColor: "transparent"
    textColor: "{colors.alert-coral}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.mute-gray}"
    height: "44px"
  field:
    backgroundColor: "rgb(255 255 255 / 0.03)"
    textColor: "{colors.ink-white}"
    rounded: "{rounded.field}"
    padding: "12px 14px"
  segmented-on:
    backgroundColor: "{colors.ink-white}"
    textColor: "{colors.stage-black}"
    rounded: "{rounded.pill}"
    height: "40px"
  segmented-off:
    backgroundColor: "transparent"
    textColor: "{colors.mute-gray}"
    rounded: "{rounded.pill}"
    height: "40px"
  rating-face:
    textColor: "{colors.mute-gray}"
    rounded: "{rounded.pill}"
    width: "52px"
    height: "52px"
  rating-face-chosen:
    backgroundColor: "{colors.ink-white}"
    textColor: "{colors.stage-black}"
    rounded: "{rounded.pill}"
    width: "40px"
    height: "40px"
  dialog:
    backgroundColor: "{colors.panel-black}"
    textColor: "{colors.body-silver}"
    rounded: "{rounded.sheet}"
    padding: "24px 28px"
    width: "512px"
---

# Design System: Advent Drops

## Overview

**Creative North Star: "The Midnight Lineup Poster"**

Every surface is a festival poster printed on pure black stock. The calendar is a running order of acts: one is announced each midnight, the last day is the headliner, and everything not yet announced stands as an outlined TBA. Type carries the whole identity. Huge tight white titles name the calendar, heavy condensed capitals name the artists, and 1px hairlines rule the page the way a printed bill separates its tiers. There are no cards, no doors, no gift boxes and no grid of tiles.

Atmosphere comes from a lighting rig, not from surfaces. Three follow spots hang just above the page: a red and a green beam cross over the title while a warm key light falls between them, all of them panning slowly, each one a clean cone the browser draws smooth at any resolution. Snow falls over everything on a canvas in three depths: far white specks, small six-armed crystals, and a few large soft crystals that turn and tilt close to the lens. A pin spot strikes today's slot. These lights are light only: they never become fills, borders or text. Color as surface is rationed to three inks: holly red for today's action, gold for the headliner and for publishing it, pine for catch-up.

Density is poster density: few elements, very large, set tight. Body copy stays quiet in silver and gray so the lettering can shout. The same world dresses the creator's studio, where the board is a plain ruled running order and the preview shows the poster friends will see.

**Key Characteristics:**
- Pure black stock (#000000), no tinted backgrounds, one near-black panel for dialogs only.
- One variable family, Mona Sans, stretched from 76% condensed capitals to 96% tight titles.
- Outlined capitals mean "not yet": TBA, TBD, the 404 numerals.
- 1px white hairlines at 14% and 30% are the only structure.
- Holly, gold and pine are semantic, never decorative.
- Stage light and snow are ambient and always behind the lettering.

## Colors

A black-and-white poster with three rationed Christmas inks and a separate set of lights that only ever glow.

### Primary
- **Holly Red** (holly-red): the color of today's action. It fills the "Open day N" pill in the live status line and nothing else of importance. White on holly measures 5.88:1; the pill against black is 3.57:1, which passes the 3:1 non-text bar. Hover lifts it to **Holly Bright** (holly-bright).

### Secondary
- **Headliner Gold** (headliner-gold): the last day of the calendar, today's drop on the poster, and the one creator action that releases the lineup. The headliner name is set in gold when opened and in a 3px gold outline before; today's slot reads "Out now" in solid gold after a pulsing gold dot, haloed in gold light that breathes over 2.8s, the one name on the poster that glows; the reveal's "Big drop" caption turns gold on the finale; the Publish pill is flat gold with black text. 12.51:1 on black, either way round.

### Tertiary
- **Pine Green** (pine-green): catch-up. Missed days are set in solid pine on the poster, and it is the published dot in the creator's status mark. 6.19:1 on black.

### Lights (never surfaces)
- **Light Red, Light Green, Light Gold** (light-red, light-green, light-gold): the gels of the stage rig. A red and a green follow spot cross over the title and a warm white key (rgb 255 228 180) falls between them; the finale reveal turns all three gold. Each beam is a conic gradient around its lens (a soft-edged body and a near-white core, peak alpha 0.46) on a screen-blended element, faded with distance by a radial mask on an eased curve, and the whole rig fades out over its lower half on another, so a beam dissolves rather than stops; the browser rasterizes it, so there is no grain, dust or banding in the light. Today's pin spot is gelled gold.

### Neutral
- **Stage Black** (stage-black): the page, the fill inside every outlined letter, and the text on white pills.
- **Ink White** (ink-white): titles, poster names, primary pill, focus ring, selection.
- **Body Silver** (body-silver): running text and secondary lines.
- **Mute Gray** (mute-gray): labels, day numbers, metadata; about 7.9:1 on black.
- **Faint Gray** (faint-gray): hints, placeholders, separators like "/", footer; about 4.9:1 on black, the floor for any readable text.
- **Hairline** (rule-hairline) and **Strong Rule** (rule-strong): dividers, and the borders of fields, ghost buttons and segmented controls.
- **Panel Black** (panel-black): the dialog sheet surface, the only raised plane.

### Status
- **Alert Coral** (alert-coral): errors, the danger button, disabled calendars.
- **Caution Amber** (caution-amber): warnings such as an unsaved edit link, open days on the board, a typo hint. Open decision: its hue sits close to Headliner Gold; a reviewer flagged this as optional, and it is not yet resolved whether caution should move away from gold.

### Named Rules
**The Three Inks Rule.** Holly means today's action (the Open pill), gold means today's drop, the headliner and the act of publishing, pine means catch-up. No ink takes another meaning and none is used for decoration. The logo is holly for the same reason: it is the ribbon on each day's song.

**The Light Is Not Paint Rule.** light-red, light-green and light-gold appear only as emitted light (beams, glow, spotlight, and the rating flame, the one light drawn as a shape). They are never a fill, border or text color.

**The White Under Holly Rule.** White text sits on holly only. Pine is never a fill under white text; gold fills only the Publish pill, always under black text.

## Typography

**Display Font:** Mona Sans Variable (with ui-sans-serif, system-ui), self-hosted, wdth 75 to 125, wght 200 to 900.
**Body Font:** the same family at default width.

**Character:** One family played across its width axis: tight, slightly narrowed titles at weight 640 against hard-condensed capitals at weight 820, the way a poster sets the festival name above its acts.

### Hierarchy
- **Display** (640, wdth 96%, clamp sizes from about 2.25rem to 7rem, line-height 0.95, -0.04em): calendar titles and page titles, top left, always white.
- **Headliner** (820, wdth 76% to 125%, uppercase, up to 224px): the last day only. It is sized to the width of its row; a short name capped in height first widens its letters, then adds tracking up to 0.35em.
- **Poster** (820, wdth 76%, uppercase, line-height 0.9, -0.005em): artist names in the lineup, reveal and song card. Four billing tiers: big (headliner, the last day), wide (the four days before it, clamp 2.1rem to 4.25rem), mid (the four before those, clamp 1.85rem to 3.4rem), normal (clamp 1.6rem to 2.75rem). A tier is billed only with at least three days left under it. Names of every size on one line share their bottom edge, as on a printed bill.
- **Title** (640, tight, 1.5rem to 2.1rem): dialog headings and song titles under the artist.
- **Body** (400, 1rem, silver): running text; leads at 1.125rem with halo on stage.
- **Label** (560, 0.75rem, 0.07em, uppercase, tabular numbers, mute): captions that follow a name, like "Day 3 . Dec 3" under the song card artist. Day numbers in the lineup are 0.7rem semibold mute, zero-padded.

### Named Rules
**The Outline Means Not Yet Rule.** Unannounced slots are outlined: a 2.5px stroke at 62% white (3px gold for the headliner) painted under a black fill with paint-order: stroke fill. Never use a plain text stroke; the variable font's overlapping contours show through.

**The Halo Rule.** Any text that sits where stage light passes gets the black text halo (0 0 2px at 90% plus 0 0 14px at 85%) so contrast holds over beams.

**The Tabular Rule.** Dates, countdowns, day numbers and codes use tabular figures.

## Layout

A single left-aligned column inside a centered container: 768px (max-w-3xl) for reading pages, 1152px (max-w-6xl) for the studio and wide pages, and 1408px (88rem) for the friend's poster, header and footer included, so a wide screen goes to the lineup. Side padding is 20px on phones and 32px from 640px up; header and footer respect safe-area insets. The title sits huge top left with the presenter and dates under it, then the live status line, then the lineup.

The lineup is a wrapping flow, not a grid: the headliner takes a full row ruled off by a hairline, in a height that follows the row's width alone (16.5% of it, up to 224px), and the other acts flow inline in the creator's order with 24px (36px from 640px) horizontal and 12px vertical gaps. Nothing moves when a name is revealed: once a day is out its artist is known, so its slot holds the name and its stand-in (Out now, Catch up) in one grid cell, as wide as the wider of the two, and only swaps which one shows; a stand-in revealed on the page stays behind as an invisible spacer. Only a TBA slot changes width, when its day comes out, since nothing about a locked day may be known. A long headliner breaks onto two balanced lines within its row. Sections open with generous top space (64px to 96px) and stack in 40px steps; inside groups, 6px, 8px and 12px steps dominate. The creator's board is a ruled list with a fixed 4.25rem day column. Dialogs become bottom sheets on phones and centered sheets from 640px.

Every interactive target is at least 44px tall. Form fields are 16px on phones so mobile browsers never zoom into them, and 15.2px from 640px up.

## Elevation & Depth

Flat. Depth comes from light and from type weight, not from shadows: the rig's beams behind the title, the pin spot behind today's slot, the snow canvas in front of the stock, and the 80% black scrim behind dialogs. The dialog sheet is the only raised plane and it is distinguished by panel-black plus a hairline border, not a shadow.

### Shadow Vocabulary
- **Lifted while dragging** (`box-shadow: 0 18px 40px -12px rgb(0 0 0 / 0.9)`): only on a song being dragged in the studio board, with a 70% white outline. It is a state cue, never a resting style.

### Named Rules
**The Flat Stock Rule.** Surfaces are flat at rest. A shadow appears only while an item is physically held.

**The Still Stage Rule.** Under prefers-reduced-motion the announcement sequence is skipped, the beams light up and hold their aim, the pin spot is simply on, and the snow is painted as one still frame.

## Shapes

Two languages that never mix. Actions are pills (9999px): every button, the segmented controls, the platform choices, the "No peeking" toast, the live dot. Containers are softly squared: fields and board rows at 8px, the drop tray and warning boxes at 12px, dialog sheets at 16px (top corners only on phones). Album artwork is a near-square sleeve at 3px. Lines are 1px hairlines; dashed hairlines mark empty drop targets. Icons are line icons with a 1.6 stroke and round caps. The one that moves is the spinner: a quarter arc on a faint ring (2 stroke, in the color of the words beside it) turning once a second, and holding still under reduced motion. It shows while songs are searched, beside each "searching" row (every row keeps its place, so the words line up) and inside the busy "Finding songs..." pill, which stays bright: busy is working, not unavailable.

## Components

### Buttons
Confident pills, sentence case, semibold 15.2px with -0.01em tracking, minimum 44px tall.
- **Shape:** full pill (9999px), 20px side padding.
- **Holly:** holly fill, white text, a pulsing live dot. Reserved for opening today's act (48px tall). Hover holly-bright, press scales to 0.98.
- **Gold:** a flat gold pill with black text, shaped like the primary pill; hover lowers it to 85% and a press scales it to 98%. No gradient, glint or glow. Reserved for Publish.
- **Primary (white):** white fill, black text. The main creator action everywhere else (submit, create, save, full-width 52px on forms). Hover 85% white.
- **Ghost:** transparent with a 30% white border, white text; hover 70% border and 6% white wash. Secondary actions such as "Remind me".
- **Danger:** coral text with a 50% coral border; hover full border and 10% coral wash.
- **Quiet:** an underlined gray text link at 44px tall for tertiary actions; hover turns white with a 70% underline.
- **Focus:** a 2px white outline offset 3px, everywhere.
- **Disabled:** 40% opacity, not-allowed cursor.

### Segmented control
- **Style:** a pill track with a 30% white border and 4px inset; options are 40px pills. The selected option is white with black text, others are mute and brighten on hover. Real radio inputs underneath; focus draws the white outline on the option.

### Platform picker
- **Style:** a two-column grid of 48px pills with a 30% white hairline and silver text; hover brightens the border and adds a 6% white wash. The chosen platform is a white pill with black text and a check.
- **Motion:** the white fill glides from the old choice to the new one on a spring (stiffness 480, damping 38) and the check scales in after it. In the change-platform dialog the dialog waits 380ms before closing so the glide is seen. Real radio inputs underneath; focus draws the white outline around the pill.

### Inputs / Fields
- **Style:** 3% white wash, 30% white border, 8px radius, 12px by 14px padding, white text, faint placeholder. Labels above in small mute text, hints below in extra-small faint text.
- **Focus:** the border turns white and the wash rises to 5%; no glow.
- **Error:** an alert-coral message below the form with role alert.

### Dialogs
- **Style:** panel-black sheet, hairline border, 16px radius, max width 512px, title in the display style at 1.5rem over a hairline, round 44px close button. Enters by rising 24px and fading in over 0.32s on the expo-out curve.

### Navigation
- **Header:** the logo lockup (the wave bow 20px high, an 8px gap, then "Advent Drops" in bold 88% width at 1rem), and an EN / FR switch in uppercase 0.75rem with 0.08em tracking; current language white, the other faint. Hovering the lockup makes the pulse beat once.
- **Browser tab:** the title names the view first, then what it belongs to: "Calendar . <calendar>", "My Drops (3) . <calendar>", "Day 8 . <artist>" while a song is open, "Studio . <calendar>", "Stats . <calendar>", and "<page> . Advent Drops" elsewhere (a middle dot separates the parts).
- **Tabs:** text tabs on a hairline; the active tab is white with a 2px white underline.
- **Footer:** a hairline, then faint 0.75rem text.

### Lineup slot (signature)
A button per day: zero-padded day number in mute, then the poster name in the slot's billing tier. A calendar in order climbs: day 1 sits at the bottom, each tier starts its own line, and the acts grow line by line up to the big drop on top; a scrambled one keeps each day's size wherever the shuffle puts it. States read as opened (artist in white, gold for the headliner), today ("Out now" in gold after a pulsing gold dot, haloed in breathing gold light, under a gold pin spot that strikes once, flickering on like a lamp), missed ("Catch up" in solid pine), locked (outlined TBA: a song is waiting) and no song yet (outlined TBD, "A definir" in French, at 45% opacity, for a day the creator has not filled, open or not). Pressing a locked slot shakes it and shows a white "No peeking" pill; pressing a TBD slot shakes it and says "No song yet". The headliner keeps its "The Big Drop" label when it is still TBD, at 45% opacity. A name that changes while the poster is on screen fades in from a 10px blur and settles 0.14em; the name a friend has just revealed lands when the card closes, not under it. The accessible names "Day N, locked / ready to open / waiting for you / opened / no song yet" are a contract with the browser tests and must not change.

### Link marks (studio board)
Each song shows one 12px line per platform whose weight encodes match quality: 2px solid white for exact, 1px 70% white for matched, 1px dashed 40% white for search, 1px 12% white for none.

### Reveal
The artwork comes into focus from an 18px blur and grayscale over 1.6s while the beams converge and the artist name scrambles into place in poster type. After 2.5s the announcement dissolves (fade and 8px blur over 0.75s) as the song card rises 24px into the same place over 0.9s and the rig dims to 40%: the show ends on a fade, never a cut. A day opened again shows its card at once. The card leads with the artist, then the song title, then the day caption, then the creator's note set off by a 1px rule on its left.

### Rating faces (signature)
Five line faces drawn like the icon set (1.8 stroke in a 40 unit box, round caps), mute at rest and white on hover, in a row of 52px round targets over real radio inputs: a shivering face with chattering teeth and a frost star (1, "Not my thing"), a side-eyed flat mouth (2, "Meh"), a blinking smile (3, "Nice"), a laugh that nods to the beat under a floating eighth note (4, "Love it") and a flame (5, "Fire"). Hovering a face plays its gesture. The chosen face turns solid, a white disc with black features that pops in at 1.12 scale and loops its gesture with long rests; the other faces drop to 50% opacity. The flame is outlined and gently flickering at rest; chosen, it fills with a holly to light-red to orange body and a warm white core, glows softly and sheds three gold embers. One caption names the face under the pointer or the chosen one, and "Saved" with a check confirms. Faces appear solid and still in My Drops and in the studio; under reduced motion every gesture stops and the states stay.

### Stats page
Its own page (`/studio/<id>/stats`), reached from a ghost "Stats" button with a three-bar chart icon: in the studio header and on each calendar in My calendars, once the calendar has been published. A "Stats" meta label sits over the calendar's title, with the status, songs and dates under it and View / Edit on the right. Two sections follow, each a hairline, a heading, then a hero figure on the left and a column chart on the right. "Opens" leads with the total open count in the display style up to 6rem, its unit in mute, a sentence counting the days, and a quiet line saying each browser counts once per day, the creator's own visits are left out, and nothing says who opened what; "Opens by day" is a column chart on a round count scale from 0 (2 to 5 ticks, plain numbers). "Friends' ratings" leads with the overall average beside the solid, live face of its rounded score; a sentence counts ratings and friends; "How they rated" lists five face-labeled 8px white bars on a 10% white track with their counts; "Average by day" marks its hairline gridlines at 1 to 5 with small outline faces instead of numbers. Both charts share one anatomy: columns in the running order at most 12px wide with 4px rounded tops at 80% white; the pointed or focused day turns full white, the rest drop to 25%, a line above the chart reads it out (day, value, artist), and arrow keys walk the charted days. "Song by song" is their table twin, ruled like the board, with small uppercase column heads (Day, Song, Opens, Average, Ratings; on phones the rating count moves under the average), sorted by day, most opened or top rated; a day that has not come yet shows a dash. Each section without data says so in one muted line. Only counts and averages are shown, never who opened or rated what.

## Logo

**The Wave Bow.** One holly line (#d4213d) that beats like a pulse, a flat run, a small blip, a tall spike, a second blip, and ties a bow in the middle: two loops, a round knot and two notched tails. Music and a gift in one stroke, the day's song unwrapped. It replaced the Drop note on 2026-12-02, redrawn as clean vector from the user's own reference image.

- **Construction:** a 200 by 60 grid with the ribbon line at y 30 through the knot at x 100; the right half mirrors the left exactly. Monoline: round caps and joins, no fill, no gradient, no glow, no shadow, unlike the neon reference.
- **Variants:** the wave bow (`logo.svg`) for the header and large uses; the bow alone on a short stretch of ribbon for the tab icon (`favicon.svg`, on a black rounded square, corner radius 17.8 of 76, with a 32px PNG) and the Apple touch icon (180px, full-bleed black). The wave is unreadable at 16px, so icons drop it.
- **Stroke by size:** 2 units for large uses such as the link preview, 4 in the 20px header, 5 for the tab icon.
- **Lockup:** the wave bow 20px high (shorter than the wordmark beside it), an 8px gap, then the wordmark "Advent Drops" in bold 88% width. Hovering the lockup makes the pulse beat once (the wave stretches to 130% and settles); the bow holds still.
- **Link preview (og.png, 1200 by 630):** the wave bow 660px wide under the crossed red and green beams, "Advent Drops" in the display style at 136px, the tagline in silver, snow around.
- **Clear space and sizes:** keep the height of a bow loop clear around the mark. Smallest uses: the wave bow 18px high, the bow icon 16px.
- **Don't:** add the neon glow back, recolor the line outside holly, put the line on a light background without the black tile, separate the bow from the line, or animate it at rest.
- **Source:** `frontend/public/logo.svg` and `frontend/public/favicon.svg` are the masters; `npm run brand:assets` re-renders the PNGs and og.png from them.

## Do's and Don'ts

### Do:
- **Do** set every page on pure black (#000000) and keep the stage rig and snow behind the lettering.
- **Do** use holly only for the Open pill, gold only for today's drop, the headliner and the Publish pill, pine only for catch-up.
- **Do** compose the rig: fixed stations, crossed beams, slow pans. Never scatter random rays.
- **Do** keep the light smooth: no grain, texture or sparkles inside a beam.
- **Do** outline unannounced names with the stroke-under-black-fill technique, 2.5px white at 62% or 3px gold.
- **Do** size the headliner to its row and bill other acts in the wide, mid and normal tiers.
- **Do** separate tiers and sections with 1px hairlines (14% white, 30% for control borders).
- **Do** keep every tap target at least 44px and form fields at 16px on phones.
- **Do** give text over stage light the black halo.
- **Do** honor prefers-reduced-motion: skip the announcement, hold the light, paint one still frame of snow.

### Don't:
- **Don't** use the stage light colors (#ff5a64, #4fd68c, #ffd479) as fills, borders or text.
- **Don't** put white text on pine or gold.
- **Don't** draw outlined type with a plain text stroke over a transparent fill.
- **Don't** build the calendar as doors, gift boxes, a tile grid or a plain list.
- **Don't** add resting shadows or cards; the only shadow is the drag lift.
- **Don't** add a second type family or a tinted background.
- **Don't** change the lineup slot accessible names without updating the browser tests.
- **Don't** draw the rating faces as filled yellow emoji; they are line faces that turn white when chosen, and only the flame carries color.
