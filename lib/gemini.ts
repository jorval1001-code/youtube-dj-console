import { GoogleGenAI } from "@google/genai";

// Fast model first; the larger one covers for it when it is overloaded or too slow
const MODELS = [
  { model: "gemini-3.5-flash-lite", timeoutMs: 10000 },
  { model: "gemini-3.5-flash", timeoutMs: 14000 },
];
const ROUNDS = 3;

/**
 * Asks Gemini for a JSON answer. "High demand" errors usually clear within seconds, so it goes
 * round the models again, with a growing pause, for as long as `budgetMs` allows.
 */
export async function askGeminiJson(prompt: string, apiKey: string, budgetMs: number): Promise<any> {
  const ai = new GoogleGenAI({ apiKey });
  const deadline = Date.now() + budgetMs;
  let lastError: unknown;

  for (let round = 0; round < ROUNDS; round++) {
    if (round > 0) {
      const pause = round * 1500;
      if (Date.now() + pause + 2000 > deadline) break; // no time left for a useful attempt
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
    for (const { model, timeoutMs } of MODELS) {
      const timeLeft = deadline - Date.now();
      if (timeLeft < 1000) break;
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            abortSignal: AbortSignal.timeout(Math.min(timeoutMs, timeLeft)),
          },
        });
        return JSON.parse(response.text || "{}");
      } catch (err: any) {
        console.warn(`Gemini ${model} failed (round ${round + 1}):`, err?.message || err);
        lastError = err;
        // A bad key or request won't get better by insisting
        if (err?.status >= 400 && err.status < 500 && err.status !== 429 && err.status !== 404) throw err;
      }
    }
  }
  throw lastError;
}
