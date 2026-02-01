/**
 * SwingStrategy - RSI/MA-based Swing Trading Strategy
 * Buys when oversold, sells when overbought
 */

import { BaseStrategy, StrategyConfig } from './BaseStrategy';
import { TradeSignal } from '../wallet/types';
import { PriceMonitor } from '../dex/PriceMonitor';
import { JupiterClient } from '../dex/JupiterClient';
import { TOKENS } from '../wallet/WalletManager';
import { logger } from '../utils/logger';
import { LAMPORTS_PER_SOL } from '@solana/web3.js';

export interface SwingConfig extends StrategyConfig {
    rsiOversold: number;       // RSI threshold for buy signal (e.g., 30)
    rsiOverbought: number;     // RSI threshold for sell signal (e.g., 70)
    smaPeriod: number;         // Simple Moving Average period
    positionSizePercent: number;  // % of available balance to trade
    stopLossPercent: number;   // Stop loss threshold
    takeProfitPercent: number; // Take profit threshold
}

interface Position {
    entryPrice: number;
    entryTime: number;
    amount: number;
    type: 'LONG';
}

export class SwingStrategy extends BaseStrategy {
    private swingConfig: SwingConfig;
    private currentPosition: Position | null = null;
    private totalTrades: number = 0;
    private winningTrades: number = 0;
    private totalProfitLoss: number = 0;

    constructor(
        config: SwingConfig,
        priceMonitor: PriceMonitor,
        jupiterClient: JupiterClient
    ) {
        super(config, priceMonitor, jupiterClient);
        this.swingConfig = config;
    }

    /**
     * Analyze market conditions for swing trading opportunities
     */
    async analyze(): Promise<TradeSignal> {
        if (!this.isEnabled()) {
            return {
                action: 'HOLD',
                confidence: 0,
                reason: 'Swing strategy is disabled',
            };
        }

        const tokenMint = this.swingConfig.tokenMint;
        const rsi = this.priceMonitor.getRSI(tokenMint, 14);
        const sma = this.priceMonitor.getSMA(tokenMint, this.swingConfig.smaPeriod);
        const currentPrice = this.priceMonitor.getCurrentPrice(tokenMint);

        // Need enough data for analysis
        if (rsi === null || sma === null || currentPrice === undefined) {
            return {
                action: 'HOLD',
                confidence: 0,
                reason: 'Insufficient price data for analysis',
            };
        }

        // Check if we have an open position
        if (this.currentPosition) {
            return this.analyzeExitSignal(currentPrice, rsi);
        }

        // Look for entry signals
        return this.analyzeEntrySignal(currentPrice, rsi, sma);
    }

    /**
     * Analyze entry signals when no position is open
     */
    private analyzeEntrySignal(
        currentPrice: number,
        rsi: number,
        sma: number
    ): TradeSignal {
        // Oversold condition = potential buy
        if (rsi <= this.swingConfig.rsiOversold) {
            // Extra confirmation: price below SMA adds confidence
            const belowSMA = currentPrice < sma;
            const confidence = belowSMA ? 85 : 70;

            return {
                action: 'BUY',
                confidence,
                reason: `Oversold RSI: ${rsi.toFixed(1)}${belowSMA ? ', below SMA' : ''}`,
                inputMint: TOKENS.SOL,
                outputMint: this.swingConfig.tokenMint,
            };
        }

        // Strong uptrend confirmation: RSI rising from oversold + price above SMA
        if (rsi > 35 && rsi < 50 && currentPrice > sma) {
            return {
                action: 'BUY',
                confidence: 60,
                reason: `RSI recovering (${rsi.toFixed(1)}), above SMA`,
                inputMint: TOKENS.SOL,
                outputMint: this.swingConfig.tokenMint,
            };
        }

        return {
            action: 'HOLD',
            confidence: 0,
            reason: `RSI: ${rsi.toFixed(1)}, waiting for entry signal`,
        };
    }

