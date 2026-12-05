// Minimal repro: compile_check_impl's exact steps, with markers.
#include <cstdio>
#include <cstring>
#include <string>
#include "quickjs.h"
#include "js_heap.hpp"

static JSModuleDef* loader(JSContext* ctx, const char* name, void* opaque) {
  std::fprintf(stderr, "[repro] loader called for %s\n", name);
  const char* src = "export function helper(x) { return 'helper:' + x; }\n"
                    "export { helper as internalStream };\n";
  JSValue v = JS_Eval(ctx, src, std::strlen(src), "lib.js",
                      JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
  if (JS_IsException(v)) { std::fprintf(stderr, "[repro] lib eval exception\n"); return nullptr; }
  auto* def = static_cast<JSModuleDef*>(JS_VALUE_GET_PTR(v));
  JS_FreeValue(ctx, v);
  std::fprintf(stderr, "[repro] loader returning def %p\n", (void*)def);
  return def;
}

int main() {
  JSRuntime* rt = JS_NewRuntime2(js_heap_functions(), nullptr);
  JSContext* ctx = JS_NewContextRaw(rt);
  JS_AddIntrinsicBaseObjects(ctx);
  JS_AddIntrinsicRegExp(ctx);
  JS_AddIntrinsicJSON(ctx);
  JS_AddIntrinsicMapSet(ctx);
  JS_AddIntrinsicPromise(ctx);
  JS_AddIntrinsicTypedArrays(ctx);
  JS_AddIntrinsicBigInt(ctx);
  JS_SetModuleLoaderFunc(rt, nullptr, loader, nullptr);
  const char* src =
      "import { helper } from './lib.js';\n"
      "export function ping() { return helper('x'); }\n"
      "export async function search() { return 1; }\n";
  std::fprintf(stderr, "[repro] evaluating entry COMPILE_ONLY\n");
  JSValue value = JS_Eval(ctx, src, std::strlen(src), "index.js",
                          JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
  if (JS_IsException(value)) {
    JSValue ex = JS_GetException(ctx);
    const char* msg = JS_ToCString(ctx, ex);
    std::fprintf(stderr, "[repro] entry exception: %s\n", msg ? msg : "?");
    JS_FreeValue(ctx, ex);
    std::fprintf(stderr, "[repro] freeing context after exception\n");
    JS_FreeContext(ctx);
    std::fprintf(stderr, "[repro] freeing runtime after exception\n");
    JS_FreeRuntime(rt);
    std::fprintf(stderr, "[repro] survived FreeRuntime after exception\n");
    return 1;
  }
  std::fprintf(stderr, "[repro] tag=%d (module=%d)\n", JS_VALUE_GET_TAG(value), JS_TAG_MODULE);
  auto* def = static_cast<JSModuleDef*>(JS_VALUE_GET_PTR(value));
  JSValue ns = JS_GetModuleNamespace(ctx, def);
  JS_FreeValue(ctx, value);
  std::fprintf(stderr, "[repro] ns is exception? %d\n", JS_IsException(ns));
  JS_FreeValue(ctx, ns);
  std::fprintf(stderr, "[repro] freeing context\n");
  JS_FreeContext(ctx);
  std::fprintf(stderr, "[repro] freeing runtime\n");
  JS_FreeRuntime(rt);
  std::fprintf(stderr, "[repro] done, no abort\n");
  return 0;
}
