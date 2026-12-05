// Generic single-call probe driver for the plugin sandbox.
//
// Usage: probe-kugou <plugin-dir> <method> <params-json> [timeout-s] [scratch-dir]
//   method "compile-check" runs compile_check only and prints the export list.
//   Otherwise: create sandbox -> call_start -> poll until settled -> one summary line.
//   stdout: one line per call: method, elapsed ms, settled result JSON
//   (truncated to ~500 chars), code, message.
//   stderr: sandbox log lines ([sandbox] ...) incl. plugin console.log output.
//
// Config: id="kugou-lite", settings {"platform":"","autoVip":""},
// language="zh-CN", allowed_hosts = the 9 domains from kugou-lite plugin.json.
// The plugin dir is opened read-only; all writes go to <scratch-dir>/data
// (storage.json / settings.json), so repeated invocations share plugin state
// (e.g. dfid) through the same scratch dir.
#include <chrono>
#include <cstdio>
#include <csignal>
#include <cstdlib>
#include <cstring>
#include <string>
#include <thread>
#include <vector>
#include <execinfo.h>
#include <unistd.h>

#include "network.hpp"
#include "plugin_sandbox.hpp"

static void crash_handler(int sig) {
  void* frames[64];
  int n = backtrace(frames, 64);
  backtrace_symbols_fd(frames, n, 2);
  _exit(128 + sig);
}

static std::string truncate(const std::string& s, std::size_t n) {
  if (s.size() <= n) return s;
  return s.substr(0, n) + "...[truncated, total " + std::to_string(s.size()) + " chars]";
}

static std::string quote_json(const std::string& s) {
  std::string out = "\"";
  for (char c : s) {
    if (c == '"' || c == '\\') { out += '\\'; out += c; }
    else if (c == '\n') out += "\\n";
    else if (c == '\r') out += "\\r";
    else if (c == '\t') out += "\\t";
    else out += c;
  }
  out += '"';
  return out;
}

