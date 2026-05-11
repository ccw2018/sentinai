import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import fs from "fs";
import path from "path";
import { StructuredIntent } from "./parser";

const DEFAULT_RPC_URL = "https://api.devnet.solana.com";
const DEFAULT_PROGRAM_ID = "9KL446bEapS2hMCNJLeVs1ohFN8fy6LmsuhWgT4XcCEz";
const DEFAULT_AGENT_KEYPAIR_PATH = "/home/ccw2026/.config/solana/sentinai-agent.json";

export async function executeOnChain(intent: StructuredIntent, owner: string) {
    const rpcUrl = process.env.ANCHOR_PROVIDER_URL ?? process.env.SOLANA_RPC_URL ?? DEFAULT_RPC_URL;
    const agentKeypairPath = process.env.ANCHOR_WALLET ?? process.env.AGENT_KEYPAIR_PATH ?? DEFAULT_AGENT_KEYPAIR_PATH;
    const programId = new anchor.web3.PublicKey(process.env.PROGRAM_ID ?? process.env.NEXT_PUBLIC_PROGRAM_ID ?? DEFAULT_PROGRAM_ID);
    const agent = loadKeypair(agentKeypairPath);
    const connection = new anchor.web3.Connection(rpcUrl, "confirmed");
    const provider = new anchor.AnchorProvider(connection, new anchor.Wallet(agent), {
        commitment: "confirmed",
    });
    anchor.setProvider(provider);
    const idlPath = path.resolve(__dirname, "../../app/src/idl/sentinai.json");
    const idl = JSON.parse(fs.readFileSync(idlPath, "utf8"));
    const program = new Program({ ...idl, address: programId.toBase58() }, provider) as Program;

    const ownerPubkey = new anchor.web3.PublicKey(owner);
    const targetProgram = new anchor.web3.PublicKey(intent.target_program_id);
    const [configPDA] = anchor.web3.PublicKey.findProgramAddressSync(
        [Buffer.from("sentinel_config"), ownerPubkey.toBuffer()],
        program.programId
    );

    return await program.methods
        .executeIntent(
            new anchor.BN(intent.amount_lamports),
            targetProgram,
            new anchor.BN(150_000_000),
            new anchor.BN(149_500_000)
        )
        .accounts({
            sentinelConfig: configPDA,
            agent: provider.wallet.publicKey,
        })
        .rpc();
}

function loadKeypair(filePath: string) {
    const resolved = path.resolve(filePath.replace(/^~(?=$|\/|\\)/, process.env.HOME ?? ""));
    const raw = JSON.parse(fs.readFileSync(resolved, "utf8"));
    return anchor.web3.Keypair.fromSecretKey(Uint8Array.from(raw));
}
