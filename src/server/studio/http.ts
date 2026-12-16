import "server-only";
import { NextResponse } from "next/server";
import { ConflictError } from "./repo";
import { studio } from "./index";

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
export const fail = (message: string, status = 400) => json({ error: message }, status);

type Ctx<P> = { params: Promise<P> };

/** Wrap a route: starts the studio services and turns thrown errors into JSON responses. */
export function handle<P = Record<string, string>>(fn: (req: Request, params: P) => Promise<Response> | Response) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      studio();
      return await fn(req, (await ctx?.params) ?? ({} as P));
    } catch (e) {
      if (e instanceof ConflictError) return fail(e.message, 409);
      const msg = e instanceof Error ? e.message : String(e);
      const status = /not found/i.test(msg) ? 404 : 400;
      if (status === 400) console.error("[studio]", msg);
      return fail(msg, status);
    }
  };
}

export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new Error("Expected a JSON body");
  }
}
