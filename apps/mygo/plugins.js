// Plugin lifecycle manager for mygo-music on PS5 (sandbox-design.md §11
// / §14 item 11). This is the app-side half of the sandbox: discovery,
// manifest validation, the install permission grant, enable/disable,
// uninstall, the §2 call protocol (JSON in/out, error-code mapping, 8 MiB
// cap enforced natively) and the sign-in prompt poll. The native half is
// the ABI v23 `Plugins` bridge (`__ps5ReactNative.plugin`); plugin code
// itself runs in its own QuickJS runtime and never touches this file.
//
// The manager takes its native calls as constructor arguments
// ({FileSystem, Plugins, language}) so the pure parts stay testable in
// node with mocks (tests/plugin-manager.test.mjs). It never throws into
// the UI: every action returns {ok, ...} and every plugin error is mapped
// to a displayable {code, message} (unknown codes, including kugou-lite's
// non-standard `not_found`, are plain errors, never crashes).
//
// Layout (app paths; the bridge resolves them per platform):
//   bundled plugins   /app0/plugins/<id>        (read-only, shipped)
//   installed plugins /download0/plugins/<id>   (writable; wins on clash)
//   plugin data      /download0/plugin-data/<id>
//   registry         /download0/plugin-registry.json (granted + enabled)

export const PLUGIN_INSTALLED_DIR = '/download0/plugins';
export const PLUGIN_BUNDLED_DIR = '/app0/plugins';
export const PLUGIN_REGISTRY_PATH = '/download0/plugin-registry.json';
export const APP_VERSION = '01.000.000';

// A plugin call outlives a frame, so poll() runs on a timer. The sandbox
// kills a call at 30 s (5 min for sign-in); the poll loop runs a little
// past that so the native failure is what surfaces, then gives up.
const POLL_INTERVAL_MS = 100;
const CALL_POLL_CAP_MS = 40 * 1000;
const SIGN_IN_POLL_CAP_MS = 5 * 60 * 1000 + 15 * 1000;
const SIGN_IN_PROMPT_POLL_MS = 500;

// --- Pure helpers (no native calls) ---------------------------------------

// Numeric semver compare: "01.000.000" >= "0.1.20". Missing segments read
// as 0; a non-numeric segment makes the version unusable (-2).
export function compareVersions(a, b) {
  const parse = value => {
    if (typeof value !== 'string') return null;
    const parts = value.split('.');
    if (!parts.length || parts.length > 4) return null;
    const numbers = [];
    for (const part of parts) {
      if (!/^\d+$/.test(part)) return null;
      numbers.push(parseInt(part, 10));
    }
    return numbers;
  };
  const left = parse(a);
  const right = parse(b);
  if (!left || !right) return -2;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    if (l !== r) return l < r ? -1 : 1;
  }
  return 0;
}

const ID_PATTERN = /^[A-Za-z0-9._-]+$/;

// Validates a parsed plugin.json. Returns {ok, plugin} or {ok: false,
// error}. `plugin` is the normalized record the manager keeps; `source`
// ('bundled' | 'installed') is filled in by discover().
export function validateManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return {ok: false, error: 'plugin.json is not an object'};
  }
  const id = manifest.id;
  if (typeof id !== 'string' || !ID_PATTERN.test(id) || id === 'local') {
    return {ok: false, error: 'plugin id must match [A-Za-z0-9._-]+ and not be "local"'};
  }
  if (typeof manifest.version !== 'string' || !manifest.version) {
    return {ok: false, error: 'plugin version is missing'};
  }
  const main = typeof manifest.main === 'string' ? manifest.main : 'index.js';
  if (!main.endsWith('.js') || main.includes('/') || main.includes('\\') || main.includes('..')) {
    return {ok: false, error: 'plugin main must be a .js file inside the plugin directory'};
  }
  if (typeof manifest.minAppVersion === 'string' && manifest.minAppVersion) {
    const compared = compareVersions(APP_VERSION, manifest.minAppVersion);
    if (compared === -2) {
      return {ok: false, error: `plugin minAppVersion ${manifest.minAppVersion} is not a version`};
    }
    if (compared < 0) {
      return {ok: false,
        error: `plugin needs app ${manifest.minAppVersion}, this app is ${APP_VERSION}`};
    }
  }
  const permissions = manifest.permissions && typeof manifest.permissions === 'object'
    ? manifest.permissions : {};
  const network = Array.isArray(permissions.network)
    ? permissions.network.filter(host => typeof host === 'string' && host) : [];
  // permissions.process is a list of programs or `true` (= any program).
  // The PS5 sandbox has no spawn: any process permission is unsupported.
  const process = permissions.process;
  const wantsProcess = Boolean(process) &&
    (process === true || (Array.isArray(process) && process.length > 0));
  const settings = {};
  if (Array.isArray(manifest.settings)) {
    for (const setting of manifest.settings) {
      if (setting && typeof setting.key === 'string' && setting.default !== undefined) {
        settings[setting.key] = String(setting.default);
      }
    }
  }
  return {ok: true, plugin: {
    id,
    name: typeof manifest.name === 'string' && manifest.name ? manifest.name : id,
    version: manifest.version,
    description: typeof manifest.description === 'string' ? manifest.description : '',
    main,
    minAppVersion: manifest.minAppVersion ?? null,
    network,
    wantsProcess,
    processDescription: wantsProcess
      ? (process === true ? 'any program' : process.join(', ')) : null,
    settings,
    navigation: Array.isArray(manifest.navigation) ? manifest.navigation : [],
  }};
}

