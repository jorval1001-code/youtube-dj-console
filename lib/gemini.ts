import { GoogleGenAI, ThinkingLevel } from "@google/genai";

export interface TokenUsage {
  calls: number;
  input: number;
  output: number; // includes thinking, which is billed as output
  searches: number; // on YouTube, which allows the whole site 100 a day
  maxSearches?: number; // what this user has left today
}

// The larger model joins in when the fast one is overloaded or slow, which goes on trying meanwhile
const FAST = { model: "gemini-3.5-flash-lite", timeoutMs: 10000, tries: 5 };
const LARGE = { model: "gemini-3.5-flash", timeoutMs: 14000, tries: 2 };

/**
 * Asks Gemini for a JSON answer, for at most `budgetMs`. "High demand" errors usually clear within
 * seconds, so both models are tried again after a growing pause, and the first answer wins.
 * `patience` stretches the time each attempt gets, for long answers.
 */
export async function askGeminiJson(prompt: string, apiKey: string, budgetMs: number, usage: TokenUsage, patience = 1): Promise<any> {
  const ai = new GoogleGenAI({ apiKey });
  const deadline = Date.now() + budgetMs;
  const over = new AbortController(); // there is an answer, or no point in insisting
  let fatal: unknown;
  let busy: unknown;
  let lastError: unknown;
  let callLarge = () => {};
  const largeIsCalled = new Promise<void>((resolve) => (callLarge = resolve));

  const attempt = async (model: string, timeoutMs: number) => {
    const stop = new AbortController();
    const abort = () => stop.abort();
    const timer = setTimeout(abort, timeoutMs);
    over.signal.addEventListener("abort", abort, { once: true });
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }, // simple choices; the larger model defaults to more
        abortSignal: stop.signal,
      },
    }).finally(() => {
      clearTimeout(timer);
      over.signal.removeEventListener("abort", abort);
    });
    const tokens = response.usageMetadata;
    usage.calls += 1;
    usage.input += tokens?.promptTokenCount ?? 0;
    usage.output += (tokens?.candidatesTokenCount ?? 0) + (tokens?.thoughtsTokenCount ?? 0);
    return JSON.parse(response.text || "{}");
  };

  const insist = async ({ model, timeoutMs, tries }: typeof FAST) => {
    for (let i = 0; i < tries && !over.signal.aborted; i++) {
      if (i > 0) {
        const pause = i * 1500;
        if (Date.now() + pause + 2000 > deadline) break; // no time left for a useful attempt
        await new Promise((resolve) => setTimeout(resolve, pause));
        if (over.signal.aborted) break;
      }
      const timeLeft = deadline - Date.now();
      if (timeLeft < 1000) break;
      try {
        return await attempt(model, Math.min(timeoutMs * patience, timeLeft));
      } catch (err: any) {
        if (over.signal.aborted) break;
        console.warn(`Gemini ${model} failed (try ${i + 1}):`, err?.message || err);
        lastError = err;
        if (err?.status) busy = err;
        // A bad key or request won't get better by insisting
        if (err?.status >= 400 && err.status < 500 && err.status !== 429 && err.status !== 404) {
          fatal = err;
          over.abort();
        }
        callLarge();
      }
    }
    throw lastError;
  };

  const slow = setTimeout(() => callLarge(), 7000 * patience);
  try {
    return await Promise.any([insist(FAST), largeIsCalled.then(() => insist(LARGE))]);
  } catch {
    const err: any = fatal ?? busy ?? lastError;
    if (/abort|timeout/i.test(`${err?.name} ${err?.message}`)) {
      throw Object.assign(new Error("La IA tardó demasiado en responder. Intenta de nuevo."), { name: "TimeoutError" });
    }
    throw err;
  } finally {
    clearTimeout(slow);
    over.abort();
    callLarge(); // lets the other line end
  }
}
