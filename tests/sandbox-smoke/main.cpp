// Desktop smoke-test harness for the plugin sandbox (plugin_sandbox.cpp).
//
// Builds against the same QuickJS sources the PS5 build uses, plus the real
// network service (desktop platform layer), and drives the sandbox through
// its public C++ API. No React, no SDL, no PS5 needed.
//
// Usage: sandbox-smoke <test-plugin-dir> <scratch-dir>
// Exit code 0 when every check passes; prints one PASS/FAIL line per check.
#include <chrono>
#include <cstdio>
#include <csignal>
#include <cstdlib>
#include <cstring>
#include <execinfo.h>
#include <unistd.h>

static void crash_handler(int sig) {
  void* frames[64];
  int n = backtrace(frames, 64);
  backtrace_symbols_fd(frames, n, 2);
  _exit(128 + sig);
}
#include <string>
#include <thread>
#include <vector>
#include <sys/stat.h>

#include "network.hpp"
#include "plugin_sandbox.hpp"

namespace {

int g_passed = 0, g_failed = 0, g_skipped = 0;
std::string g_plugin_dir, g_scratch;

void check(bool ok, const std::string& name, const std::string& detail = "") {
  if (ok) {
    ++g_passed;
    std::printf("PASS %s\n", name.c_str());
  } else {
    ++g_failed;
    std::printf("FAIL %s%s\n", name.c_str(), detail.empty() ? "" : (" -- " + detail).c_str());
  }
}

void skip(const std::string& name, const std::string& reason) {
  ++g_skipped;
  std::printf("SKIP %s (%s)\n", name.c_str(), reason.c_str());
}

bool contains(const std::string& text, const std::string& needle) {
  return text.find(needle) != std::string::npos;
}

// Pumps until the call settles or `timeout_ms` passes. Returns true when the
// call finished (done or failed); fills result/error.
bool wait_for_call(plugin_sandbox::Sandbox* sb, std::uint32_t id, int timeout_ms,
                   std::string& result, std::string& code, std::string& message) {
  const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeout_ms);
  for (;;) {
    plugin_sandbox::pump_all();
    const auto state = plugin_sandbox::call_poll(sb, id, result, code, message);
    if (state != plugin_sandbox::CallState::kPending) return true;
    if (std::chrono::steady_clock::now() > deadline) return false;
    std::this_thread::sleep_for(std::chrono::milliseconds(2));
  }
}

bool call_ok(plugin_sandbox::Sandbox* sb, const char* method, const std::string& params,
             bool sign_in, int timeout_ms, std::string& result) {
  std::string error;
  const std::uint32_t id = plugin_sandbox::call_start(sb, method, params, sign_in, error);
  if (!id) {
    result = "call_start failed: " + error;
    return false;
  }
  std::string code, message;
  if (!wait_for_call(sb, id, timeout_ms, result, code, message)) {
    result = "call timed out in harness";
    return false;
  }
  if (!code.empty() || !message.empty() || result.empty()) {
    // A failed call reports through code/message; result stays empty.
    if (code.empty() && message.empty()) return true;
    result = code + ": " + message;
    return false;
  }
  return true;
}

bool call_fails(plugin_sandbox::Sandbox* sb, const char* method, const std::string& params,
                int timeout_ms, std::string& code, std::string& message) {
  std::string error;
  const std::uint32_t id = plugin_sandbox::call_start(sb, method, params, false, error);
  if (!id) {
    code = "";
    message = "call_start failed: " + error;
    return false;
  }
  std::string result;
  if (!wait_for_call(sb, id, timeout_ms, result, code, message)) return false;
  return true;  // settled (caller checks code/message)
}

plugin_sandbox::Config base_config(const std::string& plugin_dir, const std::string& data_dir) {
  plugin_sandbox::Config config;
  config.id = "test-plugin";
  config.plugin_dir = plugin_dir;
  config.data_dir = data_dir;
  config.settings_json = "{\"platform\":\"concept\"}";
  config.language = "zh-CN";
  config.allowed_hosts = {"example.com"};
  return config;
}