int main(int argc, char** argv) {
  std::signal(SIGSEGV, crash_handler);
  std::signal(SIGABRT, crash_handler);
  plugin_sandbox::set_log_fn([](const char* line) { std::fprintf(stderr, "[sandbox] %s\n", line); });
  if (argc < 4) {
    std::fprintf(stderr,
        "usage: %s <plugin-dir> <method> <params-json> [timeout-s] [scratch-dir]\n"
        "  method \"compile-check\" prints the export list only.\n",
        argv[0]);
    return 2;
  }
  const std::string plugin_dir = argv[1];
  const std::string method = argv[2];
  const std::string params = argv[3];
  const int timeout_s = argc >= 5 ? std::atoi(argv[4]) : 60;
  const std::string scratch =
      argc >= 6 ? argv[5] : "/home/hatch/workspace/work/ps5-mygo/tests/sandbox-smoke/scratch-kugou";
  const std::string data_dir = scratch + "/data";

  plugin_sandbox::Config config;
  config.id = "kugou-lite";
  config.plugin_dir = plugin_dir;
  config.data_dir = data_dir;
  config.settings_json = "{\"platform\":\"\",\"autoVip\":\"\"}";
  config.language = "zh-CN";
  config.allowed_hosts = {
      "gateway.kugou.com", "openapi.kugou.com", "login-user.kugou.com",
      "lyrics.kugou.com", "krcs.kugou.com", "kugouvip.kugou.com",
      "userservice.kugou.com", "mcloudservice.kugou.com", "listenservice.kugou.com"};

  if (method == "compile-check") {
    std::vector<std::string> found;
    std::string error;
    const auto t0 = std::chrono::steady_clock::now();
    const bool ok = plugin_sandbox::compile_check(config, found, error);
    const long ms = std::chrono::duration_cast<std::chrono::milliseconds>(
                        std::chrono::steady_clock::now() - t0).count();
    std::printf("compile-check ok=%s exports=%zu elapsed_ms=%ld\n", ok ? "true" : "false",
                found.size(), ms);
    for (const auto& e : found) std::printf("  export: %s\n", e.c_str());
    if (!ok) std::printf("  error: %s\n", error.c_str());
    return ok ? 0 : 1;
  }

  if (!network::start()) {
    std::fprintf(stderr, "warning: network::start() failed; fetch calls will fail\n");
  }

  if (method == "eval") {
    // method "eval": params is JS source evaluated in the sandbox context
    // (diagnostics only, via eval_for_test). Prints the JSON-encoded result.
    std::string error;
    plugin_sandbox::Sandbox* sb = plugin_sandbox::create(config, error);
    if (!sb) {
      std::printf("eval create-failed: %s\n", error.c_str());
      network::stop();
      return 1;
    }
    std::printf("eval %s => %s\n", params.c_str(),
                plugin_sandbox::eval_for_test(sb, params.c_str()).c_str());
    plugin_sandbox::destroy(sb);
    network::stop();
    return 0;
  }

  std::string error;
  const auto t0 = std::chrono::steady_clock::now();
  plugin_sandbox::Sandbox* sb = plugin_sandbox::create(config, error);
  if (!sb) {
    std::printf("method=%s elapsed_ms=0 state=create-failed code= result= message=%s\n",
                method.c_str(), error.c_str());
    network::stop();
    return 1;
  }
  // signIn gets the sandbox's 5-minute timeout (its own poll loop runs 4 min);
  // every other export uses the default 30 s. Previously this hardcoded
  // false, so signIn died at 30 s before the user could scan (2026-12-05).
  const std::uint32_t id = plugin_sandbox::call_start(
      sb, method.c_str(), params, method == "signIn", error);
  if (!id) {
    std::printf("method=%s elapsed_ms=0 state=call_start-failed code= result= message=%s\n",
                method.c_str(), error.c_str());
    plugin_sandbox::destroy(sb);
    network::stop();
    return 1;
  }
  std::string result, code, message;
  plugin_sandbox::CallState state = plugin_sandbox::CallState::kPending;
  const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(timeout_s);
  bool timed_out = false;
  for (;;) {
    plugin_sandbox::pump_all();
    state = plugin_sandbox::call_poll(sb, id, result, code, message);
    {
      // signIn hands its QR URL to the host via host.signInPrompt; surface
      // it on stdout the moment it arrives (the QR is only valid 4 min).
      std::string qr, prompt_text;
      if (plugin_sandbox::take_sign_in_prompt(sb, qr, prompt_text)) {
        std::printf("[SIGNIN-QR] %s\n", qr.c_str());
        std::fflush(stdout);
      }
    }
    if (state != plugin_sandbox::CallState::kPending) break;
    if (std::chrono::steady_clock::now() > deadline) { timed_out = true; break; }
    std::this_thread::sleep_for(std::chrono::milliseconds(2));
  }
  const long ms = std::chrono::duration_cast<std::chrono::milliseconds>(
                      std::chrono::steady_clock::now() - t0).count();
  const char* state_s = timed_out ? "timeout"
                        : state == plugin_sandbox::CallState::kDone ? "done" : "failed";
  std::printf("method=%s elapsed_ms=%ld state=%s code=%s message=%s result=%s\n",
              method.c_str(), ms, state_s, code.c_str(), message.c_str(),
              truncate(result, 500).c_str());
  std::fflush(stdout);
  // Full (untruncated) result for chaining: <scratch>/last-result.json
  // contains {"state":..,"code":..,"message":..,"result": <raw JSON or null>}.
  {
    const std::string path = scratch + "/last-result.json";
    FILE* f = std::fopen(path.c_str(), "w");
    if (f) {
      std::fprintf(f, "{\"state\":\"%s\",\"code\":%s,\"message\":%s,\"result\":%s}\n", state_s,
                   quote_json(code).c_str(), quote_json(message).c_str(),
                   result.empty() ? "null" : result.c_str());
      std::fclose(f);
    }
  }
  plugin_sandbox::destroy(sb);
  network::stop();
  return 0;
}
