# Design guide

One idea holds the site together: **you travel outward from the Sun, and every section is a place.**
The home page, the still pictures, the icons, the project pages and the share images all show the
same solar system.

## The journey

| Stop | Section | Accent on dark | Accent on light |
|---|---|---|---|
| The Sun | Opening view | `#8fb8ff` | `#1e56c5` |
| Mercury | About | `#dcc9b2` | `#7a5f42` |
| Venus | Experience | `#f4d29b` | `#8a5b12` |
| Earth | Skills | `#8fcbff` | `#1e56c5` |
| Mars | Projects, education, certifications | `#f6a07c` | `#a8431c` |
| Asteroid belt | GitHub activity | `#a9c7ff` | `#2a55b8` |
| Jupiter | Contact | `#f2c8a2` | `#8d4d1e` |

Each section opens with its planet and a short introduction, then continues on a solid reading sheet
with a curved top edge. One canvas stays fixed behind the page, and the sheets slide over it.

There are three ways to move, and all of them lead to the same places:

- **Scroll.** The camera goes from one planet to the next.
- **Choose a planet** in the scene or in the row of planets below it. A panel opens with an
  introduction, a button to the full section, and a way back.
- **Use the menu or search** (Ctrl or Cmd + K). The camera flies straight to the section.

## Look

- **Color:** near-black navy, cool white text, one soft blue for actions. A section's accent is for
  its place line, its data and its icons. Buttons and links stay blue.
- **Light theme:** changes the reading sheets only. Space stays dark.
- **Type:** Orrery Sans, wide for headings and normal for text. IBM Plex Mono is for code only.
- **Glow:** the Sun, thin atmospheres and prominences. Text, cards and borders do not glow.
- **Glass:** the planet panel, the assistant and search, because they sit on top of the scene.

Colors, sizes and shared parts are at the top of `css/base.css`.

## The 3D scene

Everything is in `js/explorer/`. `scene.js` builds and draws the system and knows nothing about the
page. `index.js` connects it to scrolling, buttons and the panel.

| File | Job |
|---|---|
| `config.js` | Sizes, orbits, speeds, camera views and the order of the stops |
| `sun.js`, `planets.js`, `orbits.js`, `belt.js`, `sky.js` | The objects |
| `camera.js` | Works out each view and flies between them, around the Sun and never through it |
| `interactions.js` | Pointing, dragging, touch and planet labels |
| `calm.js` | Fades stars, dust, rocks, orbit lines and far-off bodies wherever text is on screen |
| `quality.js` | Chooses a quality level, then adjusts the resolution to keep motion smooth |
| `post.js` | Bloom and tone mapping |
| `glsl.js` | Shader code used by several materials |

Things to keep in mind when changing it:

- Distances and sizes are compressed to fit one view. The order, direction, axial tilts and the
  ranking of speeds follow the real planets.
- The Sun is the only light. A planet looks wrong if its bright side does not face the Sun.
- The camera measures the text on the page and frames each planet in the space that is left, so
  longer text needs no change to the scene.
- The opening text fades as it scrolls away, so it never slides across the Sun. It stays visible
  while someone moves through it with the keyboard.
- Phones start at medium quality. Add `?quality=high`, `medium` or `low` to the address to compare.
- Drawing stops when space is off screen or the tab is hidden.

## When 3D is not possible

- **No WebGL 2, or no JavaScript:** still pictures of the same views, in `assets/stills/`.
- **Reduced motion:** the 3D scene as still frames, with a short fade between views.
- All text, links and contact details are in the HTML, never only in the scene.

After a visible change to the scene, render the stills and share images again so they still match.

## The assistant

It matches a question to an answer written in `data/assistant.json`, and says it does not know when
nothing fits. It must always say that it is scripted, never state anything the site does not, and
never save or send what a visitor types.

## Content rules

- State only what can be checked: no invented metrics, ratings, clients or achievements.
- Project technology must match the linked repository.
- GitHub numbers come from GitHub. If a number cannot be loaded, show a dash.
- The current job title is **SDE & LMS Associate at AeroBay**. "Software Developer" is the general
  description used in the opening view.
- Give planets, projects and tools their real names. Avoid slogans.

## Accessibility rules

- Everything works with a keyboard, including choosing a planet. Focus is always visible.
- Touch targets are at least 44 pixels.
- Opening a panel moves focus into it, and closing it returns focus to the planet.
- Text needs a contrast of at least 4.5 to 1 in both themes.

## Before publishing

Run the three checks in the [README](README.md), then look at the site at 360, 390, 820, 1280 and
1440 pixels wide, in both themes, with reduced motion, and on a real phone. Test the contact form's
error messages without sending a real message.
