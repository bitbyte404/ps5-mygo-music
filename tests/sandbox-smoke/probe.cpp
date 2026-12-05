// Probe the sandbox host object surface via eval_for_test.
#include <cstdio>
#include <string>
#include "network.hpp"
#include "plugin_sandbox.hpp"

int main(int argc, char** argv) {
  plugin_sandbox::set_log_fn([](const char* line) { std::fprintf(stderr, "[sandbox] %s\n", line); });
  plugin_sandbox::Config config;
  config.id = "test-plugin";
  config.plugin_dir = argv[1];
  config.data_dir = "/tmp/probe-data";
  config.settings_json = "{\"platform\":\"concept\"}";
  config.language = "zh-CN";
  config.allowed_hosts = {"example.com"};
  std::string error;
  plugin_sandbox::Sandbox* sb = plugin_sandbox::create(config, error);
  if (!sb) { std::fprintf(stderr, "create failed: %s\n", error.c_str()); return 1; }
  const char* probes[] = {
    "typeof host",
    "Object.keys(host).join(',')",
    "host.platform",
    "typeof host.storage",
    "Object.keys(host.storage || {}).join(',')",
    "typeof host.crypto",
    "typeof host.crypto.md5",
    "host.crypto.md5('abc')",
    "typeof host.setting",
    "host.setting('platform')",
    "typeof host.t",
    "host.t('hello')",
    "typeof host.language",
    "host.language()",
    "Object.isFrozen(host)",
    "Object.isFrozen(host.storage)",
    "typeof host.signInPrompt",
    "host.name",
    "String(host)",
    "host.length",
    "host === globalThis.host",
    "typeof fetch",
    "typeof setTimeout",
    "typeof console",
    "typeof TextDecoder",
    "typeof performance",
    "typeof performance.now",
    "performance.now()",
    "typeof Date",
    "typeof Date.now",
    "Date.now()",
    "typeof console.log",
  };
  for (const char* probe : probes) {
    std::fprintf(stderr, "%s => %s\n", probe,
                 plugin_sandbox::eval_for_test(sb, probe).c_str());
  }
  plugin_sandbox::destroy(sb);
  return 0;
}
