import { proxyToBackend } from "@/lib/proxy-backend";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ path: string[] }> };

async function handle(request: Request, context: RouteContext) {
  const { path } = await context.params;
  return proxyToBackend(request, `/uploads/${path.join("/")}`);
}

export const GET = handle;
export const HEAD = handle;
