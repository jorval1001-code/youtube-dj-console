import { GoogleGenAI, ThinkingLevel } from "@google/genai";

export interface TokenUsage {
  calls: number;
  input: number;
  output: number; // includes thinking, which is billed as output
  searches: number; // on YouTube, which allows the whole site 100 a day
  maxSearches?: number; // what this user has left today
}

// Fast model first; the larger one covers for it when it is overloaded or too slow
const MODELS = [
  { model: "gemini-3.5-flash-lite", timeoutMs: 10000 },
  { model: "gemini-3.5-flash", timeoutMs: 14000 },
];
const ROUNDS = 3;

/**
 * Asks Gemini for a JSON answer. "High demand" errors usually clear within seconds, so it goes
 * round the models again, with a growing pause, for as long as `budgetMs` allows.
 * `patience` stretches the time each model gets, for long answers.
 */
export async function askGeminiJson(prompt: string, apiKey: string, budgetMs: number, usage: TokenUsage, patience = 1): Promise<any> {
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
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }, // simple choices; the larger model defaults to more
            abortSignal: AbortSignal.timeout(Math.min(timeoutMs * patience, timeLeft)),
          },
        });
        const tokens = response.usageMetadata;
        usage.calls += 1;
        usage.input += tokens?.promptTokenCount ?? 0;
        usage.output += (tokens?.candidatesTokenCount ?? 0) + (tokens?.thoughtsTokenCount ?? 0);
        return JSON.parse(response.text || "{}");
      } catch (err: any) {
        console.warn(`Gemini ${model} failed (round ${round + 1}):`, err?.message || err);
        lastError = err;
        // A bad key or request won't get better by insisting
        if (err?.status >= 400 && err.status < 500 && err.status !== 429 && err.status !== 404) throw err;
      }
    }
  }
  if (/abort|timeout/i.test(`${(lastError as any)?.name} ${(lastError as any)?.message}`)) {
    throw Object.assign(new Error("La IA tardó demasiado en responder. Intenta de nuevo."), { name: "TimeoutError" });
  }
  throw lastError;
}
