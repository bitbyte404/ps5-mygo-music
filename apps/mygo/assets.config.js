// Copyright (C) 2026 half144 and PS5 React contributors
// SPDX-License-Identifier: GPL-3.0-or-later
// Additional attribution term: see LICENSE-ATTRIBUTION.
// Font sizes are render px (logical px x2 at render 2560 / baseWidth 1280):
// text-sm 14 -> 28, text-base 16 -> 32, text-lg 18 -> 36, text-xl 20 -> 40,
// text-2xl 24 -> 48, text-3xl 30 -> 60, text-4xl 36 -> 72, text-5xl 48 -> 96.
// Extra glyphs: em dash (already used), middle dot (used in "songs · min"
// and key hints), en dash (used by a bundled string), bullet (permission
// dialog lists) and ellipsis (searching indicator).
export default {fonts: {'Inter-Regular': {
  sizes: [18, 24, 28, 32, 36, 40, 48, 60, 72, 80, 96], extraGlyphs: '—·–•…',
}}};
