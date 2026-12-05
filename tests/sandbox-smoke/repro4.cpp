// Does JS_GetModuleNamespace crash on a COMPILE_ONLY module?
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
  JS_SetModuleLoaderFunc(rt, nullptr, loader, nullptr);
  const char* src =
      "import { helper } from './lib.js';\n"
      "export function ping() { return helper('x'); }\n"
      "export { stream } from './lib.js';\n";
  JSValue value = JS_Eval(ctx, src, std::strlen(src), "./index.js",
                          JS_EVAL_TYPE_MODULE | JS_EVAL_FLAG_COMPILE_ONLY);
  std::fprintf(stderr, "[repro4] eval exception=%d tag=%d\n",
               JS_IsException(value), JS_VALUE_GET_TAG(value));
  auto* def = static_cast<JSModuleDef*>(JS_VALUE_GET_PTR(value));
  std::fprintf(stderr, "[repro4] calling JS_GetModuleNamespace\n");
  JSValue ns = JS_GetModuleNamespace(ctx, def);
  std::fprintf(stderr, "[repro4] namespace exception=%d\n", JS_IsException(ns));
  JS_FreeValue(ctx, ns);
  JS_FreeValue(ctx, value);
  JS_FreeContext(ctx);
  JS_FreeRuntime(rt);
  std::fprintf(stderr, "[repro4] survived\n");
  return 0;
}
