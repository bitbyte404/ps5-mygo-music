// Bisect the JS_FreeRuntime gc_obj_list assertion.
// Usage: repro2 <mode>
//   mode 0: raw ctx, no intrinsics
//   mode 1: raw ctx + BaseObjects
//   mode 2: raw ctx + all sandbox intrinsics
//   mode 3: JS_NewContext (full), no extra intrinsics
//   mode 4: raw ctx + all intrinsics + eval that throws
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include "quickjs.h"
#include "js_heap.hpp"

int main(int argc, char** argv) {
  const int mode = argc > 1 ? std::atoi(argv[1]) : 0;
  JSRuntime* rt = JS_NewRuntime2(js_heap_functions(), nullptr);
  JSContext* ctx = nullptr;
  if (mode == 3) {
    ctx = JS_NewContext(rt);
  } else {
    ctx = JS_NewContextRaw(rt);
  }
  if (mode >= 1) {
    JS_AddIntrinsicBaseObjects(ctx);
    if (mode >= 2) {
      JS_AddIntrinsicRegExp(ctx);
      JS_AddIntrinsicJSON(ctx);
      JS_AddIntrinsicMapSet(ctx);
      JS_AddIntrinsicPromise(ctx);
      JS_AddIntrinsicTypedArrays(ctx);
      JS_AddIntrinsicBigInt(ctx);
    }
  }
  if (mode == 4) {
    JSValue v = JS_Eval(ctx, "1+1", 3, "<t>", JS_EVAL_TYPE_GLOBAL);
    std::fprintf(stderr, "[repro2] eval exception? %d\n", JS_IsException(v));
    if (JS_IsException(v)) {
      JSValue ex = JS_GetException(ctx);
      JS_FreeValue(ctx, ex);
    } else {
      JS_FreeValue(ctx, v);
    }
  }
  std::fprintf(stderr, "[repro2] mode %d freeing context\n", mode);
  JS_FreeContext(ctx);
  std::fprintf(stderr, "[repro2] mode %d freeing runtime\n", mode);
  JS_FreeRuntime(rt);
  std::fprintf(stderr, "[repro2] mode %d survived\n", mode);
  return 0;
}
