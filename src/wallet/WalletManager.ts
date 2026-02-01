/**
 * WalletManager - Handles Solana wallet operations
 * Manages keypair loading, balance queries, and transaction signing
 */

import {
    Connection,
    Keypair,
    PublicKey,
    LAMPORTS_PER_SOL,
    Transaction,
    sendAndConfirmTransaction,
    VersionedTransaction,
} from '@solana/web3.js';
import {
    TOKEN_PROGRAM_ID,
    getAssociatedTokenAddress,
    getAccount,
} from '@solana/spl-token';
import bs58 from 'bs58';
import { WalletState, TokenBalance, TransactionResult } from './types';
import { logger } from '../utils/logger';

/**
 * Common Solana token addresses
 */
export const TOKENS = {
    SOL: 'So11111111111111111111111111111111111111112',
    USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    USDT: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
    JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    BONK: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
};

export class WalletManager {
    private keypair: Keypair;
    private connection: Connection;

    constructor(privateKey: string, rpcUrl: string) {
        // Decode Base58 private key to Keypair
        try {
            const secretKey = bs58.decode(privateKey);
            this.keypair = Keypair.fromSecretKey(secretKey);
            logger.info(`Wallet loaded: ${this.keypair.publicKey.toBase58()}`);
        } catch (error) {
            throw new Error(`Failed to load wallet: ${error}`);
        }

        this.connection = new Connection(rpcUrl, 'confirmed');
    }

    /**
     * Get the wallet's public key
     */
    getPublicKey(): PublicKey {
        return this.keypair.publicKey;
    }

    /**
     * Get the wallet's address as string
     */
    getAddress(): string {
        return this.keypair.publicKey.toBase58();
    }

    /**
     * Get the current SOL balance
     */
    async getSolBalance(): Promise<number> {
        try {
            const balance = await this.connection.getBalance(this.keypair.publicKey);
            return balance / LAMPORTS_PER_SOL;
        } catch (error) {
            logger.error(`Failed to get SOL balance: ${error}`);
            throw error;
        }
    }

    /**
     * Get token balance for a specific mint
     */
    async getTokenBalance(mintAddress: string): Promise<TokenBalance | null> {
        try {
            const mint = new PublicKey(mintAddress);
            const ata = await getAssociatedTokenAddress(mint, this.keypair.publicKey);

            const account = await getAccount(this.connection, ata);
            const tokenInfo = await this.connection.getParsedAccountInfo(mint);

            const decimals = (tokenInfo.value?.data as any)?.parsed?.info?.decimals || 9;
            const balance = Number(account.amount);
            const uiBalance = balance / Math.pow(10, decimals);

            return {
                mint: mintAddress,
                balance,
                decimals,
                uiBalance,
            };
        } catch (error) {
            // Token account doesn't exist = 0 balance
            return null;
        }
    }

    /**
     * Get full wallet state including all token balances
     */
    async getWalletState(): Promise<WalletState> {
        const solBalance = await this.getSolBalance();

        // Get all token accounts
        const tokenAccounts = await this.connection.getParsedTokenAccountsByOwner(
            this.keypair.publicKey,
            { programId: TOKEN_PROGRAM_ID }
        );

        const tokens: TokenBalance[] = tokenAccounts.value.map((account) => {
            const parsed = account.account.data.parsed.info;
            return {
                mint: parsed.mint,
                balance: Number(parsed.tokenAmount.amount),
                decimals: parsed.tokenAmount.decimals,
                uiBalance: parsed.tokenAmount.uiAmount || 0,
            };
        });

        return {
            publicKey: this.keypair.publicKey,
            solBalance,
            tokens,
        };
    }

    /**
     * Sign and send a legacy transaction
     */
    async sendTransaction(transaction: Transaction): Promise<TransactionResult> {
        try {
            transaction.feePayer = this.keypair.publicKey;
            const latestBlockhash = await this.connection.getLatestBlockhash();
            transaction.recentBlockhash = latestBlockhash.blockhash;

            const signature = await sendAndConfirmTransaction(
                this.connection,
                transaction,
                [this.keypair]
            );

            logger.info(`Transaction confirmed: ${signature}`);
            return { success: true, signature };
        } catch (error) {
            logger.error(`Transaction failed: ${error}`);
            return { success: false, error: String(error) };
        }
    }

    /**
     * Sign and send a versioned transaction (for Jupiter swaps)
     */
    async sendVersionedTransaction(
        transaction: VersionedTransaction
    ): Promise<TransactionResult> {
        try {
            transaction.sign([this.keypair]);

            const signature = await this.connection.sendTransaction(transaction);

            // Wait for confirmation
            const latestBlockhash = await this.connection.getLatestBlockhash();
            await this.connection.confirmTransaction({
                signature,
                blockhash: latestBlockhash.blockhash,
                lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
            });

            logger.info(`Versioned transaction confirmed: ${signature}`);
            return { success: true, signature };
        } catch (error) {
            logger.error(`Versioned transaction failed: ${error}`);
            return { success: false, error: String(error) };
        }
    }

    /**
     * Get the connection instance
     */
    getConnection(): Connection {
        return this.connection;
    }

    /**
     * Get the keypair (use with caution!)
     */
    getKeypair(): Keypair {
        return this.keypair;
    }
}
