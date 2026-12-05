// mygo-music for PS5 — batch 1 UI (skeleton + main flows).
//
// All code, comments and on-screen text are in English. Placeholder data
// only: no plugin or network calls are made in this file. The player state
// lives in player.js (PlayerContext); pages below only read it and call
// its actions, so the plugin batch can swap the data source without
// touching navigation or layout.
//
// Layout (1080p baseline, logical px at baseWidth 1280):
//   safe area 48 logical px on every side (root p-12, >= 48px @1080p);
//   sidebar 232 wide; player bar 84 high; three focus zones
//   (sidebar <-> content <-> player bar) as sibling FocusScopes, so the
//   D-pad moves between them spatially with no manual focus index.
//   Focus is always visible by border and/or scale, never colour alone.
//
// Key map (stage3-plan.md §2):
//   X confirm · Circle back · Triangle track menu · Square shuffle
//   (in the sidebar: expand/collapse My Playlists) · L1/R1 prev/next
//   track · L2/R2 seek 10s. Volume steps with X on the volume control;
//   there is no on-screen keyboard yet, so search uses preset chips.
//
// Motion mapping (research/mygo-ui-mapping.md §1.4, approximated, never
// claimed identical): Now Playing slides up in 340 ms, the like button
// pops on a ~550 ms spring, the segmented control animates in 280 ms.
// Cut for v1 (not implemented): Fog shader, smoke comet, glare/tilt,
// Steps/Tilt stages, cassette player, ASR captions, vinyl rotation.
import {useEffect, useRef, useState} from 'react';
import {AppRegistry, View, Text, Image, FocusScope, ScrollView, motion, AnimatePresence, DeviceInfo, FileSystem, Plugins} from '@ps5-react/core';
import {useInterfaceSounds} from './sounds.js';
import {PlayerContext, usePlayer, usePlayerController, SEEK_STEP_MS} from './player.js';
import {AudioOutput} from './audio.js';
import {PluginManager} from './plugins.js';
import {
  PLACEHOLDER_TRACKS, PLACEHOLDER_PLAYLISTS, PLACEHOLDER_ALBUMS, RECENT_TRACK_IDS,
  SEARCH_PRESETS, SEARCH_KINDS, PLACEHOLDER_LYRICS,
  tracksByIds, playlistById, albumById, searchPlaceholder,
  formatTime, formatDurationList, greetingFor, todayLabel,
} from './data.js';
import {
  Icon, Cover, FocusText, LikeButton, IconButton, TextButton,
  SectionTitle, TrackRow, MediaCard, ProgressBar,
} from './components.jsx';

const NAV_ITEMS = [
  {key: 'home', label: 'Home', icon: 'home'},
  {key: 'search', label: 'Search', icon: 'search'},
  {key: 'library', label: 'Library', icon: 'library'},
  {key: 'liked', label: 'Liked', icon: 'heart'},
  {key: 'plugins', label: 'Plugins', icon: 'plug'},
  {key: 'settings', label: 'Settings', icon: 'settings'},
];

const NP_TABS = ['Lyrics', 'Stage', 'Up Next'];
const QUALITIES = ['standard', 'high', 'lossless'];
const APP_VERSION = '01.000.000';
const APP_TITLE_ID = 'PPSA99055';

// The plugin manager lives outside React state: it owns the bridge calls
// and the registry file. React keeps a snapshot of its records for
// rendering; every action below refreshes that snapshot.
function createPluginManager() {
  let language = 'zh-CN';
  try {
    const tag = DeviceInfo.get()?.language ?? '';
    if (/^en/i.test(tag)) language = 'en';
  } catch {
    language = 'zh-CN';
  }
  return new PluginManager({FileSystem, Plugins, language});
}

// Human status line for a plugin record (Plugins page, row 46/47/48/49).
function pluginStatusLine(plugin) {
  switch (plugin.status) {
    case 'broken':
      return `Could not load: ${plugin.loadError ?? 'bad plugin.json'}`;
    case 'unsupported':
      return 'Not supported on PS5 — asks for a process permission';
    case 'incompatible':
      return `Needs a newer app: ${plugin.loadError ?? ''}`;
    case 'needs-permission':
      return 'Installed · needs permission review';
    case 'fault-disabled':
      return 'Fault disabled — stopped after repeated crashes. Re-enable to try again.';
    case 'error':
      return `Failed to load: ${plugin.loadError ?? 'unknown error'}`;
    case 'enabled':
      return plugin.signedIn
        ? `Signed in as ${plugin.accountName}`
        : 'Enabled · loaded in its sandbox';
    default:
      return 'Installed · disabled';
  }
}

// --- Sidebar --------------------------------------------------------------
function Sidebar({route, onNavigate, playlistsExpanded, onTogglePlaylists, signedInName}) {
  return (
    <FocusScope focusKey="sidebar"
      onAction={action => {
        // Square toggles the playlist group while focus is in the sidebar.
        // Anywhere else Square toggles shuffle (root scope handler).
        if (action === 'square') {
          onTogglePlaylists();
          return true;
        }
        return false;
      }}>
      <View className="w-[232px] gap-1 rounded-2xl bg-sidebar p-3">
        <View className="px-3 py-4">
          <Text className="font-inter text-2xl font-bold text-white">mygo-music</Text>
          <Text className="font-inter text-sm text-slate-400">PS5 preview build</Text>
        </View>
        {NAV_ITEMS.map(item => (
          <View key={item.key} focusable focusKey={`nav-${item.key}`} onPress={() => onNavigate({kind: item.key})}
            selected={route.kind === item.key}
            className="flex-row items-center gap-3 px-3 h-[48px] rounded-lg border-2 border-transparent
              transition focused:border-brand focused:bg-panel-focus focused:scale-[1.02]
              selected:bg-brand/20">
            <Icon name={item.icon} size={22} color={route.kind === item.key ? '#e5484d' : '#cbd5e1'} />
            <FocusText selected={route.kind === item.key}>{item.label}</FocusText>
          </View>
        ))}
        <View className="mt-4 px-3">
          <Text className="font-inter text-sm font-bold tracking-widest text-slate-400">
            MY PLAYLISTS
          </Text>
        </View>
        <View focusable onPress={onTogglePlaylists}
          className="flex-row items-center justify-between px-3 h-[40px] rounded-lg border-2 border-transparent
            focused:border-brand focused:bg-panel-focus">
          <Text className="font-inter text-base text-slate-300">
            {playlistsExpanded ? 'Hide playlists' : 'Show playlists'}
          </Text>
          <Text className="font-inter text-base text-slate-400">{playlistsExpanded ? '-' : '+'}</Text>
        </View>
        {playlistsExpanded && PLACEHOLDER_PLAYLISTS.map(list => (
          <View key={list.id} focusable onPress={() => onNavigate({kind: 'playlist', id: list.id})}
            selected={route.kind === 'playlist' && route.id === list.id}
            className="flex-row items-center gap-3 px-3 h-[44px] rounded-lg border-2 border-transparent
              focused:border-brand focused:bg-panel-focus selected:bg-brand/20">
            <Cover id={list.id} title={list.name} size={28} rounded="rounded" />
            <FocusText selected={route.kind === 'playlist' && route.id === list.id}>
              {list.name}
            </FocusText>
          </View>
        ))}
        <View className="flex-1" />
        <View focusable onPress={() => onNavigate({kind: 'settings'})}
          className="flex-row items-center gap-3 px-3 h-[56px] rounded-lg border-2 border-transparent
            focused:border-brand focused:bg-panel-focus">
          <Icon name="user" size={24} color="#cbd5e1" />
          <View>
            <Text className="font-inter text-base font-medium text-white">
              {signedInName ?? 'Guest'}
            </Text>
            <Text className="font-inter text-sm text-slate-400">
              {signedInName ? 'Signed in via Kugou Concept' : 'Sign in with a plugin'}
            </Text>
          </View>
        </View>
      </View>
    </FocusScope>
  );
}

