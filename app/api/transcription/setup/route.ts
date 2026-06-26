import { NextResponse } from "next/server";

import {
  getWhisperSetupStatus,
  startWhisperSetup,
} from "@/lib/whisper-setup";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(getWhisperSetupStatus());
}

export async function POST() {
  return NextResponse.json(startWhisperSetup());
}
