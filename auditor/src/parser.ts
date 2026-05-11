import OpenAI from "openai";
import { z } from "zod";

export const IntentSchema = z.object({
  action: z.enum(["swap", "transfer", "stake"]),
  amount_lamports: z.number().int().positive(),
  target_program_id: z.string(),
  reasoning: z.string(),
});

export type StructuredIntent = z.infer<typeof IntentSchema>;

export async function parseIntent(prompt: string): Promise<StructuredIntent> {
  if (!process.env.OPENAI_API_KEY) {
    return IntentSchema.parse(parseDeterministicFallback(prompt));
  }

  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content:
          "You are a Solana transaction auditor. Convert user prompts into compact JSON with action, amount_lamports, target_program_id, and reasoning. 1 SOL = 1000000000 lamports.",
      },
      { role: "user", content: prompt },
    ],
    response_format: { type: "json_object" },
  });

  const rawJson = JSON.parse(response.choices[0].message.content!);
  return IntentSchema.parse(rawJson);
}

function parseDeterministicFallback(prompt: string): StructuredIntent {
  const solMatch = prompt.match(/(\d+(?:\.\d+)?)\s*sol/i);
  const lamports = solMatch ? Math.round(Number(solMatch[1]) * 1_000_000_000) : 1_000_000;
  const pubkeyMatch = prompt.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/);

  return {
    action: prompt.toLowerCase().includes("stake") ? "stake" : prompt.toLowerCase().includes("swap") ? "swap" : "transfer",
    amount_lamports: lamports,
    target_program_id: pubkeyMatch?.[0] ?? "11111111111111111111111111111111",
    reasoning: "Parsed by deterministic fallback because OPENAI_API_KEY is not set.",
  };
}
