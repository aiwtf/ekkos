/**
 * JupiterClient - Integration with Jupiter Aggregator API
 * Provides optimal swap routing across Solana DEXs
 */

import axios from 'axios';
import { VersionedTransaction, Connection } from '@solana/web3.js';
import { JupiterQuote, TransactionResult } from '../wallet/types';
import { WalletManager } from '../wallet/WalletManager';
import { logger } from '../utils/logger';

const JUPITER_API_BASE = 'https://quote-api.jup.ag/v6';

export interface SwapParams {
    inputMint: string;
    outputMint: string;
    amount: number;          // In base units (lamports for SOL)
    slippageBps?: number;    // Slippage in basis points (100 = 1%)
}

export interface SwapResult {
    success: boolean;
    signature?: string;
    inputAmount: string;
    outputAmount: string;
    priceImpact: string;
    error?: string;
}

export class JupiterClient {
    private walletManager: WalletManager;

    constructor(walletManager: WalletManager) {
        this.walletManager = walletManager;
    }

    /**
     * Get a swap quote from Jupiter
     */
    async getQuote(params: SwapParams): Promise<JupiterQuote | null> {
        try {
            const { inputMint, outputMint, amount, slippageBps = 100 } = params;

            const response = await axios.get(`${JUPITER_API_BASE}/quote`, {
                params: {
                    inputMint,
                    outputMint,
                    amount: amount.toString(),
                    slippageBps,
                    onlyDirectRoutes: false,
                    asLegacyTransaction: false,
                },
            });

            const quote = response.data as JupiterQuote;

            logger.debug('Jupiter quote received', {
                input: `${quote.inAmount} ${inputMint.slice(0, 8)}...`,
                output: `${quote.outAmount} ${outputMint.slice(0, 8)}...`,
                priceImpact: `${quote.priceImpactPct}%`,
            });

            return quote;
        } catch (error: any) {
            logger.error('Failed to get Jupiter quote', {
                error: error.response?.data || error.message,
            });
            return null;
        }
    }

    /**
     * Execute a swap on Jupiter
     */
    async executeSwap(
        quote: JupiterQuote,
        dryRun: boolean = false
    ): Promise<SwapResult> {
        const result: SwapResult = {
            success: false,
            inputAmount: quote.inAmount,
            outputAmount: quote.outAmount,
            priceImpact: quote.priceImpactPct,
        };

        if (dryRun) {
            logger.dryRun('Would execute swap', {
                input: quote.inAmount,
                output: quote.outAmount,
                priceImpact: `${quote.priceImpactPct}%`,
            });
            result.success = true;
            return result;
        }

        try {
            // Get swap transaction from Jupiter
            const swapResponse = await axios.post(`${JUPITER_API_BASE}/swap`, {
                quoteResponse: quote,
                userPublicKey: this.walletManager.getAddress(),
                wrapAndUnwrapSol: true,
                dynamicComputeUnitLimit: true,
                prioritizationFeeLamports: 'auto',
            });

            const { swapTransaction } = swapResponse.data;

            // Decode and execute transaction
            const transactionBuf = Buffer.from(swapTransaction, 'base64');
            const transaction = VersionedTransaction.deserialize(transactionBuf);

            const txResult = await this.walletManager.sendVersionedTransaction(transaction);

            result.success = txResult.success;
            result.signature = txResult.signature;
            result.error = txResult.error;

            if (result.success) {
                logger.trade('BUY', {
                    signature: result.signature,
                    inputAmount: result.inputAmount,
                    outputAmount: result.outputAmount,
                });
            }

            return result;
        } catch (error: any) {
            logger.error('Swap execution failed', {
                error: error.response?.data || error.message,
            });
            result.error = error.message;
            return result;
        }
    }

    /**
     * Get the current price of a token in terms of another
     */
    async getPrice(
        inputMint: string,
        outputMint: string,
        amount: number = 1000000000 // 1 SOL in lamports
    ): Promise<number | null> {
        const quote = await this.getQuote({
            inputMint,
            outputMint,
            amount,
        });

        if (!quote) return null;

        // Calculate price ratio
        const inputAmount = Number(quote.inAmount);
        const outputAmount = Number(quote.outAmount);

        return outputAmount / inputAmount;
    }

    /**
     * Get price of token in USDC
     */
    async getPriceInUSDC(tokenMint: string): Promise<number | null> {
        const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
        const USDC_DECIMALS = 6;
        const TOKEN_AMOUNT = 1000000000; // 1 token with 9 decimals

        const quote = await this.getQuote({
            inputMint: tokenMint,
            outputMint: USDC_MINT,
            amount: TOKEN_AMOUNT,
        });

        if (!quote) return null;

        const outputAmount = Number(quote.outAmount);
        return outputAmount / Math.pow(10, USDC_DECIMALS);
    }

    /**
     * Check if a swap is profitable after fees
     */
    isProfitableSwap(quote: JupiterQuote, minProfitPercent: number): boolean {
        const priceImpact = parseFloat(quote.priceImpactPct);
        // Negative price impact means we're getting less than expected
        // We want the absolute value to be less than our acceptable threshold
        return Math.abs(priceImpact) < minProfitPercent;
    }
}
