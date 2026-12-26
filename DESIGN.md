# Design spec — Sunthief

Updated: 2026-12-26
Sources: operator brief (ST-001). No brand references exist, so this is the original definition.

**Idea.** You stole the sun. Fun is the daylight before it is missed; Gritty is the same world after it is gone. The sun's gold is the one colour that never changes. Everything around it does.

**The one bold thing.** The mode switcher is the sun in the live 3D scene. Pull it below the horizon and the whole world turns. The rest of the interface stays quiet.

## 1. Tokens
CSS custom properties in `app/css/ui.css`. `[data-mode="fun"]` and `[data-mode="gritty"]` set them. The 3D palettes live in `app/src/gfx/palette.js` and use the same names in comments.

### Colour
| Token | Fun | Gritty | Use |
|---|---|---|---|
| `--sun` | `#FFC21A` | `#FFC21A` | The sun, shards, primary action. Same in both modes |
| `--sun-deep` | `#E88A00` | `#D9730A` | Edge and pressed state of sun-coloured controls |
| `--ink` | `#12343B` | `#17131F` | Text on sun and on panels in Fun; scrim |
| `--panel` | `#FFF6DF` | `#262033` | Panel face |
| `--panel-edge` | `#D7B98A` | `#4A4060` | Carved lower edge of panels |
| `--text` | `#12343B` | `#EADFCB` | Text on panels |
| `--text-soft` | `#4C6B6B` | `#B3A7BF` | Secondary text on panels |
| `--accent` | `#0A766B` | `#9C8CFF` | Selected and secondary actions: jade by day, storm-violet by night |
| `--danger` | `#B5331F` | `#FF6B3D` | Guardian close, destructive actions |
| `--hud` | `#FFFFFF` | `#F6EDD8` | Text over the 3D scene, always with a dark outline shadow |

### Typography
| Token | Family | Size / line height | Weight | Use |
|---|---|---|---|---|
| `--font-display` | Fun: Rammetto One. Gritty: Grenze Gotisch | 24–96 px / 1 | 400 / 800 | Title, score, screen headings, primary button |
| `--font-body` | Atkinson Hyperlegible Next | 16–18 px / 1.4 | 400–700 | Everything else |

Sentence case throughout. No all-caps labels.

### Spacing and layout
Scale 4, 8, 12, 16, 24, 32, 48. Every screen respects safe-area insets. Panels are at most 560 px wide. The 3D scene is always full-bleed; interface sits at the edges so the runner stays clear.

### Shape and depth
Panels and buttons are stone tablets: a flat face with a thick solid lower edge (`--panel-edge`, `--sun-deep`), no blur shadow. Fun corners are round (18 px). Gritty corners are chamfered with `clip-path` (10 px).

### Motion
- `--t-fast` 120 ms, `--t-med` 260 ms, ease-out. Only in response to the player.
- One orchestrated moment: Run lifts the camera over the runner as the guardian breaks out.
- Reduced motion: no camera shake, no speed zoom, no interface movement; the mode change cross-fades.

## 2. Components and patterns
- **Primary button**: `--sun` face, `--ink` text, `--sun-deep` lower edge that collapses on press. One per screen.
- **Secondary button**: `--panel` face, `--text`, `--panel-edge` lower edge.
- **Mode switch**: a vertical arc with the sun as its thumb, Fun at the top and Gritty at the bottom. Drag, tap a label, or use arrow keys. A radio group to assistive tech.
- **HUD**: score top right in display type, shards below it, pause top left, sun meter bottom centre-right within thumb reach. No boxes behind HUD text.
- **Coaching**: one gesture picture and at most three words, near the bottom third.
- **Lists** (upgrades, runners, goals): rows separated by space, not cards in cards.

## 3. Avoid
No all-caps eyebrows, no numbered section labels, no pill badges, no glass blur panels, no gradient-filled text, no drop-shadow cards, no arrows appended to button text, no red-and-black horror styling for Gritty.

## 4. Accessibility
Text contrast at least 4.5:1 on panels. Focus ring 3 px `--accent` with 2 px offset; on clipped (Gritty) and sun-coloured buttons it is drawn inside the shape, in `--ink` on sun. Touch targets at least 44 px. Obstacles read by shape, not colour alone. `prefers-reduced-motion` is honoured and can be forced in settings.

## 5. Themes
Fun and Gritty, as above. No separate light or dark theme.

## 6. World
| | Fun | Gritty |
|---|---|---|
| Sky | High turquoise, peach haze, big clouds | Indigo storm, ember horizon, eclipse ring where the sun was |
| Key light | Warm sun | Cold corona light, plus the relic on the runner's back |
| Stone | Honey limestone | Wet slate-basalt |
| Growth | Leaves, blossom, grass | Withered to bare stems, ash |
| Below the path | Sea of cloud | Ember-lit smoke |
| Air | Petals, pollen | Rain, embers, ash |
| Guardian | Mossy golem, turquoise eyes | Black stone, molten cracks |
| Tone limit | – | Bones and fire, never blood or wounds |

## 7. Gaps
None open.