mode_t path_mode(const std::string& path) {
  struct stat st {};
  if (::stat(path.c_str(), &st) != 0) return static_cast<mode_t>(-1);
  return st.st_mode & 0777;
}

}  // namespace

int main(int argc, char** argv) {
  std::signal(SIGSEGV, crash_handler);
  std::signal(SIGABRT, crash_handler);
  if (argc < 3) {
    std::fprintf(stderr, "usage: %s <test-plugin-dir> <scratch-dir>\n", argv[0]);
    return 2;
  }
  g_plugin_dir = argv[1];
  g_scratch = argv[2];
  plugin_sandbox::set_log_fn([](const char* line) { std::fprintf(stderr, "[sandbox] %s\n", line); });

  const bool net_ok = network::start();
  if (!net_ok) std::fprintf(stderr, "warning: network::start() failed; fetch tests will fail\n");

  // --- 1. compile checks (no code executed) -------------------------------
  {
    std::vector<std::string> found_exports;
    std::string error;
    const bool ok = plugin_sandbox::compile_check(base_config(g_plugin_dir, g_scratch + "/data"), found_exports, error);
    check(ok, "compile_check(test-plugin)", error);
    bool has_search = false, has_stream = false, has_sign_in = false, has_ping = false;
    for (const std::string& name : found_exports) {
      if (name == "search") has_search = true;
      if (name == "stream") has_stream = true;
      if (name == "signIn") has_sign_in = true;
      if (name == "ping") has_ping = true;
    }
    check(has_search && has_stream && has_sign_in, "compile_check exports include search/stream/signIn");
    check(!has_ping, "compile_check exports exclude non-standard ping");
  }
  {
    std::vector<std::string> found_exports;
    std::string error;
    plugin_sandbox::Config bad = base_config(g_plugin_dir + "/../bad-escape", g_scratch + "/bad1");
    bad.id = "bad-escape";
    check(!plugin_sandbox::compile_check(bad, found_exports, error),
          "compile_check rejects import escaping the plugin dir", error);
  }
  {
    std::vector<std::string> found_exports;
    std::string error;
    plugin_sandbox::Config bad = base_config(g_plugin_dir + "/../bad-bare", g_scratch + "/bad2");
    bad.id = "bad-bare";
    check(!plugin_sandbox::compile_check(bad, found_exports, error),
          "compile_check rejects bare specifiers", error);
  }
  {
    std::vector<std::string> found_exports;
    std::string error;
    plugin_sandbox::Config bad = base_config(g_plugin_dir + "/../bad-syntax", g_scratch + "/bad3");
    bad.id = "bad-syntax";
    check(!plugin_sandbox::compile_check(bad, found_exports, error),
          "compile_check rejects syntax errors", error);
  }

  // --- 2. create + can() ---------------------------------------------------
  std::string error;
  plugin_sandbox::Sandbox* sb =
      plugin_sandbox::create(base_config(g_plugin_dir, g_scratch + "/data"), error);
  check(sb != nullptr, "create(test-plugin)", error);
  if (!sb) {
    // Stop the network service before exiting: its worker threads outlive
    // main otherwise, and the global Service destructor then hangs at exit.
    network::stop();
    std::printf("RESULT %d passed, %d failed, %d skipped\n", g_passed, g_failed, g_skipped);
    return 1;
  }
  check(plugin_sandbox::can(sb, "search"), "can(search)");
  check(plugin_sandbox::can(sb, "stream"), "can(stream) via re-export alias");
  check(!plugin_sandbox::can(sb, "savedAlbums"), "can(savedAlbums) is false");
  check(!plugin_sandbox::can(sb, "nope"), "can(nope) is false");
  {
    std::string start_error;
    check(plugin_sandbox::call_start(sb, "savedAlbums", "", false, start_error) == 0 &&
              start_error == "unsupported",
          "call_start(unsupported) refuses without starting", start_error);
  }

  // --- 3. §8.2 smoke script in the sandbox context ------------------------
  check(plugin_sandbox::eval_for_test(sb, "typeof BigInt === \"function\"") == "true",
        "smoke: typeof BigInt");
  check(plugin_sandbox::eval_for_test(sb, "10n ** 2n === 100n") == "true",
        "smoke: 10n ** 2n === 100n");
  check(plugin_sandbox::eval_for_test(sb, "new Uint8Array([1, 2, 3]).length === 3") == "true",
        "smoke: Uint8Array length");
  check(plugin_sandbox::eval_for_test(sb, "new Uint8Array(8) instanceof Uint8Array") == "true",
        "smoke: Uint8Array instanceof");
  check(plugin_sandbox::eval_for_test(
            sb, "typeof ArrayBuffer === \"function\" && new ArrayBuffer(16).byteLength === 16") == "true",
        "smoke: ArrayBuffer byteLength");
  check(plugin_sandbox::eval_for_test(
            sb, "new TextDecoder().decode(new Uint8Array([104, 105])) === \"hi\"") == "true",
        "smoke: TextDecoder shim");
  check(plugin_sandbox::eval_for_test(sb, "atob(\"aGk=\") === \"hi\"") == "true",
        "smoke: atob shim");
  check(plugin_sandbox::eval_for_test(
            sb, "BigInt(\"0x\" + \"d41d8cd98f00b204e9800998ecf8427e\").toString().length > 30") == "true",
        "smoke: BigInt(\"0x\" + md5hex) magnitude");

  // --- 4. isolation surface ------------------------------------------------
  check(plugin_sandbox::eval_for_test(sb, "typeof globalThis.__ps5ReactNative") == "\"undefined\"",
        "isolation: no __ps5ReactNative");
  check(plugin_sandbox::eval_for_test(sb, "typeof eval") == "\"undefined\"",
        "isolation: no JS eval()");
  check(plugin_sandbox::eval_for_test(sb, "typeof Proxy") == "\"undefined\"",
        "isolation: no Proxy");
  check(plugin_sandbox::eval_for_test(sb, "typeof host.spawn") == "\"undefined\"",
        "isolation: no host.spawn");
  check(plugin_sandbox::eval_for_test(sb, "typeof host.openURL") == "\"undefined\"",
        "isolation: no host.openURL");
  check(plugin_sandbox::eval_for_test(sb, "typeof host.dir") == "\"undefined\"",
        "isolation: no host.dir");
  check(plugin_sandbox::eval_for_test(sb, "Object.isFrozen(host)") == "true",
        "isolation: host is frozen");
  check(plugin_sandbox::eval_for_test(sb, "Object.isFrozen(host.storage)") == "true",
        "isolation: host.storage is frozen");

  // --- 5. calls ------------------------------------------------------------
  {
    std::string result;
    check(call_ok(sb, "search", "{\"scenario\":\"ping\",\"x\":1}", false, 10000, result) &&
              contains(result, "\"pong\":true") && contains(result, "\"platform\":\"ps5\""),
          "call search/ping", result);
  }
  {
    std::string result;
    check(call_ok(sb, "search", "{\"scenario\":\"topLevel\"}", false, 10000, result) &&
              result == "\"ready\"",
          "call search/topLevel (top-level await settled)", result);
  }
  {
    std::string result;
    check(call_ok(sb, "search", "{\"scenario\":\"bigCalc\"}", false, 10000, result) &&
              contains(result, "\"md5\":\"900150983cd24fb0d6963f7d28e17f72\"") &&
              contains(result, "\"bufLen\":3") && contains(result, "\"abLen\":16") &&
              contains(result, "\"pow\":\"100\"") &&
              contains(result, "\"helper\":\"helper:x\""),
          "call search/bigCalc (md5/BigInt/Uint8Array/ArrayBuffer/import)", result);
  }
  {
    std::string result;
    check(call_ok(sb, "search", "{\"scenario\":\"storage\"}", false, 10000, result) &&
              contains(result, "\"n\":42") && contains(result, "\"missing\":true") &&
              contains(result, "\"tmpGone\":true") &&
              contains(result, "\"setting\":\"concept\"") &&
              contains(result, "\"unknownSetting\":\"\"") &&
              contains(result, "\"t\":\"\xe4\xbd\xa0\xe5\xa5\xbd\"") &&
              contains(result, "\"lang\":\"zh-CN\""),
          "call search/storage (storage/settings/t/language)", result);
  }
  {
    std::string result;
    check(call_ok(sb, "search", "{\"scenario\":\"shim\"}", false, 10000, result) &&
              contains(result, "\"back\":\"h\xc3\xa9llo\xe2\x86\x92\"") &&
              contains(result, "\"b64\":\"aGk=\"") && contains(result, "\"plain\":\"hi\"") &&
              contains(result, "\"nowOk\":true") && contains(result, "\"perfOk\":true") &&
              contains(result, "\"urlMissing\":true") &&
              contains(result, "\"proxyMissing\":true") &&
              contains(result, "\"evalMissing\":true") &&
              contains(result, "\"hostFrozen\":true") &&
              contains(result, "\"noSpawn\":true") &&
              contains(result, "\"noOpenURL\":true") &&
              contains(result, "\"noAes\":true") && contains(result, "\"noDir\":true") &&
              contains(result, "\"noReactNative\":true"),
          "call search/shim", result);
  }
  {
    std::string result;
    check(call_ok(sb, "signIn", "", false, 10000, result), "call signIn", result);
    std::string qr, text;
    check(plugin_sandbox::take_sign_in_prompt(sb, qr, text) &&
              qr == "https://example.com/qr.png" && text == "scan me",
          "take_sign_in_prompt", qr + " / " + text);
    check(!plugin_sandbox::take_sign_in_prompt(sb, qr, text),
          "take_sign_in_prompt consumed");
  }
  {
    std::string code, message;
    check(call_fails(sb, "search", "{\"scenario\":\"thrower\",\"code\":\"unavailable\"}", 10000, code, message) &&
              code == "unavailable" && message == "boom message",
          "call search/thrower maps code/message", code + "/" + message);
  }
  {
    std::string code, message;
    check(call_fails(sb, "search", "{\"scenario\":\"throwNotFound\"}", 10000, code, message) &&
              code == "not_found" && message == "playlist gone",
          "call search/throwNotFound (unknown code is a plain error)", code + "/" + message);
  }
  {
    std::string result;
    check(call_ok(sb, "search", "{\"scenario\":\"timerTimeout\"}", false, 10000, result) &&
              result == "\"fired\"",
          "search/timerTimeout setTimeout fires", result);
  }
  {
    std::string result;
    check(call_ok(sb, "search", "{\"scenario\":\"timerInterval\"}", false, 10000, result) &&
              contains(result, "\"ticks\":2"),
          "search/timerInterval fires twice then clears", result);
  }
  {
    std::string result;
    check(call_ok(sb, "stream", "", false, 10000, result) &&
              contains(result, "\"type\":\"mp3\""),
          "call stream (re-exported alias from lib.js)", result);
  }

  // --- 6. fetch ------------------------------------------------------------
  if (!net_ok) {
    skip("fetch fetchOk", "network::start() failed");
    skip("fetch fetchBlocked", "network::start() failed");
    skip("fetch fetchHttpBlocked", "network::start() failed");
  } else {
    std::string result;
    check(call_ok(sb, "search", "{\"scenario\":\"fetchBlocked\"}", false, 15000, result) &&
              contains(result, "not allowed by this plugin's network permission"),
          "fetch to unlisted host rejects without network activity", result);
    check(call_ok(sb, "search", "{\"scenario\":\"fetchHttp\"}", false, 15000, result) &&
              contains(result, "only https URLs are allowed"),
          "fetch http:// rejects", result);
    check(call_ok(sb, "search", "{\"scenario\":\"fetchOk\"}", false, 30000, result) &&
              contains(result, "\"status\":200") && contains(result, "\"ok\":true") &&
              contains(result, "\"hasDoctype\":true") &&
              contains(result, "\"ct\":\"text/html"),
          "fetch https://example.com text+arrayBuffer+headers", result);
  }

  // --- 7. storage persistence ----------------------------------------------
  check(path_mode(g_scratch + "/data") == 0700, "data dir is 0700");
  check(path_mode(g_scratch + "/data/storage.json") == 0600, "storage.json is 0600");
  plugin_sandbox::destroy(sb);
  sb = plugin_sandbox::create(base_config(g_plugin_dir, g_scratch + "/data"), error);
  check(sb != nullptr, "recreate after destroy", error);
  if (sb) {
    check(plugin_sandbox::eval_for_test(sb, "JSON.stringify(host.storage.get(\"k1\"))") ==
              "\"{\\\"n\\\":42,\\\"s\\\":\\\"v\\\"}\"",
          "storage survives restart");
  }

  // --- 8. timeout discards the runtime; next call rebuilds -----------------
  {
    plugin_sandbox::Config fast = base_config(g_plugin_dir, g_scratch + "/data");
    fast.call_timeout_ms = 2000;
    plugin_sandbox::Sandbox* sb2 = plugin_sandbox::create(fast, error);
    check(sb2 != nullptr, "create fast-timeout sandbox", error);
    if (sb2) {
      std::string code, message;
      check(call_fails(sb2, "search", "{\"scenario\":\"loopForever\"}", 15000, code, message) && code == "timeout",
            "search/loopForever cut off by interrupt (timeout)", code + "/" + message);
      std::string result;
      check(call_ok(sb2, "search", "{\"scenario\":\"ping\"}", false, 15000, result) &&
                contains(result, "\"pong\":true"),
            "ping works after timeout discard (lazy rebuild)", result);
      plugin_sandbox::destroy(sb2);
    }
  }

  // --- 9. host call budget ---------------------------------------------------
  {
    std::string code, message;
    check(call_fails(sb, "search", "{\"scenario\":\"hostSpam\"}", 15000, code, message) &&
              contains(message, "host call budget exceeded"),
          "search/hostSpam exceeds 1000 host calls per call", code + "/" + message);
    std::string result;
    check(call_ok(sb, "search", "{\"scenario\":\"ping\"}", false, 15000, result) &&
              contains(result, "\"pong\":true"),
          "ping works after budget discard (lazy rebuild)", result);
  }

  // --- 10. OOM discards the runtime -----------------------------------------
  {
    std::string code, message;
    check(call_fails(sb, "search", "{\"scenario\":\"oom\"}", 30000, code, message) && code == "oom",
          "search/oom hits the 256 MiB limit", code + "/" + message);
    std::string result;
    check(call_ok(sb, "search", "{\"scenario\":\"ping\"}", false, 15000, result) &&
              contains(result, "\"pong\":true"),
          "ping works after OOM discard (lazy rebuild)", result);
  }

  // --- 11. fault-disable after repeated rebuilds -----------------------------
  {
    plugin_sandbox::Config fast = base_config(g_plugin_dir, g_scratch + "/data2");
    fast.call_timeout_ms = 1500;
    plugin_sandbox::Sandbox* sb3 = plugin_sandbox::create(fast, error);
    check(sb3 != nullptr, "create fault-test sandbox", error);
    if (sb3) {
      for (int i = 0; i < 4; ++i) {
        std::string code, message;
        call_fails(sb3, "search", "{\"scenario\":\"loopForever\"}", 15000, code, message);
      }
      check(plugin_sandbox::fault_disabled(sb3), "fault-disabled after 4 timeouts in 5 min");
      std::string start_error;
      check(plugin_sandbox::call_start(sb3, "search", "{\"scenario\":\"ping\"}", false, start_error) == 0 &&
                start_error == "disabled",
            "disabled plugin refuses new calls", start_error);
      plugin_sandbox::reset_faults(sb3);
      std::string result;
      check(call_ok(sb3, "search", "{\"scenario\":\"ping\"}", false, 15000, result) &&
                contains(result, "\"pong\":true"),
            "reset_faults re-enables the plugin", result);
      plugin_sandbox::destroy(sb3);
    }
  }

  if (sb) plugin_sandbox::destroy(sb);
  network::stop();
  std::printf("RESULT %d passed, %d failed, %d skipped\n", g_passed, g_failed, g_skipped);
  return g_failed ? 1 : 0;
}
