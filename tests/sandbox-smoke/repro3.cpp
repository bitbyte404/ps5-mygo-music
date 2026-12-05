// Bisect which intrinsic leaves GC objects behind at JS_FreeRuntime.
// Usage: repro3 <bits>  bit0=RegExp bit1=JSON bit2=MapSet bit3=Promise
//        bit4=TypedArrays bit5=BigInt bit6=Date bit7=Eval
#include <cstdio>
#include <cstdlib>
#include "quickjs.h"
#include "js_heap.hpp"

int main(int argc, char** argv) {
  const int bits = argc > 1 ? std::atoi(argv[1]) : 0;
  const int use_default_alloc = argc > 2 ? std::atoi(argv[2]) : 0;
  std::fprintf(stderr, "[repro3] bits=%d alloc=%s\n", bits,
               use_default_alloc ? "default" : "js_heap");
  JSRuntime* rt = use_default_alloc
                      ? JS_NewRuntime()
                      : JS_NewRuntime2(js_heap_functions(), nullptr);
  JSContext* ctx = JS_NewContextRaw(rt);
  JS_AddIntrinsicBaseObjects(ctx);
  if (bits & 1) JS_AddIntrinsicRegExp(ctx);
  if (bits & 2) JS_AddIntrinsicJSON(ctx);
  if (bits & 4) JS_AddIntrinsicMapSet(ctx);
  if (bits & 8) JS_AddIntrinsicPromise(ctx);
  if (bits & 16) JS_AddIntrinsicTypedArrays(ctx);
  if (bits & 32) JS_AddIntrinsicBigInt(ctx);
  if (bits & 64) JS_AddIntrinsicDate(ctx);
  if (bits & 128) JS_AddIntrinsicEval(ctx);
  JS_SetDumpFlags(rt, JS_DUMP_LEAKS);
  std::fprintf(stderr, "[repro3] freeing context\n");
  JS_FreeContext(ctx);
  std::fprintf(stderr, "[repro3] freeing runtime\n");
  JS_FreeRuntime(rt);
  std::fprintf(stderr, "[repro3] bits=%d survived\n", bits);
  return 0;
}
