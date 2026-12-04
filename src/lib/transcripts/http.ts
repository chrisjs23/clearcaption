export function apiError(status: number, error: string) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function accessError(status: 401 | 403 | 503) {
  if (status === 401) return apiError(status, "Please sign in to continue.");
  if (status === 403) return apiError(status, "You do not have access to this resource.");
  return apiError(status, "Account access is temporarily unavailable.");
}

export function sameOrigin(request: Request) {
  const url = new URL(request.url);
  // Next can construct request.url from its listening address. The Host header
  // identifies the origin actually addressed by the browser on localhost.
  const host = request.headers.get("host") ?? url.host;
  return request.headers.get("origin") === `${url.protocol}//${host}`;
}

export async function jsonObject(request: Request, maxBytes: number) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return apiError(415, "Send JSON with application/json.");
  }
  if (Number(request.headers.get("content-length")) > maxBytes) {
    return apiError(413, "The request is too large.");
  }

  const reader = request.body?.getReader();
  if (!reader) return apiError(400, "A JSON object is required.");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let json = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return apiError(413, "The request is too large.");
      }
      json += decoder.decode(chunk.value, { stream: true });
    }
    const value: unknown = JSON.parse(json + decoder.decode());
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch {
    return apiError(400, "Send a valid UTF-8 JSON object.");
  } finally {
    reader.releaseLock();
  }
  return apiError(400, "A JSON object is required.");
}

export function hasOnly(body: Record<string, unknown>, allowed: string[]) {
  return Object.keys(body).every(key => allowed.includes(key));
}
