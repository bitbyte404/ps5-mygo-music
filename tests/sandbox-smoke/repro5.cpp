// Full evaluation path: module with top-level await, pump jobs, then read
// the namespace's own property names.
#include <cstdio>
#include <cstring>
#include "quickjs.h"
#include "js_heap.hpp"

static JSModuleDef* loader(JSContext* ctx, const char* name, void* opaque) {
  const char* src = "export function helper(x) { return 'helper:' + x; }\n"
                    "export { helper as stream };\n";
  JSValue v = JS_Eval(ctx, src, std::strlen(src), "./lib.js",
                      JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
  if (JS_IsException(v)) return nullptr;
  auto* def = static_cast<JSModuleDef*>(JS_VALUE_GET_PTR(v));
  JS_FreeValue(ctx, v);
  return def;
}

int main() {
  JSRuntime* rt = JS_NewRuntime2(js_heap_functions(), nullptr);
  JSContext* ctx = JS_NewContextRaw(rt);
  JS_AddIntrinsicBaseObjects(ctx);
  JS_AddIntrinsicEval(ctx);
  JS_AddIntrinsicPromise(ctx);
  JS_SetModuleLoaderFunc(rt, nullptr, loader, nullptr);
  const char* src =
      "import { helper } from './lib.js';\n"
      "const topLevel = await Promise.resolve(\"ready\");\n"
      "export function ping() { return helper('x'); }\n"
      "export { stream } from './lib.js';\n";
  JSValue compiled = JS_Eval(ctx, src, std::strlen(src), "./index.js",
                             JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
  std::fprintf(stderr, "[repro5] compile exception=%d\n", JS_IsException(compiled));
  auto* def = static_cast<JSModuleDef*>(JS_VALUE_GET_PTR(compiled));
  JSValue evaluated = JS_EvalFunction(ctx, compiled);
  std::fprintf(stderr, "[repro5] eval exception=%d isPromise=%d state=%d\n",
               JS_IsException(evaluated), JS_IsPromise(evaluated),
               JS_IsPromise(evaluated) ? (int)JS_PromiseState(ctx, evaluated) : -1);
  // Pump pending jobs until the promise settles.
  for (int i = 0; i < 100; ++i) {
    JSContext* pctx = nullptr;
    if (JS_ExecutePendingJob(rt, &pctx) <= 0) break;
    if (JS_PromiseState(ctx, evaluated) != JS_PROMISE_PENDING) break;
  }
  std::fprintf(stderr, "[repro5] after pump state=%d\n", (int)JS_PromiseState(ctx, evaluated));
  JSValue ns = JS_GetModuleNamespace(ctx, def);
  std::fprintf(stderr, "[repro5] ns tag=%d exception=%d\n", JS_VALUE_GET_TAG(ns), JS_IsException(ns));
  JSPropertyEnum* names = nullptr;
  std::uint32_t count = 0;
  int rc = JS_GetOwnPropertyNames(ctx, &names, &count, ns,
                                  JS_GPN_STRING_MASK | JS_GPN_ENUM_ONLY);
  std::fprintf(stderr, "[repro5] GetOwnPropertyNames rc=%d count=%u\n", rc, count);
  if (rc == 0) {
    for (std::uint32_t i = 0; i < count; ++i) {
      JSValue s = JS_AtomToString(ctx, names[i].atom);
      const char* text = JS_ToCString(ctx, s);
      std::fprintf(stderr, "[repro5] export: %s\n", text ? text : "?");
      JS_FreeCString(ctx, text);
      JS_FreeValue(ctx, s);
      JS_FreeAtom(ctx, names[i].atom);
    }
    js_free(ctx, names);
  } else {
    JSValue ex = JS_GetException(ctx);
    const char* msg = JS_ToCString(ctx, ex);
    std::fprintf(stderr, "[repro5] exception: %s\n", msg ? msg : "?");
    JS_FreeValue(ctx, ex);
  }
  JS_FreeValue(ctx, ns);
  JS_FreeValue(ctx, evaluated);
  JS_FreeContext(ctx);
  JS_FreeRuntime(rt);
  std::fprintf(stderr, "[repro5] survived\n");
  return 0;
}
