// Sandbox smoke-test plugin. Written for this harness only; it exercises
// the sandbox surface (host API, shims, modules, timers, fetch) with no
// real service behind it.
//
// Only the mygo standard exports are visible to callers (search, stream,
// signIn); every other scenario is dispatched through `search` via
// arg.scenario, because the sandbox only exposes known exports.
import { helper } from "./lib.js";
export { stream } from "./lib.js";

const PLATFORM = host.platform;

// Top-level await: the module only becomes ready after the pump settles it.
const topLevel = await Promise.resolve("ready");

function bigCalc() {
  const md5 = host.crypto.md5("abc");
  const mid = BigInt("0x" + md5);
  const buf = new Uint8Array([1, 2, 3]);
  const ab = new ArrayBuffer(16);
  return {
    md5: md5,
    midLen: mid.toString().length,
    bufLen: buf.length,
    abLen: ab.byteLength,
    pow: (10n ** 2n).toString(),
    helper: helper("x"),
  };
}

function storageRoundtrip() {
  host.storage.set("k1", { n: 42, s: "v" });
  const got = host.storage.get("k1");
  host.storage.set("tmp", "x");
  host.storage.remove("tmp");
  return {
    got: got,
    missing: host.storage.get("nope") === undefined,
    tmpGone: host.storage.get("tmp") === undefined,
    setting: host.setting("platform"),
    unknownSetting: host.setting("nope"),
    t: host.t("hello"),
    lang: host.language(),
  };
}

function shimCheck() {
  const enc = new TextEncoder();
  const bytes = enc.encode("héllo→");
  const dec = new TextDecoder();
  const back = dec.decode(bytes);
  const b64 = btoa("hi");
  const plain = atob("aGk=");
  return {
    back: back,
    b64: b64,
    plain: plain,
    nowOk: typeof Date.now === "function" && Date.now() > 0,
    perfOk: typeof performance.now === "function" && performance.now() >= 0,
    urlMissing: typeof URL === "undefined",
    proxyMissing: typeof Proxy === "undefined",
    evalMissing: typeof eval === "undefined",
    hostFrozen: Object.isFrozen(host),
    noSpawn: typeof host.spawn === "undefined",
    noOpenURL: typeof host.openURL === "undefined",
    noAes: typeof host.crypto.aesEcbEncrypt === "undefined",
    noDir: typeof host.dir === "undefined",
    noReactNative: typeof globalThis.__ps5ReactNative === "undefined",
  };
}

export async function search(arg) {
  const scenario = arg && arg.scenario ? String(arg.scenario) : "";
  switch (scenario) {
    case "ping":
      return { pong: true, platform: PLATFORM, arg: arg || null };
    case "topLevel":
      return topLevel;
    case "bigCalc":
      return bigCalc();
    case "storage":
      return storageRoundtrip();
    case "shim":
      return shimCheck();
    case "thrower": {
      const e = new Error("boom message");
      e.code = arg && arg.code ? arg.code : "unavailable";
      throw e;
    }
    case "throwNotFound": {
      const e = new Error("playlist gone");
      e.code = "not_found";
      throw e;
    }
    case "timerTimeout":
      return new Promise((resolve) => {
        setTimeout(() => resolve("fired"), 10);
      });
    case "timerInterval":
      return new Promise((resolve) => {
        let ticks = 0;
        const id = setInterval(() => {
          ticks++;
          if (ticks >= 2) {
            clearInterval(id);
            resolve({ ticks: ticks });
          }
        }, 5);
        setTimeout(() => resolve({ ticks: ticks, timeout: true }), 5000);
      });
    case "loopForever": {
      let x = 0;
      while (true) {
        x += 1;
        if (x < 0) break;
      }
      return x;
    }
    case "hostSpam":
      for (let i = 0; i < 1100; i++) host.storage.get("k1");
      return "done";
    case "oom": {
      const a = new Uint8Array(300 * 1024 * 1024);
      a[0] = 1;
      return a.length;
    }
    case "fetchOk":
      return fetch("https://example.com/").then(async (res) => {
        const text = await res.text();
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        return {
          status: res.status,
          ok: res.ok,
          textLen: text.length,
          byteLen: bytes.length,
          hasDoctype: text.indexOf("Example Domain") !== -1,
          ct: res.headers.get("content-type"),
          ctUpper: res.headers.get("Content-Type"),
          missing: res.headers.get("x-no-such-header"),
        };
      });
    case "fetchBlocked":
      return fetch("https://notallowed.example/").then(
        () => "unexpected success",
        (e) => "rejected: " + e.message
      );
    case "fetchHttp":
      return fetch("http://example.com/").then(
        () => "unexpected success",
        (e) => "rejected: " + e.message
      );
    default: {
      const q = arg && arg.query ? String(arg.query) : "";
      return { tracks: [{ id: "t1", name: "smoke " + q }], more: false };
    }
  }
}

export async function signIn() {
  host.signInPrompt({ qr: "https://example.com/qr.png", text: "scan me" });
  return { id: "u1", name: "tester" };
}
