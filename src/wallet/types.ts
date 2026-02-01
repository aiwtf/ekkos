/**
 * Wallet Module Type Definitions
 */

import { Keypair, PublicKey } from '@solana/web3.js';

/**
 * Token balance information
 */
export interface TokenBalance {
    mint: string;
    symbol?: string;
    balance: number;
    decimals: number;
    uiBalance: number;
}

/**
 * Wallet state information
 */
export interface WalletState {
    publicKey: PublicKey;
    solBalance: number;
    tokens: TokenBalance[];
}

/**
 * Transaction result
 */
export interface TransactionResult {
    success: boolean;
    signature?: string;
    error?: string;
}

/**
 * Trade order
 */
export interface TradeOrder {
    inputMint: string;
    outputMint: string;
    amount: number;
    slippageBps: number;
}

/**
 * Strategy signal
 */
export interface TradeSignal {
    action: 'BUY' | 'SELL' | 'HOLD';
    confidence: number;
    reason: string;
    suggestedAmount?: number;
    inputMint?: string;
    outputMint?: string;
}

/**
 * Price data point
 */
export interface PriceData {
    timestamp: number;
    price: number;
    volume?: number;
}

/**
 * Jupiter quote response
 */
export interface JupiterQuote {
    inputMint: string;
    outputMint: string;
    inAmount: string;
    outAmount: string;
    otherAmountThreshold: string;
    swapMode: string;
    slippageBps: number;
    priceImpactPct: string;
    routePlan: any[];
}

/**
 * Configuration options
 */
export interface TradingConfig {
    dryRun: boolean;
    maxTradeSizePercent: number;
    stopLossPercent: number;
    takeProfitPercent: number;
    dcaEnabled: boolean;
    dcaIntervalHours: number;
    dcaAmountSol: number;
    swingEnabled: boolean;
    rsiOversold: number;
    rsiOverbought: number;
    arbitrageEnabled: boolean;
    minProfitPercent: number;
}
