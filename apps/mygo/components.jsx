// Shared presentational components for the mygo-music PS5 UI (batch 1).
// All text is English. Focus is always visible by more than colour: every
// focusable element gets a brand border and/or a scale lift in addition to
// a background change (TV focus rule, stage3-plan.md §2).
import {Svg, Path, Circle, Line, View, Text, motion, transitions, useIsFocused} from '@ps5-react/core';

// --- Icons ---------------------------------------------------------------
// Vector icons drawn with the engine's Svg primitives. No emoji, no text
// glyphs: the baked font only guarantees the glyphs the bundle uses.
// `name` selects one of the paths below; `color` is a hex colour string.
const ICON_PATHS = {
  play: {fill: 'M8 5v14l11-7z'},
  pause: {fill: 'M6 5h4v14H6zM14 5h4v14h-4z'},
  prev: {fill: 'M6 6h2v12H6zM18 6l-8.5 6L18 18z'},
  next: {fill: 'M16 6h2v12h-2zM6 6l8.5 6L6 18z'},
  heart: {fill: 'M12 21C7 16.5 3 13 3 8.5 3 5.5 5.5 3 8.5 3c2 0 3.5 1.5 3.5 3 0-1.5 1.5-3 3.5-3C18.5 3 21 5.5 21 8.5c0 4.5-4 8-9 12.5z'},
  search: {stroke: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.5-4.5'},
  home: {fill: 'M12 3l9 8h-2v9h-6v-6h-2v6H5v-9H3z'},
  library: {stroke: 'M9 18V5l11-2v12'},
  settings: {stroke: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z'},
  plug: {stroke: 'M9 2v6M15 2v6M7 8h10v4a5 5 0 0 1-10 0zM12 17v5'},
  user: {stroke: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6 8-6s8 2 8 6'},
  volume: {fill: 'M4 9v6h4l5 4V5L8 9z'},
  chevronDown: {stroke: 'M6 9l6 6 6-6'},
  close: {stroke: 'M6 6l12 12M18 6L6 18'},
  queue: {stroke: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01'},
  shuffle: {stroke: 'M3 6h3l12 12h3m0 0-2.5-2.5M21 18l-2.5 2.5M3 18h3l3.5-3.5M13.5 9.5 17 6h4m0 0-2.5-2.5M21 6l-2.5 2.5'},
  repeat: {stroke: 'M17 2l3 3-3 3M4 11v-1a8 8 0 0 1 14-5M7 22l-3-3 3-3M20 13v1a8 8 0 0 1-14 5'},
  check: {stroke: 'M5 12l5 5L20 7'},
};

export function Icon({name, size = 24, color = '#f5f5f7'}) {
  const spec = ICON_PATHS[name];
  if (!spec) return null;
  // The library note needs two filled dots as well as its stem.
  const extra = name === 'library' ? (
    <>
      <Circle cx={6.5} cy={18} r={2.5} fill={color} />
      <Circle cx={17.5} cy={15} r={2.5} fill={color} />
    </>
  ) : null;
  const path = spec.fill
    ? <Path d={spec.fill} fill={color} />
    : <Path d={spec.stroke} stroke={color} strokeWidth={2} fill="none" />;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {path}
      {extra}
    </Svg>
  );
}

// --- Cover placeholder ---------------------------------------------------
// A gradient block with the title's initial. Real artwork comes from the
// plugin's imageUrl in batch 2; until then the tone is derived from the id
// so a track keeps the same colour everywhere it appears. The gradient
// classes are written out in full: the Tailwind compiler only accepts
// string literals in class ternaries, not array lookups.
export function coverTone(id) {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return hash % 4;
}

export function Cover({id, title, size, rounded = 'rounded-xl'}) {
  const tone = coverTone(id);
  // Corner radius goes in the runtime style: a `rounded` prop value cannot
  // be interpolated into a className (build-time only).
  const radius = rounded === 'rounded' ? 4 : rounded === 'rounded-md' ? 6
    : rounded === 'rounded-lg' ? 8 : rounded === 'rounded-2xl' ? 16 : 12;
  // Letter size from literal text-* classes only: the font baker finds
  // sizes from class literals, not from a computed style fontSize.
  const letter = size >= 150 ? 'text-5xl' : size >= 100 ? 'text-4xl'
    : size >= 60 ? 'text-2xl' : 'text-xl';
  return (
    <View style={{width: size, height: size, borderRadius: radius}}
      className={`${tone === 0 ? 'bg-gradient-to-br from-rose-500 to-violet-700'
        : tone === 1 ? 'bg-gradient-to-br from-sky-500 to-indigo-700'
        : tone === 2 ? 'bg-gradient-to-br from-amber-500 to-rose-700'
        : 'bg-gradient-to-br from-emerald-500 to-teal-700'} items-center justify-center`}>
      <Text className={`font-inter ${letter} text-white font-bold`}>
        {(title || '?').charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

// --- Labels that follow focus --------------------------------------------
export function FocusText({children, selected = false}) {
  const focused = useIsFocused();
  return (
    <Text focused={focused} selected={selected}
      className="font-inter text-base text-slate-300 focused:text-white selected:text-brand">
      {children}
    </Text>
  );
}

// --- Like button ---------------------------------------------------------
// Pop animation approximates the mygo like pop (550 ms spring, mapping
// §1.4): a spring press-scale, not a claim of identical motion.
export function LikeButton({liked, onToggleLike, size = 40}) {
  return (
    <motion.View focusable onPress={onToggleLike} whilePress={{scale: 1.25}}
      transition={transitions.pop}
      style={{width: size, height: size}}
      className="rounded-full border-2 border-transparent items-center justify-center
        focused:border-brand focused:bg-white/10">
      <Icon name="heart" size={Math.round(size * 0.55)} color={liked ? '#e5484d' : '#9ca3af'} />
    </motion.View>
  );
}

// --- Generic round icon button (transport controls, header actions) -------
export function IconButton({icon, onPress, active = false, size = 56, iconSize = 26, primary = false}) {
  const base = primary
    ? 'bg-brand focused:bg-brand'
    : active
      ? 'bg-brand/25 focused:bg-brand/40'
      : 'bg-white/5 focused:bg-white/15';
  return (
    <View focusable onPress={onPress} style={{width: size, height: size}}
      className={`rounded-full border-2 border-transparent items-center justify-center
        transition focused:border-white focused:scale-105 ${base}`}>
      <Icon name={icon} size={iconSize} color={primary ? '#ffffff' : active ? '#e5484d' : '#f5f5f7'} />
    </View>
  );
}

// --- Small text button (seek steps, pill actions) --------------------------
export function TextButton({label, onPress, active = false, focusKey}) {
  const base = active ? 'bg-brand/25 focused:bg-brand/40' : 'bg-white/5 focused:bg-white/15';
  return (
    <View focusable focusKey={focusKey} onPress={onPress}
      className={`px-4 py-2 rounded-full border-2 border-transparent items-center justify-center
        transition focused:border-white ${base}`}>
      <Text className="font-inter text-base text-white">{label}</Text>
    </View>
  );
}

// --- Section title --------------------------------------------------------
export function SectionTitle({children}) {
  return <Text className="font-inter text-xl font-bold text-white">{children}</Text>;
}

// --- Track row ------------------------------------------------------------
// mygo trackRow (§1.3): 54 high, index / cover / title + artist / album /
// like / duration. The playing row shows animated bars instead of its
// index (a loop, not real spectrum: the audio pipeline exposes no levels
// in this build). X plays the row; Triangle opens the track menu (handled
// by the page via onFocusTrack).
export function TrackRow({track, index, list, isCurrent, isPlaying, liked,
    onPlay, onFocusTrack, onToggleLike, showCover = true, showAlbum = true, focusKey}) {
  return (
    <View focusable focusKey={focusKey} onPress={() => onPlay(list, index)}
      onFocus={() => onFocusTrack(track)}
      className="flex-row items-center gap-3 px-3 h-[54px] rounded-lg border-2 border-transparent
        focused:border-brand focused:bg-card-hover">
      <View className="w-6 items-center justify-center">
        {isCurrent && isPlaying ? (
          <View className="flex-row items-end gap-[3px] h-4">
            <View className="w-1 h-2 bg-brand animate-pulse" />
            <View className="w-1 h-4 bg-brand animate-pulse delay-150" />
            <View className="w-1 h-3 bg-brand animate-pulse delay-300" />
          </View>
        ) : (
          <Text className="font-inter text-base text-slate-400">{index + 1}</Text>
        )}
      </View>
      {showCover ? <Cover id={track.album + track.id} title={track.name} size={38} rounded="rounded-md" /> : null}
      <View className="flex-1 gap-0">
        <Text numberOfLines={1} className={isCurrent
          ? 'font-inter text-base font-medium text-brand'
          : 'font-inter text-base font-medium text-white'}>
          {track.name}
        </Text>
        <Text numberOfLines={1} className="font-inter text-sm text-slate-400">
          {track.artists.join(', ')}
        </Text>
      </View>
      {showAlbum ? (
        <Text numberOfLines={1} className="font-inter text-sm text-slate-400 w-[180px]">
          {track.album}
        </Text>
      ) : null}
      <LikeButton liked={liked} onToggleLike={() => onToggleLike(track.id)} size={36} />
      <Text className="font-inter text-base text-slate-400 w-12 text-right">
        {formatTrackTime(track.durationMs)}
      </Text>
    </View>
  );
}

export function formatTrackTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;
}

// --- Media card (playlist / album grid cell) ------------------------------
// mygo coverCard (§1.3): square cover, name, subtitle. Focus replaces
// hover: the card lifts and the border appears.
export function MediaCard({id, title, subtitle, onPress}) {
  return (
    <View focusable onPress={onPress}
      className="w-[168px] gap-2 rounded-xl border-2 border-transparent p-1
        transition focused:border-brand focused:bg-card-hover focused:scale-105">
      <Cover id={id} title={title} size={156} rounded="rounded-xl" />
      <Text numberOfLines={2} className="font-inter text-base font-medium text-white leading-tight">
        {title}
      </Text>
      <Text numberOfLines={1} className="font-inter text-sm text-slate-400">
        {subtitle}
      </Text>
    </View>
  );
}

// --- Progress bar ---------------------------------------------------------
export function ProgressBar({progress}) {
  const pct = Math.round(Math.max(0, Math.min(1, progress)) * 100);
  return (
    <View className="relative h-[6px] rounded-full bg-white/20">
      <View style={{width: `${pct}%`}} className="h-full rounded-full bg-brand" />
      <View style={{left: `${pct}%`, marginLeft: -6}}
        className="absolute top-[-3px] w-3 h-3 rounded-full bg-white" />
    </View>
  );
}
