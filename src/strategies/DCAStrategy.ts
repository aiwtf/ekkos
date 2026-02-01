/**
 * DCAStrategy - Dollar-Cost Averaging Strategy
 * Automatically buys tokens at regular intervals to reduce volatility impact
 */

import { BaseStrategy, StrategyConfig } from './BaseStrategy';
import { TradeSignal } from '../wallet/types';
import { PriceMonitor } from '../dex/PriceMonitor';
import { JupiterClient } from '../dex/JupiterClient';
import { TOKENS } from '../wallet/WalletManager';
import { logger } from '../utils/logger';
import { LAMPORTS_PER_SOL } from '@solana/web3.js';

export interface DCAConfig extends StrategyConfig {
    intervalHours: number;     // How often to buy
    amountPerBuy: number;      // Amount in SOL per buy
    targetToken: string;       // Token to accumulate
}

export class DCAStrategy extends BaseStrategy {
    private dcaConfig: DCAConfig;
    private lastBuyTime: number = 0;
    private totalBuys: number = 0;
    private totalSpent: number = 0;
    private totalAcquired: number = 0;

    constructor(
        config: DCAConfig,
        priceMonitor: PriceMonitor,
        jupiterClient: JupiterClient
    ) {
        super(config, priceMonitor, jupiterClient);
        this.dcaConfig = config;
    }

    /**
     * Check if it's time for the next DCA buy
     */
    private shouldBuy(): boolean {
        const now = Date.now();
        const intervalMs = this.dcaConfig.intervalHours * 60 * 60 * 1000;

        // First buy or interval elapsed
        if (this.lastBuyTime === 0) {
            return true;
        }

        return (now - this.lastBuyTime) >= intervalMs;
    }

    /**
     * Analyze and decide if DCA purchase should occur
     */
    async analyze(): Promise<TradeSignal> {
        if (!this.isEnabled()) {
            return {
                action: 'HOLD',
                confidence: 0,
                reason: 'DCA strategy is disabled',
            };
        }

        if (!this.shouldBuy()) {
            const nextBuyIn = this.getTimeUntilNextBuy();
            return {
                action: 'HOLD',
                confidence: 0,
                reason: `DCA: Next buy in ${nextBuyIn}`,
            };
        }

        // Get current price for logging
        const currentPrice = this.priceMonitor.getCurrentPrice(this.dcaConfig.targetToken);

        return {
            action: 'BUY',
            confidence: 100,  // DCA always executes on schedule
            reason: `DCA scheduled buy: ${this.dcaConfig.amountPerBuy} SOL`,
            suggestedAmount: this.dcaConfig.amountPerBuy * LAMPORTS_PER_SOL,
            inputMint: TOKENS.SOL,
            outputMint: this.dcaConfig.targetToken,
        };
    }

    /**
     * Execute DCA buy
     */
    async execute(signal: TradeSignal, dryRun: boolean): Promise<boolean> {
        if (signal.action !== 'BUY' || !signal.suggestedAmount) {
            return false;
        }

        const quote = await this.jupiterClient.getQuote({
            inputMint: signal.inputMint!,
            outputMint: signal.outputMint!,
            amount: signal.suggestedAmount,
            slippageBps: 100,  // 1% slippage for DCA
        });

        if (!quote) {
            logger.error('DCA: Failed to get quote');
            return false;
        }

        const result = await this.jupiterClient.executeSwap(quote, dryRun);

        if (result.success) {
            this.lastBuyTime = Date.now();
            this.totalBuys++;
            this.totalSpent += Number(result.inputAmount) / LAMPORTS_PER_SOL;
            this.totalAcquired += Number(result.outputAmount);

            logger.info(`DCA: Buy #${this.totalBuys} completed`, {
                spent: `${result.inputAmount} lamports`,
                acquired: result.outputAmount,
                avgCost: this.getAverageCost(),
            });
        }

        return result.success;
    }

    /**
     * Get time until next DCA buy
     */
    getTimeUntilNextBuy(): string {
        if (this.lastBuyTime === 0) return 'Now';

        const intervalMs = this.dcaConfig.intervalHours * 60 * 60 * 1000;
        const nextBuyTime = this.lastBuyTime + intervalMs;
        const msRemaining = nextBuyTime - Date.now();

        if (msRemaining <= 0) return 'Now';

        const hours = Math.floor(msRemaining / (60 * 60 * 1000));
        const minutes = Math.floor((msRemaining % (60 * 60 * 1000)) / (60 * 1000));

        return `${hours}h ${minutes}m`;
    }

    /**
     * Get average cost per token acquired
     */
    getAverageCost(): number {
        if (this.totalAcquired === 0) return 0;
        return this.totalSpent / this.totalAcquired;
    }

    /**
     * Get strategy statistics
     */
    getStats(): Record<string, any> {
        return {
            name: 'DCA Strategy',
            enabled: this.isEnabled(),
            totalBuys: this.totalBuys,
            totalSpentSOL: this.totalSpent,
            totalAcquired: this.totalAcquired,
            averageCost: this.getAverageCost(),
            nextBuyIn: this.getTimeUntilNextBuy(),
            intervalHours: this.dcaConfig.intervalHours,
            amountPerBuy: this.dcaConfig.amountPerBuy,
        };
    }
}
