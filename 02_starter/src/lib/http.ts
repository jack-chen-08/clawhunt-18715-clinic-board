import { RuleError } from "../domain/types";

export function jsonError(error: unknown): Response {
  if (error instanceof RuleError) {
    return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
  }
  const message = error instanceof Error ? error.message : String(error);
  console.error("[api] 未预期错误:", message);
  return Response.json({ error: { code: "INTERNAL", message: "服务器内部错误" } }, { status: 500 });
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (body && typeof body === "object") return body as Record<string, unknown>;
  } catch {
    /* 落到下面统一报参数不合法 */
  }
  throw new RuleError("VALIDATION", "请求体必须是 JSON 对象", 400);
}
