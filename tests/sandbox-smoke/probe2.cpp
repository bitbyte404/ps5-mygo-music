// Probe the fetchOk path: run search/fetchOk through the real call protocol
// and print code/message/result, plus a shape check on the Response object.
#include <chrono>
#include <cstdio>
#include <string>
#include <thread>
#include "network.hpp"
#include "plugin_sandbox.hpp"

static bool pump_until_settled(plugin_sandbox::Sandbox* sb, std::uint32_t id,
                               int timeout_ms, std::string& result,
                               std::string& code, std::string& message) {
  const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeout_ms);
  while (std::chrono::steady_clock::now() < deadline) {
    plugin_sandbox::pump_all();
    plugin_sandbox::CallState state = plugin_sandbox::call_poll(sb, id, result, code, message);
    if (state != plugin_sandbox::CallState::kPending) return state == plugin_sandbox::CallState::kDone;
    std::this_thread::sleep_for(std::chrono::milliseconds(5));
  }
  return false;
}

int main(int argc, char** argv) {
  plugin_sandbox::set_log_fn([](const char* line) { std::fprintf(stderr, "[sandbox] %s\n", line); });
  if (!network::start()) { std::fprintf(stderr, "network::start failed\n"); return 1; }
  plugin_sandbox::Config config;
  config.id = "test-plugin";
  config.plugin_dir = argv[1];
  config.data_dir = "/tmp/probe2-data";
  config.settings_json = "{\"platform\":\"concept\"}";
  config.language = "zh-CN";
  config.allowed_hosts = {"example.com"};
  std::string error;
  plugin_sandbox::Sandbox* sb = plugin_sandbox::create(config, error);
  if (!sb) { std::fprintf(stderr, "create failed: %s\n", error.c_str()); return 1; }
  // Shape check: stash the Response shape (or the rejection) on globalThis,
  // pump in a loop until it settles, then read it.
  std::fprintf(stderr, "shape => %s\n",
               plugin_sandbox::eval_for_test(
                   sb, "fetch('https://example.com/').then(r => { globalThis.__shape = JSON.stringify([typeof r, typeof r.text, typeof r.arrayBuffer, typeof r.json, typeof r.headers, typeof r.headers.get, r.status, r.ok]); }, e => { globalThis.__shape = 'REJECTED: ' + (e && e.message); })")
                   .c_str());
  for (int i = 0; i < 150; ++i) {
    plugin_sandbox::pump_all();
    std::this_thread::sleep_for(std::chrono::milliseconds(100));
    const std::string shape = plugin_sandbox::eval_for_test(sb, "globalThis.__shape || ''");
    if (!shape.empty() && shape != "\"\"") break;
  }
  std::fprintf(stderr, "shape2 => %s\n",
               plugin_sandbox::eval_for_test(sb, "globalThis.__shape || 'no shape stored'").c_str());
  // Real call path: search/fetchOk.
  std::string result, code, message;
  std::uint32_t id = plugin_sandbox::call_start(sb, "search", "{\"scenario\":\"fetchOk\"}", false, error);
  if (!id) { std::fprintf(stderr, "call_start failed: %s\n", error.c_str()); return 1; }
  const bool ok = pump_until_settled(sb, id, 30000, result, code, message);
  std::fprintf(stderr, "fetchOk ok=%d code=[%s] message=[%s] result=[%s]\n", (int)ok, code.c_str(), message.c_str(), result.c_str());
  plugin_sandbox::destroy(sb);
  network::stop();
  return 0;
}