// --- Page header (playlist / album / liked) ---------------------------------
function PageHeader({type, title, meta, description, coverId, onPlay, onShuffle}) {
  return (
    <View className="flex-row gap-6 pb-6">
      <Cover id={coverId} title={title} size={212} rounded="rounded-2xl" />
      <View className="flex-1 gap-2 justify-end pb-1">
        <Text className="font-inter text-sm font-bold tracking-widest text-brand">{type}</Text>
        <Text className="font-inter text-3xl font-bold text-white leading-tight">{title}</Text>
        <Text className="font-inter text-base text-slate-400">{meta}</Text>
        {description ? (
          <Text numberOfLines={2} className="font-inter text-base text-slate-300">{description}</Text>
        ) : null}
        <View className="flex-row gap-3 pt-2">
          <IconButton icon="play" primary onPress={onPlay} size={64} iconSize={30} />
          <TextButton label="Shuffle" onPress={onShuffle} />
        </View>
      </View>
    </View>
  );
}

// --- Pages ------------------------------------------------------------------
function HomePage({onNavigate, onPlayList}) {
  const recent = tracksByIds(RECENT_TRACK_IDS);
  // Local time without Date objects (the runtime only has Date.now()):
  // utcOffset gives the system zone; the greeting must never crash the
  // home page, so a failure falls back to UTC.
  const nowMs = Date.now();
  let offsetMinutes = 0;
  try {
    offsetMinutes = DeviceInfo.utcOffset(nowMs) ?? 0;
  } catch {
    offsetMinutes = 0;
  }
  return (
    <View className="gap-8 pb-6">
      <View className="gap-1">
        <Text className="font-inter text-3xl font-bold text-white">{greetingFor(nowMs, offsetMinutes)}</Text>
        <Text className="font-inter text-base text-slate-400">{todayLabel(nowMs, offsetMinutes)}</Text>
      </View>
      <View focusable onPress={() => onPlayList(recent, 0)}
        className="flex-row items-center gap-5 rounded-2xl border-2 border-transparent bg-card p-4
          focused:border-brand focused:bg-card-hover">
        <Cover id="daily-picks" title="Daily picks" size={120} rounded="rounded-xl" />
        <View className="flex-1 gap-1">
          <Text className="font-inter text-sm font-bold tracking-widest text-brand">DAILY PICKS</Text>
          <Text className="font-inter text-2xl font-bold text-white">Made for tonight</Text>
          <Text className="font-inter text-base text-slate-400">
            A fresh mix from your recent plays. Press X to play it all.
          </Text>
        </View>
      </View>
      <View className="gap-4" scrollAnchor>
        <SectionTitle>Recently played</SectionTitle>
        <ScrollView horizontal className="h-[236px]">
          <View className="flex-row gap-4">
            {recent.map((track, index) => (
              <MediaCard key={track.id} id={track.id} title={track.name}
                subtitle={track.artists.join(', ')}
                onPress={() => onPlayList(recent, index)} />
            ))}
          </View>
        </ScrollView>
      </View>
      <View className="gap-4" scrollAnchor>
        <SectionTitle>Playlists</SectionTitle>
        <View className="flex-row flex-wrap gap-4">
          {PLACEHOLDER_PLAYLISTS.map(list => (
            <MediaCard key={list.id} id={list.id} title={list.name} subtitle={list.owner}
              onPress={() => onNavigate({kind: 'playlist', id: list.id})} />
          ))}
        </View>
      </View>
      <View className="gap-4" scrollAnchor>
        <SectionTitle>Albums</SectionTitle>
        <View className="flex-row flex-wrap gap-4">
          {PLACEHOLDER_ALBUMS.map(album => (
            <MediaCard key={album.id} id={album.id} title={album.name}
              subtitle={album.artists.join(', ')}
              onPress={() => onNavigate({kind: 'album', id: album.id})} />
          ))}
        </View>
      </View>
    </View>
  );
}

function SearchPage({query, setQuery, kind, setKind, onNavigate, onFocusTrack, onToggleLike,
    pluginSearch, onPlayPluginTrack}) {
  const player = usePlayer();
  const toggleLike = onToggleLike ?? (id => player.toggleLike(id));
  const results = searchPlaceholder(query, kind);
  return (
    <View className="gap-6 pb-6">
      <Text className="font-inter text-3xl font-bold text-white">
        {query ? `"${query}"` : 'Search'}
      </Text>
      <View focusable onPress={() => setQuery('')}
        className="flex-row items-center gap-3 px-4 h-[56px] rounded-xl border-2 border-transparent bg-card
          focused:border-brand focused:bg-card-hover">
        <Icon name="search" size={22} color="#94a3b8" />
        <Text className="font-inter text-base text-slate-300 flex-1">
          {query || 'Search songs, artists, albums...'}
        </Text>
        {query ? <Text className="font-inter text-base text-slate-400">X clears</Text> : null}
      </View>
      <Text className="font-inter text-base text-slate-400">
        No on-screen keyboard in this build yet — pick a suggestion below.
      </Text>
      <View className="flex-row flex-wrap gap-3">
        {SEARCH_PRESETS.map(preset => (
          <TextButton key={preset} label={preset} active={query === preset}
            focusKey={`search-preset-${preset}`}
            onPress={() => setQuery(preset)} />
        ))}
      </View>
      <View className="flex-row gap-2 rounded-full bg-white/5 p-1 self-start">
        {SEARCH_KINDS.map(item => (
          <TextButton key={item} label={item} active={kind === item}
            focusKey={`search-kind-${item}`}
            onPress={() => setKind(item)} />
        ))}
      </View>
      {!query ? (
        <Text className="font-inter text-base text-slate-400">Pick a suggestion to see results.</Text>
      ) : kind === 'Songs' ? (
        <View className="gap-6">
          {pluginSearch && (pluginSearch.searching || pluginSearch.tracks?.length || pluginSearch.error) ? (
            <View className="gap-1">
              <Text className="font-inter text-xl font-bold text-white pb-2">
                {`From ${pluginSearch.sourceName}`}
              </Text>
              {pluginSearch.searching ? (
                <Text className="font-inter text-base text-slate-400">Searching the plugin…</Text>
              ) : pluginSearch.error ? (
                <Text className="font-inter text-base text-slate-400">
                  {`Plugin search failed: ${pluginSearch.error}`}
                </Text>
              ) : pluginSearch.tracks.map((track, index) => (
                <TrackRow key={`${track.pluginId}:${track.id}`} track={track} index={index}
                  focusKey={`plugin-track-${track.pluginId}-${track.id}`}
                  list={pluginSearch.tracks}
                  isCurrent={player.current?.id === track.id} isPlaying={player.playing}
                  liked={player.isLiked(track.id)}
                  onPlay={(list, i) => onPlayPluginTrack(list[i], list)}
                  onFocusTrack={onFocusTrack}
                  onToggleLike={id => toggleLike(id)} />
              ))}
            </View>
          ) : null}
          <View className="gap-1">
            <Text className="font-inter text-xl font-bold text-white pb-2">Library</Text>
            {results.tracks.length ? (
              results.tracks.map((track, index) => (
                <TrackRow key={track.id} track={track} index={index} list={results.tracks}
                  isCurrent={player.current?.id === track.id} isPlaying={player.playing}
                  liked={player.isLiked(track.id)}
                  onPlay={(list, i) => player.playTrack(list, i)}
                  onFocusTrack={onFocusTrack}
                  onToggleLike={id => toggleLike(id)} />
              ))
            ) : <Text className="font-inter text-base text-slate-400">Nothing found</Text>}
          </View>
        </View>
      ) : kind === 'Albums' ? (
        results.albums.length ? (
          <View className="flex-row flex-wrap gap-4">
            {results.albums.map(album => (
              <MediaCard key={album.id} id={album.id} title={album.name}
                subtitle={album.artists.join(', ')}
                onPress={() => onNavigate({kind: 'album', id: album.id})} />
            ))}
          </View>
        ) : <Text className="font-inter text-base text-slate-400">Nothing found</Text>
      ) : results.playlists.length ? (
        <View className="flex-row flex-wrap gap-4">
          {results.playlists.map(list => (
            <MediaCard key={list.id} id={list.id} title={list.name} subtitle={list.owner}
              onPress={() => onNavigate({kind: 'playlist', id: list.id})} />
          ))}
        </View>
      ) : <Text className="font-inter text-base text-slate-400">Nothing found</Text>}
    </View>
  );
}

