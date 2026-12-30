import { runGeminiControl } from "../lib/geminiControl.js";

// Bringing music takes two Gemini calls plus the YouTube search, each with its own timeout and
// fallback — give it explicit headroom over the platform's default.
export const config = { maxDuration: 60 };

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  try {
    const { currentState, prompt } = req.body;
    const keys = { gemini: process.env.GEMINI_API_KEY, youtube: process.env.YOUTUBE_API_KEY };
    const result = await runGeminiControl(currentState, prompt, keys, req.headers["x-vercel-ip-country"]);
    res.status(200).json(result);
  } catch (err: any) {
    console.error("Gemini API Error:", err);
    res.status(500).json({ error: err.message || "Failed to communicate with Gemini" });
  }
}
