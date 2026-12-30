import { GoogleGenAI } from "@google/genai";

// Fast model first; the larger one covers for it when it is overloaded or too slow
const ATTEMPTS = [
  { model: "gemini-3.5-flash-lite", timeoutMs: 10000 },
  { model: "gemini-3.5-flash", timeoutMs: 14000 },
];

/** Asks Gemini for a JSON answer. */
export async function askGeminiJson(prompt: string, apiKey: string): Promise<any> {
  const ai = new GoogleGenAI({ apiKey });
  let lastError: unknown;
  for (const { model, timeoutMs } of ATTEMPTS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: { responseMimeType: "application/json", abortSignal: AbortSignal.timeout(timeoutMs) },
      });
      return JSON.parse(response.text || "{}");
    } catch (err) {
      console.warn(`Gemini ${model} failed:`, err);
      lastError = err;
    }
  }
  throw lastError;
}