// mygo Track {id, name, artists[], album{...}, duration(ms)} ->
// app track {id, name, artists[], album, durationMs, quality} (player.js
// shape). Artists arrive as {name} objects or plain strings; album as an
// object or a string. Returns null for an entry that cannot play.
export function normalizeTrack(raw, pluginId) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id : String(raw.id ?? '');
  const name = typeof raw.name === 'string' ? raw.name : '';
  if (!id || !name) return null;
  const artists = Array.isArray(raw.artists) ? raw.artists.map(artist =>
    (typeof artist === 'string' ? artist : artist?.name)).filter(Boolean) : [];
  const album = typeof raw.album === 'string' ? raw.album
    : (raw.album && typeof raw.album.name === 'string' ? raw.album.name : '');
  const duration = typeof raw.durationMs === 'number' ? raw.durationMs
    : (typeof raw.duration === 'number' ? raw.duration : 0);
  return {
    id, name,
    artists,
    album,
    durationMs: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0,
    quality: typeof raw.quality === 'string' ? raw.quality : 'standard',
    pluginId,
  };
}

export function normalizeSearchResult(raw, pluginId) {
  const tracks = [];
  if (raw && typeof raw === 'object' && Array.isArray(raw.tracks)) {
    for (const entry of raw.tracks.slice(0, 50)) {
      const track = normalizeTrack(entry, pluginId);
      if (track) tracks.push(track);
    }
  }
  const more = raw && typeof raw === 'object' ? raw.more === true : false;
  return {tracks, more};
}

