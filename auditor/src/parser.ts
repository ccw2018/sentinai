import OpenAI from "openai";
import { z } from "zod";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// 定义结构化输出的标准
const IntentSchema = z.object({
  action: z.enum(["swap", "transfer", "stake"]),
  amount_lamports: z.number(),
  target_program_id: z.string(),
  reasoning: z.string()
});

export async function parseNaturalLanguageIntent(prompt: string) {
  const response = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content: "You are a Solana Transaction Auditor. Convert user prompts into structured JSON. 1 SOL = 1,000,000,000 Lamports."
      },
      { role: "user", content: prompt }
    ],
    response_format: { type: "json_object" }
  });

  const rawJson = JSON.parse(response.choices[0].message.content!);
  return IntentSchema.parse(rawJson); // 验证输出格式
}