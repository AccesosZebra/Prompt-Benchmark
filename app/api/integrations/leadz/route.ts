import { NextRequest, NextResponse } from "next/server";

import { getLeadzSettings, updateLeadzSettings } from "@/lib/db/leadz-settings";
import { updateLeadzSchema } from "@/lib/schemas/leadz";
import { handleError } from "@/lib/http";

export const dynamic = "force-dynamic";

/** The key never leaves the server: only its masked form. */
export async function GET() {
  try {
    return NextResponse.json(await getLeadzSettings());
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const input = updateLeadzSchema.parse(await req.json());
    return NextResponse.json(await updateLeadzSettings(input));
  } catch (err) {
    return handleError(err);
  }
}
