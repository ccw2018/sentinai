import express from 'express';
import { parseIntent } from './parser';
import { executeOnChain } from './executor';

const app = express();
app.use(express.json());

app.post('/api/intent', async (req, res) => {
    try {
        const { prompt, ownerAddress } = req.body;
        const structuredIntent = await parseIntent(prompt);
        const tx = await executeOnChain(structuredIntent, ownerAddress);
        res.json({ success: true, tx });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.listen(3001, () => console.log("Auditor running on port 3001"));