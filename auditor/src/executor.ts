import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Sentinai } from "../../target/types/sentinai";

export async function executeOnChain(intent: any, owner: string) {
    const provider = anchor.AnchorProvider.env();
    const program = anchor.workspace.Sentinai as Program<Sentinai>;

    const [configPDA] = anchor.web3.PublicKey.findProgramAddressSync(
        [Buffer.from("sentinel_config"), new anchor.web3.PublicKey(owner).toBuffer()],
        program.programId
    );

    return await program.methods
        .executeIntent(
            new anchor.BN(intent.amount_lamports),
            new anchor.web3.PublicKey(intent.target_program_id),
            new anchor.BN(150000000), // Mock Pyth Price
            new anchor.BN(149000000)  // Mock Execution Price
        )
        .accounts({ sentinelConfig: configPDA, agent: provider.wallet.publicKey })
        .rpc();
}