function TrackListPage({header, tracks, showCover = true, showAlbum = true, emptyText,
    onFocusTrack, onToggleLike, editMode = false, onToggleEdit, onMoveTrack}) {
  const player = usePlayer();
  const toggleLike = onToggleLike ?? (id => player.toggleLike(id));
  return (
    <View className="gap-2 pb-6">
      {header}
      {onToggleEdit ? (
        <View className="flex-row items-center gap-4 pb-2">
          <TextButton label={editMode ? 'Done' : 'Edit playlist'} onPress={onToggleEdit} />
          {editMode ? (
            <Text className="font-inter text-base text-slate-400">
              Edit mode: use Up / Down on a row to reorder it.
            </Text>
          ) : null}
        </View>
      ) : null}
      {tracks.length ? tracks.map((track, index) => editMode ? (
        <EditableTrackRow key={track.id} track={track} index={index} total={tracks.length}
          isCurrent={player.current?.id === track.id}
          onMove={direction => onMoveTrack(track, direction)}
          onFocusTrack={onFocusTrack} />
      ) : (
        <TrackRow key={track.id} track={track} index={index} list={tracks}
          isCurrent={player.current?.id === track.id} isPlaying={player.playing}
          liked={player.isLiked(track.id)}
          onPlay={(list, i) => player.playTrack(list, i)}
          onFocusTrack={onFocusTrack} onToggleLike={toggleLike}
          showCover={showCover} showAlbum={showAlbum} />
      )) : (
        <Text className="font-inter text-base text-slate-400">{emptyText}</Text>
      )}
    </View>
  );
}

// Playlist edit row (row 54): Up / Down buttons replace drag-and-drop.
// The row itself is not playable while editing; X on Up/Down reorders.
function EditableTrackRow({track, index, total, isCurrent, onMove, onFocusTrack}) {
  return (
    <View focusable onFocus={() => onFocusTrack(track)}
      className="flex-row items-center gap-3 px-3 h-[54px] rounded-lg border-2 border-transparent
        focused:border-brand focused:bg-card-hover">
      <Text className="font-inter text-base text-slate-400 w-6 text-center">{index + 1}</Text>
      <Cover id={track.album + track.id} title={track.name} size={38} rounded="rounded-md" />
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
      <View focusable onPress={() => onMove(-1)}
        className="px-4 py-2 rounded-full border-2 border-transparent bg-white/5
          focused:border-white focused:bg-white/15">
        <Text className="font-inter text-base text-white">{index === 0 ? 'Up (top)' : 'Up'}</Text>
      </View>
      <View focusable onPress={() => onMove(1)}
        className="px-4 py-2 rounded-full border-2 border-transparent bg-white/5
          focused:border-white focused:bg-white/15">
        <Text className="font-inter text-base text-white">{index === total - 1 ? 'Down (last)' : 'Down'}</Text>
      </View>
    </View>
  );
}

