/**
 * Test Wallet Setup Script
 * Generates a new keypair and requests devnet SOL
 */

import { Keypair, Connection, LAMPORTS_PER_SOL } from '@solana/web3.js';
import bs58 from 'bs58';
import * as fs from 'fs';

const DEVNET_RPC = 'https://api.devnet.solana.com';

async function setupTestWallet(): Promise<void> {
    console.log('===========================================');
    console.log('  EkkoSol Test Wallet Setup');
    console.log('===========================================\n');

    // Generate new keypair
    const keypair = Keypair.generate();
    const publicKey = keypair.publicKey.toBase58();
    const privateKey = bs58.encode(keypair.secretKey);

    console.log('New wallet generated!');
    console.log(`Public Key:  ${publicKey}`);
    console.log(`Private Key: ${privateKey}\n`);

    // Connect to devnet
    const connection = new Connection(DEVNET_RPC, 'confirmed');

    // Request airdrop
    console.log('Requesting 2 SOL from devnet faucet...');

    try {
        const signature = await connection.requestAirdrop(
            keypair.publicKey,
            2 * LAMPORTS_PER_SOL
        );

        // Wait for confirmation
        const latestBlockhash = await connection.getLatestBlockhash();
        await connection.confirmTransaction({
            signature,
            blockhash: latestBlockhash.blockhash,
            lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
        });

        const balance = await connection.getBalance(keypair.publicKey);
        console.log(`Airdrop successful! Balance: ${balance / LAMPORTS_PER_SOL} SOL\n`);

        // Save to .env file
        const envContent = `# Test Wallet (Devnet)
# Generated: ${new Date().toISOString()}
SOLANA_PRIVATE_KEY=${privateKey}
SOLANA_RPC_URL=https://api.devnet.solana.com
SOLANA_NETWORK=devnet
DRY_RUN=false
LOG_LEVEL=debug
DCA_ENABLED=true
DCA_INTERVAL_HOURS=1
DCA_AMOUNT_SOL=0.1
SWING_ENABLED=true
RSI_OVERSOLD=30
RSI_OVERBOUGHT=70
ARBITRAGE_ENABLED=false
`;

        fs.writeFileSync('.env', envContent);
        console.log('.env file created with test wallet credentials!\n');

        console.log('===========================================');
        console.log('  Setup Complete! You can now run:');
        console.log('  npm run dev');
        console.log('===========================================');

    } catch (error) {
        console.error('Airdrop failed:', error);
        console.log('\nAlternative: Request SOL manually at:');
        console.log('https://faucet.solana.com/');
        console.log(`Use this address: ${publicKey}\n`);

        // Still create env file without balance
        console.log('Creating .env file anyway...');
        const envContent = `# Test Wallet (Devnet) - NEEDS AIRDROP
SOLANA_PRIVATE_KEY=${privateKey}
SOLANA_RPC_URL=https://api.devnet.solana.com
SOLANA_NETWORK=devnet
DRY_RUN=true
LOG_LEVEL=debug
`;
        fs.writeFileSync('.env', envContent);
    }
}

setupTestWallet().catch(console.error);