    /**
     * Analyze exit signals when position is open
     */
    private analyzeExitSignal(currentPrice: number, rsi: number): TradeSignal {
        if (!this.currentPosition) {
            return { action: 'HOLD', confidence: 0, reason: 'No position' };
        }

        const entryPrice = this.currentPosition.entryPrice;
        const priceChange = ((currentPrice - entryPrice) / entryPrice) * 100;

        // Take profit
        if (priceChange >= this.swingConfig.takeProfitPercent) {
            return {
                action: 'SELL',
                confidence: 95,
                reason: `Take profit triggered: +${priceChange.toFixed(2)}%`,
                inputMint: this.swingConfig.tokenMint,
                outputMint: TOKENS.SOL,
            };
        }

        // Stop loss
        if (priceChange <= -this.swingConfig.stopLossPercent) {
            return {
                action: 'SELL',
                confidence: 100,
                reason: `Stop loss triggered: ${priceChange.toFixed(2)}%`,
                inputMint: this.swingConfig.tokenMint,
                outputMint: TOKENS.SOL,
            };
        }

        // Overbought = consider selling
        if (rsi >= this.swingConfig.rsiOverbought) {
            return {
                action: 'SELL',
                confidence: 80,
                reason: `Overbought RSI: ${rsi.toFixed(1)}`,
                inputMint: this.swingConfig.tokenMint,
                outputMint: TOKENS.SOL,
            };
        }

        return {
            action: 'HOLD',
            confidence: 0,
            reason: `Holding position: ${priceChange.toFixed(2)}% P/L, RSI: ${rsi.toFixed(1)}`,
        };
    }

    /**
     * Execute swing trade
     */
    async execute(signal: TradeSignal, dryRun: boolean): Promise<boolean> {
        if (signal.action === 'HOLD') return false;

        // Determine trade amount based on position size
        const amount = await this.calculateTradeAmount(signal);
        if (!amount) {
            logger.warn('Swing: Could not calculate trade amount');
            return false;
        }

        const quote = await this.jupiterClient.getQuote({
            inputMint: signal.inputMint!,
            outputMint: signal.outputMint!,
            amount,
            slippageBps: 150,  // 1.5% slippage for swing trades
        });

        if (!quote) {
            logger.error('Swing: Failed to get quote');
            return false;
        }

        const result = await this.jupiterClient.executeSwap(quote, dryRun);

        if (result.success) {
            if (signal.action === 'BUY') {
                // Open position
                const currentPrice = this.priceMonitor.getCurrentPrice(
                    this.swingConfig.tokenMint
                );
                this.currentPosition = {
                    entryPrice: currentPrice || 0,
                    entryTime: Date.now(),
                    amount: Number(result.outputAmount),
                    type: 'LONG',
                };
                logger.info('Swing: Position opened', {
                    entryPrice: this.currentPosition.entryPrice,
                    amount: this.currentPosition.amount,
                });
            } else if (signal.action === 'SELL') {
                // Close position and record results
                if (this.currentPosition) {
                    const exitPrice = this.priceMonitor.getCurrentPrice(
                        this.swingConfig.tokenMint
                    ) || 0;
                    const pl = ((exitPrice - this.currentPosition.entryPrice) /
                        this.currentPosition.entryPrice) * 100;

                    this.totalTrades++;
                    this.totalProfitLoss += pl;
                    if (pl > 0) this.winningTrades++;

                    logger.info('Swing: Position closed', {
                        entryPrice: this.currentPosition.entryPrice,
                        exitPrice,
                        profitLoss: `${pl.toFixed(2)}%`,
                    });

                    this.currentPosition = null;
                }
            }
        }

        return result.success;
    }

    /**
     * Calculate trade amount based on available balance and position size
     */
    private async calculateTradeAmount(signal: TradeSignal): Promise<number | null> {
        // For now, use a fixed small amount for safety
        // In production, this should query wallet balance
        const baseAmount = 0.05 * LAMPORTS_PER_SOL; // 0.05 SOL
        return baseAmount;
    }

    /**
     * Get current position info
     */
    getPosition(): Position | null {
        return this.currentPosition;
    }

    /**
     * Get strategy statistics
     */
    getStats(): Record<string, any> {
        return {
            name: 'Swing Strategy',
            enabled: this.isEnabled(),
            hasPosition: this.currentPosition !== null,
            currentPosition: this.currentPosition,
            totalTrades: this.totalTrades,
            winningTrades: this.winningTrades,
            winRate: this.totalTrades > 0
                ? ((this.winningTrades / this.totalTrades) * 100).toFixed(1) + '%'
                : 'N/A',
            totalProfitLoss: `${this.totalProfitLoss.toFixed(2)}%`,
            rsiOversold: this.swingConfig.rsiOversold,
            rsiOverbought: this.swingConfig.rsiOverbought,
            stopLoss: `${this.swingConfig.stopLossPercent}%`,
            takeProfit: `${this.swingConfig.takeProfitPercent}%`,
        };
    }
}