function SettingsPage({reduceMotion, onToggleMotion, quality, onCycleQuality}) {
  return (
    <View className="gap-6 pb-6">
      <Text className="font-inter text-3xl font-bold text-white">Settings</Text>
      <Text className="font-inter text-base text-slate-400">
        App settings live here. Each plugin&apos;s own settings live on the
        Plugins page, next to its enable switch.
      </Text>
      <View focusable onPress={onToggleMotion}
        className="flex-row items-center justify-between px-4 h-[64px] rounded-xl border-2 border-transparent bg-card
          focused:border-brand focused:bg-card-hover">
        <View>
          <Text className="font-inter text-base font-medium text-white">Reduce motion</Text>
          <Text className="font-inter text-sm text-slate-400">Fade instead of sliding; still covers and lyrics</Text>
        </View>
        <Text className="font-inter text-base text-brand">{reduceMotion ? 'On' : 'Off'}</Text>
      </View>
      <View focusable onPress={onCycleQuality}
        className="flex-row items-center justify-between px-4 h-[64px] rounded-xl border-2 border-transparent bg-card
          focused:border-brand focused:bg-card-hover">
        <View>
          <Text className="font-inter text-base font-medium text-white">Streaming quality</Text>
          <Text className="font-inter text-sm text-slate-400">Requested from plugins for the next track</Text>
        </View>
        <Text className="font-inter text-base text-brand">{quality}</Text>
      </View>
      <Text className="font-inter text-base text-slate-400">
        mygo-music PS5 · placeholder data · audio plays through a 1x1 {'<Video>'}
      </Text>
      <View className="gap-1 pt-2">
        <Text className="font-inter text-xl font-bold text-white">About</Text>
        {[
          {label: 'App', value: 'mygo-music'},
          {label: 'Version', value: APP_VERSION},
          {label: 'Title ID', value: APP_TITLE_ID},
        ].map(row => (
          <View key={row.label} className="flex-row items-center justify-between px-4 h-[56px] rounded-xl bg-card">
            <Text className="font-inter text-base text-slate-300">{row.label}</Text>
            <Text className="font-inter text-base text-white">{row.value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// --- Plugins (sandbox wired, rows 46/47/48/49) ---------------------------
// Real lifecycle: records come from the plugin manager (discovery over
// /app0/plugins + /download0/plugins). Enable loads the plugin into its
// sandbox, disable unloads it, uninstall removes its folder and its data
// directory, and a fault-disabled plugin only comes back by hand.
function PluginsPage({plugins, sandboxAvailable, onTogglePlugin, onUninstallPlugin,
    onInstallPlugin, onRescanPlugins, onSignInPlugin, onSignOutPlugin, onReenablePlugin}) {
  return (
    <View className="gap-6 pb-6">
      <Text className="font-inter text-3xl font-bold text-white">Plugins</Text>
      <Text className="font-inter text-base text-slate-300">
        Plugins bring music from more places. Each one runs in its own
        sandbox: it can only reach the network hosts its manifest lists,
        and it never sees the rest of the app.
      </Text>
      {!sandboxAvailable ? (
        <Text className="font-inter text-base text-slate-400">
          The plugin sandbox is not available in this build, so plugins are
          listed but cannot be loaded.
        </Text>
      ) : null}
      <View focusable focusKey="plugin-scan" onPress={onRescanPlugins}
        className="flex-row items-center justify-between px-4 h-[64px] rounded-xl border-2 border-transparent bg-card
          focused:border-brand focused:bg-card-hover">
        <View>
          <Text className="font-inter text-base font-medium text-white">Install plugin</Text>
          <Text className="font-inter text-sm text-slate-400">Scan the plugin folders for newly added plugins</Text>
        </View>
        <Text className="font-inter text-base text-brand">Scan</Text>
      </View>
      {plugins.map(plugin => (
        <View key={plugin.id} className="gap-3 rounded-2xl bg-card p-5">
          <View className="flex-row items-center gap-4">
            <Cover id={plugin.id} title={plugin.name} size={56} rounded="rounded-xl" />
            <View className="flex-1 gap-1">
              <Text className="font-inter text-xl font-bold text-white">{plugin.name}</Text>
              <Text className="font-inter text-base text-slate-400">
                {`v${plugin.version} · ${plugin.id}${plugin.source === 'bundled' ? ' · bundled' : ''}`}
              </Text>
              <Text className="font-inter text-base text-slate-300">{plugin.description}</Text>
            </View>
            {plugin.status === 'needs-permission' ? (
              <View focusable focusKey={`plugin-install-${plugin.id}`} onPress={() => onInstallPlugin(plugin.id)}
                className="flex-row items-center gap-2 px-4 h-[48px] rounded-full border-2 border-transparent bg-brand
                  focused:border-white">
                <Text className="font-inter text-base text-white">Review &amp; install</Text>
              </View>
            ) : plugin.status === 'fault-disabled' ? (
              <View focusable focusKey={`plugin-reenable-${plugin.id}`} onPress={() => onReenablePlugin(plugin.id)}
                className="flex-row items-center gap-2 px-4 h-[48px] rounded-full border-2 border-transparent bg-brand
                  focused:border-white">
                <Text className="font-inter text-base text-white">Re-enable</Text>
              </View>
            ) : plugin.status === 'unsupported' ? (
              <View focusable focusKey={`plugin-install-${plugin.id}`} onPress={() => onInstallPlugin(plugin.id)}
                className="flex-row items-center gap-2 px-4 h-[48px] rounded-full border-2 border-transparent bg-white/5
                  focused:border-white focused:bg-white/15">
                <Text className="font-inter text-base text-white">Review</Text>
              </View>
            ) : plugin.status === 'broken' || plugin.status === 'incompatible' ? (
              <Text className="font-inter text-base text-slate-400">Unavailable</Text>
            ) : (
              <View focusable focusKey={`plugin-toggle-${plugin.id}`} onPress={() => onTogglePlugin(plugin.id)}
                className="flex-row items-center gap-2 px-4 h-[48px] rounded-full border-2 border-transparent bg-white/5
                  focused:border-white focused:bg-white/15">
                <Text className="font-inter text-base text-white">
                  {plugin.status === 'enabled' ? 'Enabled' : 'Disabled'}
                </Text>
                <Text className="font-inter text-base text-brand">{plugin.status === 'enabled' ? 'On' : 'Off'}</Text>
              </View>
            )}
          </View>
          <View className="flex-row items-center gap-3">
            <Text className="font-inter text-base text-slate-400 flex-1">
              {pluginStatusLine(plugin)}
            </Text>
            {plugin.status === 'enabled' && plugin.exports?.includes('signIn') ? (
              plugin.signedIn ? (
                <TextButton label="Sign out" focusKey={`plugin-signin-${plugin.id}`} onPress={() => onSignOutPlugin(plugin.id)} />
              ) : (
                <TextButton label="Sign in" focusKey={`plugin-signin-${plugin.id}`} onPress={() => onSignInPlugin(plugin.id)} />
              )
            ) : null}
            {plugin.source === 'installed' && plugin.status !== 'broken' ? (
              <TextButton label="Uninstall" focusKey={`plugin-uninstall-${plugin.id}`} onPress={() => onUninstallPlugin(plugin.id)} />
            ) : null}
          </View>
        </View>
      ))}
      {plugins.length === 0 ? (
        <Text className="font-inter text-base text-slate-400">
          No plugins installed. Drop a plugin folder into the plugins folder,
          then press Scan — or wait for the app to bundle one.
        </Text>
      ) : null}
    </View>
  );
}

// --- Install permission dialog --------------------------------------------
// Shown before a plugin is granted: the manifest's network hosts and
// permissions, in full. A wildcard host is called out. A process
// permission is marked "Not supported on PS5" and the install button is
// refused outright — the sandbox has no spawn.
function PermissionDialog({plugin, onConfirm, onClose}) {
  const close = () => { onClose(); return true; };
  const refused = plugin.wantsProcess;
  return (
    <motion.View key="permission-dialog" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}
      transition={{type: 'tween', duration: 0.2, ease: 'easeOut'}}
      className="absolute inset-0 bg-black/60 items-center justify-center">
        <FocusScope trap autoFocus onBack={close}
          onAction={action => {
            if (action === 'triangle') { onClose(); return true; }
            return false;
          }}>
          <View className="w-[560px] gap-4 rounded-2xl bg-card p-6">
            <Text className="font-inter text-xl font-bold text-white">
              {refused ? `${plugin.name} can't be installed` : `Install ${plugin.name}?`}
            </Text>
            <Text className="font-inter text-base text-slate-300">
              {`v${plugin.version} · ${plugin.id}`}
            </Text>
            <Text className="font-inter text-base font-bold text-white">Network access</Text>
            {plugin.network.length ? plugin.network.map(host => (
              <Text key={host} className="font-inter text-base text-slate-300">
                {host === '*' ? '• * — any host (full network access)' : `• ${host}`}
              </Text>
            )) : (
              <Text className="font-inter text-base text-slate-300">• No network access</Text>
            )}
            <Text className="font-inter text-base font-bold text-white">Other permissions</Text>
            {refused ? (
              <Text className="font-inter text-base text-brand">
                {`• Run programs (${plugin.processDescription}) — Not supported on PS5`}
              </Text>
            ) : (
              <Text className="font-inter text-base text-slate-300">• None</Text>
            )}
            {refused ? (
              <Text className="font-inter text-base text-slate-400">
                This plugin cannot be installed: the PS5 sandbox has no way
                to run outside programs.
              </Text>
            ) : (
              <Text className="font-inter text-base text-slate-400">
                The plugin runs in its own sandbox and can only reach the
                hosts listed above. It cannot read other plugins&apos; data.
              </Text>
            )}
            {!refused ? (
              <View focusable focusKey="perm-install" onPress={onConfirm}
                className="px-5 py-3 rounded-full border-2 border-transparent bg-brand
                  focused:border-white items-center">
                <Text className="font-inter text-base text-white">Install</Text>
              </View>
            ) : null}
            <View focusable focusKey="perm-close" onPress={onClose}
              className="px-5 py-3 rounded-full border-2 border-transparent bg-white/5
                focused:border-white focused:bg-white/15 items-center">
              <Text className="font-inter text-base text-white">{refused ? 'Close' : 'Cancel'}</Text>
            </View>
            <Text className="font-inter text-sm text-slate-400 text-center">
              Triangle or Circle closes this dialog
            </Text>
          </View>
        </FocusScope>
    </motion.View>
  );
}

// --- QR sign-in dialog (row 50) --------------------------------------------
// The QR code is the real one the plugin's host.signInPrompt handed over:
// the dialog polls the sandbox while the sign-in call runs, so the code,
// the status text ("Scan…" → "Scanned…") and the outcome all come from the
// plugin, never from a placeholder. There is no simulated sign-in.
function SignInDialog({plugin, signIn, onClose}) {
  const close = () => { onClose(); return true; };
  const [qrFailed, setQrFailed] = useState(false);
  const statusText = signIn.status === 'success'
    ? `Signed in as ${signIn.accountName ?? plugin.name}`
    : signIn.status === 'failed'
      ? `Sign-in failed: ${signIn.error ?? 'the plugin failed'}`
      : signIn.status === 'scanned'
        ? 'Scanned. Confirm on your phone'
        : (signIn.text || `Scan with the ${plugin.name} app`);
  return (
    <motion.View key="sign-in-dialog" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}
      transition={{type: 'tween', duration: 0.2, ease: 'easeOut'}}
      className="absolute inset-0 bg-black/60 items-center justify-center">
        <FocusScope trap autoFocus onBack={close}
          onAction={action => {
            if (action === 'triangle') { onClose(); return true; }
            return false;
          }}>
          <View className="w-[520px] gap-4 rounded-2xl bg-card p-6 items-center">
            <Text className="font-inter text-xl font-bold text-white">
              {`Sign in to ${plugin.name}`}
            </Text>
            {signIn.qr && !qrFailed ? (
              <View className="bg-white p-4 rounded-xl">
                <Image source={{uri: signIn.qr}} style={{width: 240, height: 240}}
                  resizeMode="contain" onError={() => setQrFailed(true)} />
              </View>
            ) : (
              <View className="bg-white p-4 rounded-xl items-center justify-center"
                style={{width: 272, height: 272}}>
                <Text className="font-inter text-base text-black text-center px-4">
                  {signIn.qr
                    ? 'The QR image could not be loaded. Open this link on your phone:'
                    : 'Waiting for the plugin to show a QR code…'}
                </Text>
                {signIn.qr ? (
                  <Text className="font-inter text-sm text-slate-600 text-center px-4 pt-2">
                    {signIn.qr}
                  </Text>
                ) : null}
              </View>
            )}
            <Text className="font-inter text-base text-slate-300 text-center">
              {statusText}
            </Text>
            {signIn.status === 'success' || signIn.status === 'failed' ? (
              <View focusable focusKey="signin-done" onPress={onClose}
                className="px-5 py-3 rounded-full border-2 border-transparent bg-brand
                  focused:border-white">
                <Text className="font-inter text-base text-white">
                  {signIn.status === 'success' ? 'Done' : 'Close'}
                </Text>
              </View>
            ) : (
              <View focusable focusKey="signin-cancel" onPress={onClose}
                className="px-5 py-3 rounded-full border-2 border-transparent bg-white/5
                  focused:border-white focused:bg-white/15">
                <Text className="font-inter text-base text-white">Cancel</Text>
              </View>
            )}
            <Text className="font-inter text-sm text-slate-400 text-center">
              Triangle or Circle closes this dialog
            </Text>
          </View>
        </FocusScope>
    </motion.View>
  );
}

// --- Toast (row 51) ---------------------------------------------------------
// A short-lived notice above the player bar. It never takes focus.
function Toast({toast}) {
  if (!toast) return null;
  return (
    <View className="absolute inset-x-0 bottom-[150px] items-center">
      <motion.View key={toast.id} initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}
        transition={{type: 'tween', duration: 0.2, ease: 'easeOut'}}
        className="px-5 py-3 rounded-full bg-white">
        <Text className="font-inter text-base font-medium text-black">{toast.message}</Text>
      </motion.View>
    </View>
  );
}

// --- Player bar -------------------------------------------------------------
function PlayerBar({onOpenNowPlaying, onOpenQueue, onToggleLike}) {
  const player = usePlayer();
  const track = player.current;
  const toggleLike = onToggleLike ?? (id => player.toggleLike(id));
  return (
    <FocusScope focusKey="playerbar">
      <View className="flex-row items-center gap-4 h-[84px] px-4 mt-4 rounded-2xl bg-card border border-edge">
        <View focusable onPress={onOpenNowPlaying}
          className="flex-row items-center gap-3 w-[300px] rounded-xl border-2 border-transparent p-1
            focused:border-brand focused:bg-card-hover">
          {track
            ? <Cover id={track.album + track.id} title={track.name} size={48} rounded="rounded-lg" />
            : <View className="w-12 h-12 rounded-lg bg-white/10 items-center justify-center">
                <Icon name="library" size={24} color="#94a3b8" />
              </View>}
          <View className="flex-1">
            <Text numberOfLines={1} className="font-inter text-base font-semibold text-white">
              {track ? track.name : 'Nothing playing'}
            </Text>
            <Text numberOfLines={1} className="font-inter text-sm text-slate-400">
              {track ? track.artists.join(', ') : 'Pick a song to start'}
            </Text>
          </View>
          {track?.quality === 'lossless' ? (
            <View className="px-2 py-1 rounded-md border border-brand-soft">
              <Text className="font-inter text-sm font-bold text-brand-soft">LOSSLESS</Text>
            </View>
          ) : null}
        </View>
        <View className="flex-row items-center gap-2">
          <IconButton icon="shuffle" active={player.shuffle}
            onPress={() => player.toggleShuffle()} size={48} iconSize={22} />
          <IconButton icon="prev" onPress={() => player.prev()} size={48} iconSize={22} />
          <IconButton icon={player.playing ? 'pause' : 'play'} primary
            onPress={() => player.toggle()} size={60} iconSize={28} />
          <IconButton icon="next" onPress={() => player.next()} size={48} iconSize={22} />
          <IconButton icon="repeat" active={player.repeat !== 'off'}
            onPress={() => player.cycleRepeat()} size={48} iconSize={22} />
        </View>
        <View className="flex-1 gap-1 px-2">
          <ProgressBar progress={player.progress} />
          <View className="flex-row justify-between">
            <Text className="font-inter text-sm text-slate-400">{formatTime(player.positionMs)}</Text>
            <Text className="font-inter text-sm text-slate-400">
              {track ? formatTime(track.durationMs) : '0:00'}
            </Text>
          </View>
        </View>
        <Text className="font-inter text-sm text-slate-400 w-[110px] text-center">
          {player.shuffle ? 'Shuffle on' : 'Shuffle off'}
          {player.repeat !== 'off' ? ` · ${player.repeat}` : ''}
        </Text>
        <View focusable onPress={() => player.cycleVolume()}
          className="flex-row items-center gap-2 px-3 h-[48px] rounded-xl border-2 border-transparent
            focused:border-brand focused:bg-card-hover">
          <Icon name="volume" size={22} color="#cbd5e1" />
          <Text className="font-inter text-base text-white w-[52px]">
            {`${Math.round(player.volume * 100)}%`}
          </Text>
        </View>
        {track ? <LikeButton liked={player.isLiked(track.id)}
          onToggleLike={() => toggleLike(track.id)} size={48} /> : null}
        <IconButton icon="queue" onPress={onOpenQueue} size={48} iconSize={22} />
      </View>
    </FocusScope>
  );
}

// --- Now Playing -------------------------------------------------------------
function NowPlaying({tab, setTab, reduceMotion, onClose, onFocusTrack, onToggleLike}) {
  const player = usePlayer();
  const track = player.current;
  const toggleLike = onToggleLike ?? (id => player.toggleLike(id));
  const lyrics = PLACEHOLDER_LYRICS;
  const currentLine = lyrics.reduce((found, line, index) =>
    (player.positionMs >= line.startMs ? index : found), 0);
  const slide = reduceMotion ? {opacity: 0} : {y: 400, opacity: 0};
  return (
    <motion.View key="now-playing"
      initial={slide} animate={{y: 0, opacity: 1}}
      exit={slide} transition={{type: 'tween', duration: reduceMotion ? 0.2 : 0.34, ease: 'easeOut'}}
      className="absolute inset-0 bg-[#0b0b0d]">
        <FocusScope trap autoFocus onBack={() => { onClose(); return true; }}>
          <View className="flex-1 p-12 gap-6">
            <View className="flex-row items-center gap-4">
              <IconButton icon="chevronDown" onPress={onClose} size={48} iconSize={24} />
              <View className="flex-row gap-2 rounded-full bg-white/5 p-1">
                {NP_TABS.map(item => (
                  <View key={item} focusable onFocus={() => setTab(item)} onPress={() => setTab(item)}
                    className={tab === item
                      ? 'px-5 py-2 rounded-full bg-brand'
                      : 'px-5 py-2 rounded-full border-2 border-transparent focused:border-white'}>
                    <Text className="font-inter text-base font-medium text-white">{item}</Text>
                  </View>
                ))}
              </View>
              <View className="flex-1" />
              <Text className="font-inter text-base text-slate-400">Circle closes</Text>
            </View>
            <View className="flex-1 flex-row gap-10">
              <View className="w-[420px] gap-4">
                <motion.View animate={{opacity: player.playing ? 1 : 0.85}}
                  transition={{type: 'tween', duration: 0.6, ease: 'easeOut'}}>
                  <Cover id={track ? track.album + track.id : 'empty'} title={track?.name ?? '?'}
                    size={360} rounded="rounded-2xl" />
                </motion.View>
                <Text numberOfLines={1} className="font-inter text-2xl font-bold text-white">
                  {track?.name ?? 'Nothing playing'}
                </Text>
                <Text numberOfLines={1} className="font-inter text-lg text-slate-300">
                  {track ? track.artists.join(', ') : 'Pick a song from any page'}
                </Text>
                <View className="flex-row items-center gap-3">
                  {track ? (
                    <LikeButton liked={player.isLiked(track.id)}
                      onToggleLike={() => toggleLike(track.id)} size={48} />
                  ) : null}
                  {track?.quality === 'lossless' ? (
                    <View className="px-2 py-1 rounded-md border border-brand-soft">
                      <Text className="font-inter text-sm font-bold text-brand-soft">LOSSLESS</Text>
                    </View>
                  ) : null}
                </View>
                <ProgressBar progress={player.progress} />
                <View className="flex-row justify-between">
                  <Text className="font-inter text-base text-slate-300">{formatTime(player.positionMs)}</Text>
                  <Text className="font-inter text-base text-slate-300">
                    {track ? `-${formatTime(track.durationMs - player.positionMs)}` : '0:00'}
                  </Text>
                </View>
                <View className="flex-row items-center justify-center gap-3">
                  <IconButton icon="shuffle" active={player.shuffle}
                    onPress={() => player.toggleShuffle()} size={52} iconSize={24} />
                  <IconButton icon="prev" onPress={() => player.prev()} size={52} iconSize={24} />
                  <IconButton icon={player.playing ? 'pause' : 'play'} primary
                    onPress={() => player.toggle()} size={72} iconSize={32} />
                  <IconButton icon="next" onPress={() => player.next()} size={52} iconSize={24} />
                  <IconButton icon="repeat" active={player.repeat !== 'off'}
                    onPress={() => player.cycleRepeat()} size={52} iconSize={24} />
                </View>
                <View className="flex-row items-center justify-center gap-3">
                  <TextButton label="-10s" onPress={() => player.seekBy(-SEEK_STEP_MS)} />
                  <View focusable onPress={() => player.cycleVolume()}
                    className="flex-row items-center gap-2 px-3 h-[44px] rounded-xl border-2 border-transparent
                      focused:border-brand focused:bg-white/10">
                    <Icon name="volume" size={20} color="#cbd5e1" />
                    <Text className="font-inter text-base text-white">
                      {`Volume ${Math.round(player.volume * 100)}%`}
                    </Text>
                  </View>
                  <TextButton label="+10s" onPress={() => player.seekBy(SEEK_STEP_MS)} />
                </View>
                <Text className="font-inter text-sm text-slate-400 text-center">
                  {`Repeat: ${player.repeat} · L1/R1 prev/next · L2/R2 seek 10s`}
                </Text>
              </View>
              <View className="flex-1">
                <ScrollView className="flex-1">
                  {tab === 'Lyrics' ? (
                    <View className="gap-4 pb-6">
                      <Text className="font-inter text-2xl font-bold text-white">Lyrics provided by plugin</Text>
                      <Text className="font-inter text-base text-slate-400">
                        Connect a plugin to load synced lyrics. The lines below are
                        placeholders showing the layout only.
                      </Text>
                      {lyrics.map((line, index) => (
                        <View key={line.startMs} focusable onPress={() => player.seekTo(line.startMs)}
                          className="rounded-lg border-2 border-transparent px-3 py-2
                            focused:border-brand focused:bg-white/10">
                          <Text className={index === currentLine
                            ? 'font-inter text-2xl font-bold text-white'
                            : 'font-inter text-xl text-white/30'}>
                            {line.text}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : tab === 'Stage' ? (
                    <View className="flex-1 gap-6 items-center justify-center pb-6">
                      <Text className="font-inter text-base text-slate-400">STAGE · FLOW (SIMPLIFIED)</Text>
                      <motion.View key={currentLine}
                        initial={{opacity: 0}} animate={{opacity: 1}}
                        transition={{type: 'tween', duration: 0.4, ease: 'easeOut'}}>
                        <Text className="font-inter text-5xl font-bold text-white text-center">
                          {lyrics[currentLine]?.text ?? ''}
                        </Text>
                      </motion.View>
                      <Text className="font-inter text-2xl text-white/40 text-center">
                        {lyrics[currentLine + 1]?.text ?? ''}
                      </Text>
                      <Text className="font-inter text-base text-slate-400 text-center">
                        Flow only in v1 — Steps and Tilt stages are cut for this batch.
                      </Text>
                    </View>
                  ) : (
                    <View className="gap-1 pb-6">
                      <Text className="font-inter text-2xl font-bold text-white pb-3">Up Next</Text>
                      {player.order.map((queueIndex, orderPosition) => {
                        const item = player.queue[queueIndex];
                        const isCurrent = orderPosition === player.at;
                        return (
                          <View key={item.id} focusable onPress={() => player.jumpTo(orderPosition)}
                            onFocus={() => onFocusTrack(item)}
                            className="flex-row items-center gap-3 px-3 h-[58px] rounded-lg border-2 border-transparent
                              transition focused:border-brand focused:bg-white/10">
                            <Cover id={item.album + item.id} title={item.name} size={42} rounded="rounded-md" />
                            <View className="flex-1">
                              <Text numberOfLines={1} className={isCurrent
                                ? 'font-inter text-base font-medium text-brand'
                                : 'font-inter text-base font-medium text-white'}>
                                {item.name}
                              </Text>
                              <Text numberOfLines={1} className="font-inter text-sm text-slate-400">
                                {item.artists.join(', ')}
                              </Text>
                            </View>
                            <Text className="font-inter text-base text-slate-400">
                              {formatTime(item.durationMs)}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </ScrollView>
              </View>
            </View>
          </View>
        </FocusScope>
    </motion.View>
  );
}

// --- Track menu (Triangle, row 53) ------------------------------------------
function TrackMenu({track, onClose, onViewAlbum, onToggleLike, onAddToPlaylist, onCopyLink}) {
  const player = usePlayer();
  const liked = player.isLiked(track.id);
  const toggleLike = onToggleLike ?? (id => player.toggleLike(id));
  const close = () => { onClose(); return true; };
  return (
    <motion.View key="track-menu" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}
      transition={{type: 'tween', duration: 0.2, ease: 'easeOut'}}
      className="absolute inset-0 bg-black/60 items-center justify-center">
        <FocusScope trap autoFocus onBack={close}
          onAction={action => {
            if (action === 'triangle') { onClose(); return true; }
            return false;
          }}>
          <View className="w-[480px] gap-2 rounded-2xl bg-card p-6">
            <Text numberOfLines={1} className="font-inter text-xl font-bold text-white pb-2">
              {track.name}
            </Text>
            <Text numberOfLines={1} className="font-inter text-base text-slate-400 pb-2">
              {track.artists.join(', ')}
            </Text>
            {[
              {label: 'Play next', run: () => { player.playNext(track); onClose(); }},
              {label: 'Add to playlist', run: () => { onAddToPlaylist(track); onClose(); }},
              {label: 'View album', run: () => { onViewAlbum(track); onClose(); }},
              {label: liked ? 'Unlike' : 'Like', run: () => { toggleLike(track.id); onClose(); }},
              {label: 'Copy link', run: () => { onCopyLink(track); onClose(); }},
              {label: 'Close', run: onClose},
            ].map(option => (
              <View key={option.label} focusable onPress={option.run}
                className="px-4 py-3 rounded-lg border-2 border-transparent
                  focused:border-brand focused:bg-panel-focus">
                <Text className="font-inter text-base text-white">{option.label}</Text>
              </View>
            ))}
            <Text className="font-inter text-sm text-slate-400 pt-2">
              Triangle or Circle closes this menu
            </Text>
          </View>
        </FocusScope>
      </motion.View>
  );
}

// --- App ----------------------------------------------------------------------
function App() {
  const player = usePlayerController(PLACEHOLDER_TRACKS);
  const [route, setRoute] = useState({kind: 'home'});
  const [history, setHistory] = useState([{kind: 'home'}]);
  const [npOpen, setNpOpen] = useState(false);
  const [npTab, setNpTab] = useState('Lyrics');
  const [menuTrack, setMenuTrack] = useState(null);
  const [focusedTrack, setFocusedTrack] = useState(null);
  const [playlistsExpanded, setPlaylistsExpanded] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchKind, setSearchKind] = useState('Songs');
  const [reduceMotion, setReduceMotion] = useState(false);
  const [quality, setQuality] = useState('high');
  // Batch 2 local state: plugin records come from the manager (discovery
  // + registry). The manager owns the bridge calls; React keeps a snapshot
  // for rendering and refreshes it after every action.
  const pluginManagerRef = useRef(null);
  if (!pluginManagerRef.current) pluginManagerRef.current = createPluginManager();
  const pluginManager = pluginManagerRef.current;
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const [plugins, setPlugins] = useState(() => pluginManager.discover());
  const [permissionPluginId, setPermissionPluginId] = useState(null);
  const [signInState, setSignInState] = useState(null);
  const [pluginSearch, setPluginSearch] = useState(null);
  const streamFailedRef = useRef(new Set());
  const [playlistOrders, setPlaylistOrders] = useState({});
  const [editingPlaylistId, setEditingPlaylistId] = useState(null);
  useInterfaceSounds();

  // Toast (row 51): one global entry point; auto-dismisses after 2.5s.
  const showToast = message => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({id: Date.now(), message});
  };
  useEffect(() => {
    if (!toast) return undefined;
    toastTimer.current = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(toastTimer.current);
  }, [toast]);

  const toggleLikeWithToast = id => {
    const wasLiked = player.isLiked(id);
    player.toggleLike(id);
    showToast(wasLiked ? 'Removed from Liked Songs' : 'Added to Liked Songs');
  };

  const refreshPlugins = () => setPlugins([...pluginManager.discover()]);

  // Restore the plugins the registry says are enabled (startup). A plugin
  // whose load fails stays listed with its error; it never blocks the rest.
  useEffect(() => {
    if (!pluginManager.available) return;
    const restored = pluginManager.restoreEnabled();
    const failed = restored.filter(item => !item.ok);
    if (failed.length) showToast(`Could not load: ${failed.map(item => item.id).join(', ')}`);
    refreshPlugins();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const togglePlugin = id => {
    const record = pluginManager.record(id);
    if (!record) return;
    if (record.status === 'needs-permission') { setPermissionPluginId(id); return; }
    if (record.status === 'fault-disabled') {
      const result = pluginManager.reenableAfterFault(record);
      showToast(result.ok ? `${record.name} re-enabled`
        : `Could not re-enable ${record.name}: ${result.error}`);
      refreshPlugins();
      return;
    }
    if (record.status === 'enabled') {
      pluginManager.disable(record);
      showToast(`${record.name} disabled`);
    } else {
      const result = pluginManager.enable(record);
      showToast(result.ok ? `${record.name} enabled`
        : `Could not enable ${record.name}: ${result.error}`);
    }
    refreshPlugins();
  };
  const uninstallPlugin = id => {
    const record = pluginManager.record(id);
    if (!record) return;
    const result = pluginManager.uninstall(record);
    showToast(result.ok ? `Uninstalled ${record.name}`
      : `Could not uninstall ${record.name}: ${result.error}`);
    refreshPlugins();
  };
  const rescanPlugins = () => {
    const found = pluginManager.discover();
    setPlugins([...found]);
    const fresh = found.filter(item => item.status === 'needs-permission');
    if (fresh.length) {
      showToast(`${fresh.length} new plugin${fresh.length > 1 ? 's' : ''} found — review to install`);
    } else {
      showToast('No new plugins found');
    }
  };
  const confirmInstall = () => {
    const record = pluginManager.record(permissionPluginId);
    if (!record) { setPermissionPluginId(null); return; }
    const result = pluginManager.grant(record);
    showToast(result.ok ? `${record.name} installed`
      : `Could not install ${record.name}: ${result.error}`);
    setPermissionPluginId(null);
    refreshPlugins();
  };
  const signInPlugin = async id => {
    const record = pluginManager.record(id);
    if (!record) return;
    setSignInState({pluginId: id, status: 'waiting', qr: null, text: '',
      error: null, accountName: null});
    const result = await pluginManager.signIn(id, prompt => {
      setSignInState(previous => (previous?.pluginId === id
        ? {...previous, qr: prompt.qr, text: prompt.text, status: prompt.status}
        : previous));
    });
    if (result.ok) {
      setSignInState(previous => (previous?.pluginId === id
        ? {...previous, status: 'success', accountName: result.account?.name ?? null}
        : previous));
      showToast(`Signed in as ${result.account?.name ?? record.name}`);
    } else {
      setSignInState(previous => (previous?.pluginId === id
        ? {...previous, status: 'failed', error: result.error.message}
        : previous));
      showToast(`Sign-in failed: ${result.error.message}`);
    }
    refreshPlugins();
  };
  const signOutPlugin = id => {
    // No standard signOut export: signing out only clears the local
    // session label. The plugin's stored login stays in its own storage
    // until it is uninstalled.
    const record = pluginManager.record(id);
    if (!record) return;
    record.signedIn = false;
    record.accountName = null;
    refreshPlugins();
    showToast('Signed out');
  };

  // Plugin search: the first enabled plugin that exports `search` answers
  // alongside the library results. A failed plugin search shows its error
  // and never hides the library.
  const searchPlugin = plugins.find(item =>
    item.status === 'enabled' && item.exports?.includes('search')) ?? null;
  useEffect(() => {
    if (!searchQuery || !searchPlugin) { setPluginSearch(null); return undefined; }
    let cancelled = false;
    setPluginSearch({sourceName: searchPlugin.name, searching: true, tracks: [], error: null});
    pluginManager.search(searchPlugin.id, searchQuery).then(result => {
      if (cancelled) return;
      if (result.ok) {
        setPluginSearch({sourceName: searchPlugin.name, searching: false,
          tracks: result.tracks, error: null});
      } else {
        setPluginSearch({sourceName: searchPlugin.name, searching: false,
          tracks: [], error: result.error.message});
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, searchPlugin?.id]);

  // Play a plugin track: resolve its stream first (url/type/headers/gain),
  // then queue it with the audio URL attached so audio.js can fetch it.
  const playPluginTrack = async (track, list) => {
    let enriched = track;
    if (track.pluginId && !track.audioUrl) {
      const streamed = await pluginManager.stream(track.pluginId, track.id, quality);
      if (streamed.ok) {
        enriched = {...track, audioUrl: streamed.url, audioType: streamed.type,
          headers: streamed.headers, gain: streamed.gain};
      } else {
        showToast(`Could not load audio: ${streamed.error.message}`);
      }
    }
    player.playQueue(list.map(item => (item.id === track.id ? enriched : item)),
      list.indexOf(track));
  };

  // When the queue advances to a plugin track whose audio URL has not been
  // resolved yet, resolve it and patch the queue entry; audio.js mounts it
  // once audioUrl appears. A failed resolution is remembered for this
  // session so auto-advance never retries in a loop (an explicit play
  // still retries).
  useEffect(() => {
    const track = player.current;
    if (!track?.pluginId || track.audioUrl) return undefined;
    if (streamFailedRef.current.has(track.id)) return undefined;
    let cancelled = false;
    pluginManager.stream(track.pluginId, track.id, quality).then(streamed => {
      if (cancelled) return;
      if (streamed.ok) {
        player.updateTrack(track.id, {audioUrl: streamed.url, audioType: streamed.type,
          headers: streamed.headers, gain: streamed.gain});
      } else {
        streamFailedRef.current.add(track.id);
        showToast(`Could not load audio: ${streamed.error.message}`);
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.current?.id]);

  // Local playlist order overrides (row 54 + track menu "Add to playlist").
  const playlistTrackIds = list => playlistOrders[list.id] ?? list.tracks;
  const addToPlaylist = track => {
    const list = PLACEHOLDER_PLAYLISTS[0];
    const order = playlistTrackIds(list);
    if (order.includes(track.id)) {
      showToast(`Already in ${list.name}`);
      return;
    }
    setPlaylistOrders(previous => ({...previous, [list.id]: [...order, track.id]}));
    showToast(`Added to ${list.name}`);
  };
  const movePlaylistTrack = (list, track, direction) => {
    const order = playlistTrackIds(list);
    const index = order.indexOf(track.id);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= order.length) {
      showToast(direction < 0 ? 'Already at the top' : 'Already at the bottom');
      return;
    }
    const copy = [...order];
    [copy[index], copy[next]] = [copy[next], copy[index]];
    setPlaylistOrders(previous => ({...previous, [list.id]: copy}));
    showToast(`Moved "${track.name}" ${direction < 0 ? 'up' : 'down'}`);
  };
  const copyTrackLink = track => {
    showToast(`Link copied: mygo://track/${track.id}`);
  };

  const navigate = next => {
    setEditingPlaylistId(null);
    setHistory(previous => [...previous, next]);
    setRoute(next);
  };
  const goBack = () => {
    if (permissionPluginId) { setPermissionPluginId(null); return true; }
    if (signInState) { setSignInState(null); return true; }
    if (menuTrack) { setMenuTrack(null); return true; }
    if (npOpen) { setNpOpen(false); return true; }
    if (history.length > 1) {
      const next = history.slice(0, -1);
      setHistory(next);
      setRoute(next[next.length - 1]);
      return true;
    }
    return false;
  };
  const handleAction = action => {
    if (action === 'l1') { player.prev(); return true; }
    if (action === 'r1') { player.next(); return true; }
    if (action === 'l2') { player.seekBy(-SEEK_STEP_MS); return true; }
    if (action === 'r2') { player.seekBy(SEEK_STEP_MS); return true; }
    if (action === 'square') { player.toggleShuffle(); return true; }
    if (action === 'triangle') {
      if (menuTrack) return true;
      if (focusedTrack) { setMenuTrack(focusedTrack); return true; }
      return false;
    }
    return false;
  };
  const openNowPlaying = tab => {
    setNpTab(tab);
    setNpOpen(true);
  };

  const likedTracks = tracksByIds(player.likedIds);
  let page = null;
  if (route.kind === 'home') {
    page = <HomePage onNavigate={navigate} onPlayList={(list, i) => player.playTrack(list, i)} />;
  } else if (route.kind === 'search') {
    page = <SearchPage query={searchQuery} setQuery={setSearchQuery} kind={searchKind}
      setKind={setSearchKind} onNavigate={navigate} onFocusTrack={setFocusedTrack}
      onToggleLike={toggleLikeWithToast}
      pluginSearch={pluginSearch} onPlayPluginTrack={playPluginTrack} />;
  } else if (route.kind === 'library') {
    page = <TrackListPage
      header={<View className="gap-1 pb-4">
        <Text className="font-inter text-3xl font-bold text-white">Library</Text>
        <Text className="font-inter text-base text-slate-400">Every placeholder song in one list.</Text>
      </View>}
      tracks={PLACEHOLDER_TRACKS} emptyText="Nothing here yet" onFocusTrack={setFocusedTrack}
      onToggleLike={toggleLikeWithToast} />;
  } else if (route.kind === 'liked') {
    page = <TrackListPage
      header={<PageHeader type="LIKED SONGS" title="Liked Songs"
        meta={formatDurationList(likedTracks)} coverId="liked-songs"
        onPlay={() => { if (likedTracks.length) player.playQueue(likedTracks, 0); }}
        onShuffle={() => { if (likedTracks.length) { if (!player.shuffle) player.toggleShuffle(); player.playQueue(likedTracks, 0); } }} />}
      tracks={likedTracks} emptyText="Songs you like will show up here. Press Triangle on a track to like it."
      onFocusTrack={setFocusedTrack} onToggleLike={toggleLikeWithToast} />;
  } else if (route.kind === 'playlist') {
    const list = playlistById(route.id);
    const tracks = list ? tracksByIds(playlistTrackIds(list)) : [];
    page = list ? <TrackListPage
      header={<PageHeader type="PLAYLIST" title={list.name}
        meta={`${list.owner} · ${formatDurationList(tracks)}`} description={list.description}
        coverId={list.id}
        onPlay={() => player.playQueue(tracks, 0)}
        onShuffle={() => { if (!player.shuffle) player.toggleShuffle(); player.playQueue(tracks, 0); }} />}
      tracks={tracks} emptyText="This playlist is empty" onFocusTrack={setFocusedTrack}
      onToggleLike={toggleLikeWithToast}
      editMode={editingPlaylistId === list.id}
      onToggleEdit={() => setEditingPlaylistId(current => (current === list.id ? null : list.id))}
      onMoveTrack={(track, direction) => movePlaylistTrack(list, track, direction)} />
      : <Text className="font-inter text-base text-slate-400">Playlist not found</Text>;
  } else if (route.kind === 'album') {
    const album = albumById(route.id);
    const tracks = album ? tracksByIds(album.tracks) : [];
    page = album ? <TrackListPage
      header={<PageHeader type="ALBUM" title={album.name}
        meta={`${album.artists.join(', ')} · ${album.released} · ${formatDurationList(tracks)}`}
        coverId={album.id}
        onPlay={() => player.playQueue(tracks, 0)}
        onShuffle={() => { if (!player.shuffle) player.toggleShuffle(); player.playQueue(tracks, 0); }} />}
      tracks={tracks} emptyText="This album is empty" onFocusTrack={setFocusedTrack}
      onToggleLike={toggleLikeWithToast}
      showCover={false} showAlbum={false} />
      : <Text className="font-inter text-base text-slate-400">Album not found</Text>;
  } else if (route.kind === 'plugins') {
    page = <PluginsPage plugins={plugins}
      sandboxAvailable={pluginManager.available}
      onTogglePlugin={togglePlugin}
      onUninstallPlugin={uninstallPlugin}
      onInstallPlugin={setPermissionPluginId}
      onRescanPlugins={rescanPlugins}
      onSignInPlugin={signInPlugin}
      onSignOutPlugin={signOutPlugin}
      onReenablePlugin={togglePlugin} />;
  } else {
    page = <SettingsPage reduceMotion={reduceMotion}
      onToggleMotion={() => setReduceMotion(value => !value)}
      quality={quality}
      onCycleQuality={() => setQuality(current => QUALITIES[(QUALITIES.indexOf(current) + 1) % QUALITIES.length])} />;
  }

  const signedInPlugin = plugins.find(plugin => plugin.signedIn) ?? null;
  const signInRecord = signInState
    ? (plugins.find(plugin => plugin.id === signInState.pluginId) ?? null) : null;
  const permissionRecord = permissionPluginId
    ? (plugins.find(plugin => plugin.id === permissionPluginId) ?? null) : null;

  return (
    <PlayerContext.Provider value={player}>
      <View className="w-screen h-screen bg-canvas p-12">
        <AudioOutput />
        <FocusScope autoFocus onBack={goBack} onAction={handleAction}>
          <View className="flex-1 flex-row gap-6">
            <Sidebar route={route} onNavigate={navigate}
              playlistsExpanded={playlistsExpanded}
              signedInName={signedInPlugin?.accountName ?? null}
              onTogglePlaylists={() => setPlaylistsExpanded(value => !value)} />
            <FocusScope focusKey="content">
              <View className="flex-1">
                <ScrollView className="flex-1" key={route.kind + (route.id ?? '')}>
                  {page}
                </ScrollView>
              </View>
            </FocusScope>
          </View>
          <PlayerBar onOpenNowPlaying={() => openNowPlaying('Lyrics')}
            onOpenQueue={() => openNowPlaying('Up Next')}
            onToggleLike={toggleLikeWithToast} />
          <Text className="font-inter text-sm text-slate-500 pt-3 text-center">
            X Select · Circle Back · Triangle Menu · Square Shuffle (sidebar: playlists) ·
            L1/R1 Prev / Next · L2/R2 Seek 10s
          </Text>
        </FocusScope>
        {npOpen ? (
          <AnimatePresence>
            <NowPlaying tab={npTab} setTab={setNpTab} reduceMotion={reduceMotion}
              onClose={() => setNpOpen(false)} onFocusTrack={setFocusedTrack}
              onToggleLike={toggleLikeWithToast} />
          </AnimatePresence>
        ) : null}
        {menuTrack ? (
          <AnimatePresence>
            <TrackMenu track={menuTrack} onClose={() => setMenuTrack(null)}
              onToggleLike={toggleLikeWithToast}
              onAddToPlaylist={addToPlaylist}
              onCopyLink={copyTrackLink}
              onViewAlbum={track => {
                const album = PLACEHOLDER_ALBUMS.find(item => item.name === track.album);
                if (album) navigate({kind: 'album', id: album.id});
              }} />
          </AnimatePresence>
        ) : null}
        {signInRecord && signInState ? (
          <AnimatePresence>
            <SignInDialog plugin={signInRecord} signIn={signInState}
              onClose={() => setSignInState(null)} />
          </AnimatePresence>
        ) : null}
        {permissionRecord ? (
          <AnimatePresence>
            <PermissionDialog plugin={permissionRecord}
              onConfirm={confirmInstall}
              onClose={() => setPermissionPluginId(null)} />
          </AnimatePresence>
        ) : null}
        <Toast toast={toast} />
      </View>
    </PlayerContext.Provider>
  );
}

AppRegistry.registerComponent('mygo', () => App);