// §10 error mapping. `signIn` opens the sign-in dialog, `setup` the
// plugin settings; everything else (including the non-standard
// `not_found` and any unknown code) is a plain error whose message is
// shown, never a crash. An empty message becomes the generic text.
export function describePluginError(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  const message = typeof error?.message === 'string' && error.message
    ? error.message : 'the plugin failed';
  if (code === 'signIn') return {code, message, action: 'signin'};
  if (code === 'setup') return {code, message, action: 'setup'};
  return {code, message, action: null};
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// --- Manager ----------------------------------------------------------------

export class PluginManager {
  constructor({FileSystem, Plugins, language = 'zh-CN'} = {}) {
    this.fs = FileSystem;
    this.bridge = Plugins;
    this.language = language === 'en' ? 'en' : 'zh-CN';
    // The bridge exists only on hosts with the ABI v23 sandbox; without
    // it plugins are listed but no action runs.
    this.available = Boolean(Plugins && Plugins.available);
    this.records = new Map();
    this.registry = {version: 1, plugins: {}};
    this.loadRegistry();
  }

  // -- Registry -------------------------------------------------------------
  loadRegistry() {
    try {
      const text = this.fs.readFile(PLUGIN_REGISTRY_PATH);
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && parsed.plugins &&
        typeof parsed.plugins === 'object') {
        this.registry = {version: 1, plugins: parsed.plugins};
      }
    } catch {
      this.registry = {version: 1, plugins: {}};
    }
  }

  saveRegistry() {
    try {
      this.fs.mkdir('/download0', {recursive: true});
      this.fs.writeFile(PLUGIN_REGISTRY_PATH, JSON.stringify(this.registry));
      return true;
    } catch {
      return false;
    }
  }

  registryEntry(id) {
    return this.registry.plugins[id] ?? {granted: false, enabled: false};
  }

  setRegistryEntry(id, patch) {
    this.registry.plugins[id] = {...this.registryEntry(id), ...patch};
    this.saveRegistry();
  }

  // -- Discovery ------------------------------------------------------------
  // Scans both plugin roots, validates each manifest and merges the two
  // roots (an installed copy wins over a bundled one with the same id).
  // Records carry a `status` the Plugins page renders directly:
  // broken | incompatible | needs-permission | installed | enabled |
  // fault-disabled | error.
  discover() {
    const found = new Map();
    for (const [root, source] of [[PLUGIN_BUNDLED_DIR, 'bundled'],
      [PLUGIN_INSTALLED_DIR, 'installed']]) {
      let entries = [];
      try {
        entries = this.fs.readDir(root);
      } catch {
        entries = [];
      }
      for (const entry of entries) {
        if (!entry.isDirectory) continue;
        const dirName = entry.name;
        const record = {id: dirName, source, status: 'broken', loadError: null};
        try {
          const manifest = JSON.parse(this.fs.readFile(`${root}/${dirName}/plugin.json`));
          const checked = validateManifest(manifest);
          if (!checked.ok) {
            record.loadError = checked.error;
            if (checked.error.startsWith('plugin needs app')) record.status = 'incompatible';
          } else {
            Object.assign(record, checked.plugin);
            record.source = source;
            const granted = this.registryEntry(record.id);
            if (record.wantsProcess) {
              // A process permission can never be granted on PS5; the
              // record stays visible so the dialog can say why.
              record.status = 'unsupported';
              record.loadError = 'This plugin asks for a process permission (spawn), which PS5 does not support.';
            } else if (!granted.granted) {
              record.status = 'needs-permission';
            } else if (granted.enabled) {
              record.status = 'enabled';
            } else {
              record.status = 'installed';
            }
          }
        } catch (error) {
          record.loadError = `cannot read plugin.json: ${error.message}`;
        }
        // An installed copy replaces a bundled one with the same id; a
        // bundled copy never replaces an installed one.
        const previous = found.get(record.id);
        if (!previous || (previous.source === 'bundled' && source === 'installed')) {
          found.set(record.id, record);
        }
      }
    }
    for (const record of found.values()) {
      // A rescan re-reads the manifests but must not forget what is
      // already running: a loaded plugin keeps its sandbox, its exports
      // and its sign-in until it is disabled or uninstalled.
      const previous = this.records.get(record.id);
      record.loaded = previous?.loaded ?? false;
      record.exports = previous?.exports ?? [];
      record.faultDisabled = previous?.faultDisabled ?? false;
      record.signedIn = previous?.signedIn ?? false;
      record.accountName = previous?.accountName ?? null;
    }
    this.records = found;
    return [...found.values()];
  }

  record(id) {
    return this.records.get(id) ?? null;
  }

  // -- Lifecycle ------------------------------------------------------------
  // Runs the install check without executing plugin code. A refusal here
  // means the plugin never reaches the sandbox.
  installCheck(record) {
    if (!this.available) return {ok: false, error: 'Plugin sandbox is not available in this build'};
    if (record.wantsProcess) {
      return {ok: false, error: 'PS5 does not support the process permission this plugin asks for'};
    }
    let checked;
    try {
      checked = this.bridge.compileCheck(record.id, record.main, record.network);
    } catch (error) {
      return {ok: false, error: error.message};
    }
    if (!checked.ok) return {ok: false, error: checked.error || 'install check failed'};
    record.exports = checked.exports ?? [];
    return {ok: true};
  }

  // The permission grant: the user confirmed the manifest's network list
  // and permissions in the dialog. Persisted, so a granted plugin does
  // not ask again.
  grant(record) {
    const checked = this.installCheck(record);
    if (!checked.ok) return checked;
    this.setRegistryEntry(record.id, {granted: true});
    record.status = 'installed';
    return {ok: true};
  }

  enable(record) {
    if (!this.available) return {ok: false, error: 'Plugin sandbox is not available in this build'};
    if (record.status === 'unsupported') {
      return {ok: false, error: 'PS5 does not support the process permission this plugin asks for'};
    }
    if (!this.registryEntry(record.id).granted) {
      return {ok: false, error: 'Install this plugin first (confirm its permissions)'};
    }
    let created;
    try {
      created = this.bridge.create(record.id, record.main, JSON.stringify(record.settings),
        this.language, record.network);
    } catch (error) {
      return {ok: false, error: error.message};
    }
    if (!created.ok) {
      record.status = 'error';
      record.loadError = created.error || 'could not load the plugin';
      return {ok: false, error: record.loadError};
    }
    record.exports = created.exports ?? [];
    record.loaded = true;
    record.faultDisabled = this.bridge.faultDisabled(record.id);
    record.status = record.faultDisabled ? 'fault-disabled' : 'enabled';
    this.setRegistryEntry(record.id, {enabled: true});
    return {ok: true};
  }

  disable(record) {
    try {
      this.bridge.destroy(record.id);
    } catch {
      // Already unloaded: disabling is still done.
    }
    record.loaded = false;
    record.faultDisabled = false;
    record.signedIn = false;
    record.accountName = null;
    record.status = 'installed';
    this.setRegistryEntry(record.id, {enabled: false});
    return {ok: true};
  }

  // Manual re-enable after a fault-disable: clears the fault counter,
  // then loads the plugin again.
  reenableAfterFault(record) {
    if (!this.available) return {ok: false, error: 'Plugin sandbox is not available in this build'};
    try {
      this.bridge.resetFaults(record.id);
    } catch (error) {
      return {ok: false, error: error.message};
    }
    record.faultDisabled = false;
    return this.enable(record);
  }

  uninstall(record) {
    if (!this.available) return {ok: false, error: 'Plugin sandbox is not available in this build'};
    let removed;
    try {
      removed = this.bridge.uninstall(record.id);
    } catch (error) {
      return {ok: false, error: error.message};
    }
    if (!removed.ok) return {ok: false, error: removed.error || 'could not uninstall the plugin'};
    delete this.registry.plugins[record.id];
    this.saveRegistry();
    this.records.delete(record.id);
    return {ok: true};
  }

  // Rebuilds the sandboxes the registry says are enabled (startup). A
  // plugin whose create fails stays listed with its error; it never
  // blocks the others.
  restoreEnabled() {
    const results = [];
    for (const record of this.records.values()) {
      if (record.status !== 'enabled') continue;
      const enabled = this.enable(record);
      results.push({id: record.id, ...enabled});
    }
    return results;
  }

  refreshFaultState(record) {
    if (!record.loaded) return;
    try {
      record.faultDisabled = this.bridge.faultDisabled(record.id);
      if (record.faultDisabled) record.status = 'fault-disabled';
    } catch {
      // Fault state is advisory; a failed read leaves the record alone.
    }
  }

  // -- Call protocol (§2) ---------------------------------------------------
  // One call at a time per plugin (the sandbox enforces it); params are
  // JSON-encoded in, the result JSON-decoded out. Returns
  // {ok, result} or {ok: false, error: {code, message, action}}.
  async call(id, method, params = {}, {signIn = false} = {}) {
    if (!this.available) {
      return {ok: false, error: describePluginError({code: '', message: 'Plugin sandbox is not available in this build'})};
    }
    let callId;
    try {
      callId = this.bridge.call(id, method, JSON.stringify(params), signIn);
    } catch (error) {
      return {ok: false, error: describePluginError({code: '', message: error.message})};
    }
    const started = Date.now();
    const cap = signIn ? SIGN_IN_POLL_CAP_MS : CALL_POLL_CAP_MS;
    for (;;) {
      let snapshot;
      try {
        snapshot = this.bridge.poll(id, callId);
      } catch (error) {
        return {ok: false, error: describePluginError({code: '', message: error.message})};
      }
      if (snapshot.state === 'done') {
        let result = null;
        try {
          result = snapshot.result ? JSON.parse(snapshot.result) : null;
        } catch {
          return {ok: false, error: describePluginError({code: '', message: 'the plugin returned invalid JSON'})};
        }
        const record = this.record(id);
        if (record) this.refreshFaultState(record);
        return {ok: true, result};
      }
      if (snapshot.state === 'failed') {
        const record = this.record(id);
        if (record) this.refreshFaultState(record);
        return {ok: false,
          error: describePluginError({code: snapshot.code, message: snapshot.message})};
      }
      if (Date.now() - started > cap) {
        return {ok: false, error: describePluginError({code: 'timeout', message: 'the plugin call timed out'})};
      }
      await delay(POLL_INTERVAL_MS);
    }
  }

  // -- Plugin data -> player --------------------------------------------------
  async search(id, query, kind = 'tracks') {
    const called = await this.call(id, 'search', {query, kind, offset: 0});
    if (!called.ok) return {ok: false, error: called.error};
    return {ok: true, ...normalizeSearchResult(called.result, id)};
  }

  // stream({id, quality}) -> {url, type, headers?, gain?}. The URL goes
  // to audio.js via track.audioUrl (Downloads cache); the bytes never
  // cross into JS.
  async stream(id, trackId, quality = 'high') {
    const called = await this.call(id, 'stream', {id: trackId, quality});
    if (!called.ok) return {ok: false, error: called.error};
    const result = called.result ?? {};
    if (typeof result.url !== 'string' || !result.url) {
      return {ok: false, error: describePluginError({code: '', message: 'the plugin returned no stream URL'})};
    }
    return {ok: true, url: result.url,
      type: typeof result.type === 'string' ? result.type : 'mp3',
      headers: result.headers && typeof result.headers === 'object' ? result.headers : undefined,
      gain: typeof result.gain === 'number' ? result.gain : undefined};
  }

  // -- Sign-in ---------------------------------------------------------------
  // Starts the plugin's signIn export and polls takeSignInPrompt while it
  // runs; onPrompt receives {qr, text, status} for every new prompt
  // (status 'waiting' until the plugin's text says it was scanned).
  // Resolves {ok, account} on success, {ok: false, error} on failure or
  // timeout. Never leaves the dialog hanging: a failed call closes it
  // with the error shown.
  async signIn(id, onPrompt) {
    if (!this.available) {
      return {ok: false, error: describePluginError({code: '', message: 'Plugin sandbox is not available in this build'})};
    }
    let callId;
    try {
      callId = this.bridge.call(id, 'signIn', '{}', true);
    } catch (error) {
      return {ok: false, error: describePluginError({code: '', message: error.message})};
    }
    const started = Date.now();
    let lastPrompt = null;
    for (;;) {
      let snapshot;
      try {
        snapshot = this.bridge.poll(id, callId);
        const prompt = this.bridge.signInPrompt(id);
        if (prompt && (prompt.qr !== lastPrompt?.qr || prompt.text !== lastPrompt?.text)) {
          lastPrompt = prompt;
          if (typeof onPrompt === 'function') {
            onPrompt({qr: prompt.qr, text: prompt.text,
              status: /scanned/i.test(prompt.text ?? '') ? 'scanned' : 'waiting'});
          }
        }
      } catch (error) {
        return {ok: false, error: describePluginError({code: '', message: error.message})};
      }
      if (snapshot.state === 'done') {
        let result = null;
        try {
          result = snapshot.result ? JSON.parse(snapshot.result) : null;
        } catch {
          return {ok: false, error: describePluginError({code: '', message: 'the plugin returned invalid JSON'})};
        }
        const account = result?.account ?? null;
        const record = this.record(id);
        if (record) {
          record.signedIn = Boolean(account);
          record.accountName = account && typeof account.name === 'string' ? account.name : null;
        }
        return {ok: true, account};
      }
      if (snapshot.state === 'failed') {
        return {ok: false,
          error: describePluginError({code: snapshot.code, message: snapshot.message})};
      }
      if (Date.now() - started > SIGN_IN_POLL_CAP_MS) {
        return {ok: false, error: describePluginError({code: 'timeout', message: 'sign-in timed out'})};
      }
      await delay(SIGN_IN_PROMPT_POLL_MS);
    }
  }
}
