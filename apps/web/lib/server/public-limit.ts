const windows = new Map<string, { until: number; count: number }>();
export function rateLimited(request: Request, bucket: string, max: number) {
  const now = Date.now();
  const ip = bucket + ":" + (request.headers.get("x-real-ip") ?? "local");
  const window = windows.get(ip);
  if (!window || window.until <= now) {
    if (windows.size >= 4096) windows.clear();
    windows.set(ip, { until: now + 60000, count: 1 });
  } else if (++window.count > max)
    return Response.json({ error: "Please retry shortly." }, { status: 429 });
}
