import { neonAuth } from "../../../../lib/neon-auth";

type Context = { params: Promise<{ path: string[] }> };

function unavailable() {
  return Response.json({ error: "Sign-in is unavailable." }, { status: 503 });
}

export function GET(request: Request, context: Context) {
  const auth = neonAuth();
  return auth ? auth.handler().GET(request, context) : unavailable();
}

export function POST(request: Request, context: Context) {
  const auth = neonAuth();
  return auth ? auth.handler().POST(request, context) : unavailable();
}
