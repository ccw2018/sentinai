import express from 'express';
import { parseIntent } from './parser';
import { executeOnChain } from './executor';
import { validateIntent } from './validator';
import { PublicKey } from '@solana/web3.js';

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => {
    res.json({ ok: true, service: "sentinai-auditor" });
});

app.post('/api/intent', async (req, res) => {
    try {
        const { prompt, ownerAddress } = req.body;
        if (!prompt || !ownerAddress) {
            return res.status(400).json({ error: "prompt and ownerAddress are required" });
        }

        new PublicKey(ownerAddress);

        const structuredIntent = await parseIntent(prompt);
        validateIntent(structuredIntent, {
            maxLamports: Number(process.env.MAX_INTENT_LAMPORTS ?? 1_000_000_000),
            whitelistedPrograms: (process.env.WHITELISTED_PROGRAMS ?? "11111111111111111111111111111111")
                .split(",")
                .map((item) => item.trim())
                .filter(Boolean),
        });

        const tx = await executeOnChain(structuredIntent, ownerAddress);
        res.json({ success: true, intent: structuredIntent, tx });
    } catch (e) {
        const message = e instanceof Error ? e.message : "Unknown error";
        res.status(500).json({ error: message });
    }
});

const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => console.log(`Auditor running on port ${port}`));
