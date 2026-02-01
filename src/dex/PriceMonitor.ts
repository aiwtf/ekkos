/**
 * PriceMonitor - Real-time price tracking and historical data management
 */

import axios from 'axios';
import { PriceData } from '../wallet/types';
import { logger } from '../utils/logger';

interface TokenPrice {
    id: string;
    mintSymbol: string;
    vsToken: string;
    vsTokenSymbol: string;
    price: number;
}

export class PriceMonitor {
    private priceHistory: Map<string, PriceData[]> = new Map();
    private currentPrices: Map<string, number> = new Map();
    private maxHistoryLength: number;
    private updateInterval: NodeJS.Timeout | null = null;

    constructor(maxHistoryLength: number = 1000) {
        this.maxHistoryLength = maxHistoryLength;
    }

    /**
     * Fetch current price from Jupiter Price API
     */
    async fetchPrice(tokenMint: string): Promise<number | null> {
        try {
            const response = await axios.get(
                `https://price.jup.ag/v6/price?ids=${tokenMint}`
            );

            const data = response.data.data[tokenMint];
            if (data) {
                const price = data.price;
                this.updatePrice(tokenMint, price);
                return price;
            }
            return null;
        } catch (error) {
            logger.error(`Failed to fetch price for ${tokenMint}: ${error}`);
            return null;
        }
    }

    /**
     * Fetch prices for multiple tokens at once
     */
    async fetchPrices(tokenMints: string[]): Promise<Map<string, number>> {
        const prices = new Map<string, number>();

        try {
            const ids = tokenMints.join(',');
            const response = await axios.get(
                `https://price.jup.ag/v6/price?ids=${ids}`
            );

            for (const mint of tokenMints) {
                const data = response.data.data[mint];
                if (data) {
                    prices.set(mint, data.price);
                    this.updatePrice(mint, data.price);
                }
            }
        } catch (error) {
            logger.error(`Failed to fetch prices: ${error}`);
        }

        return prices;
    }

    /**
     * Update price and add to history
     */
    private updatePrice(tokenMint: string, price: number): void {
        this.currentPrices.set(tokenMint, price);

        const history = this.priceHistory.get(tokenMint) || [];
        history.push({
            timestamp: Date.now(),
            price,
        });

        // Trim history if too long
        if (history.length > this.maxHistoryLength) {
            history.shift();
        }

        this.priceHistory.set(tokenMint, history);
    }

    /**
     * Get current price for a token
     */
    getCurrentPrice(tokenMint: string): number | undefined {
        return this.currentPrices.get(tokenMint);
    }

    /**
     * Get price history for a token
     */
    getPriceHistory(tokenMint: string): PriceData[] {
        return this.priceHistory.get(tokenMint) || [];
    }

    /**
     * Get recent prices (last N data points)
     */
    getRecentPrices(tokenMint: string, count: number): number[] {
        const history = this.priceHistory.get(tokenMint) || [];
        return history.slice(-count).map(d => d.price);
    }

    /**
     * Calculate price change percentage
     */
    getPriceChange(tokenMint: string, periodSeconds: number): number | null {
        const history = this.priceHistory.get(tokenMint);
        if (!history || history.length < 2) return null;

        const now = Date.now();
        const cutoff = now - (periodSeconds * 1000);

        const currentPrice = history[history.length - 1]?.price;
        const oldDataPoint = history.find(d => d.timestamp >= cutoff);

        if (!currentPrice || !oldDataPoint) return null;

        return ((currentPrice - oldDataPoint.price) / oldDataPoint.price) * 100;
    }

    /**
     * Start automatic price monitoring
     */
    startMonitoring(tokenMints: string[], intervalMs: number = 60000): void {
        if (this.updateInterval) {
            this.stopMonitoring();
        }

        logger.info(`Starting price monitoring for ${tokenMints.length} tokens`);

        // Initial fetch
        this.fetchPrices(tokenMints);

        // Set up interval
        this.updateInterval = setInterval(() => {
            this.fetchPrices(tokenMints);
        }, intervalMs);
    }

    /**
     * Stop automatic price monitoring
     */
    stopMonitoring(): void {
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
            this.updateInterval = null;
            logger.info('Price monitoring stopped');
        }
    }

    /**
     * Calculate Simple Moving Average
     */
    getSMA(tokenMint: string, periods: number): number | null {
        const prices = this.getRecentPrices(tokenMint, periods);
        if (prices.length < periods) return null;

        const sum = prices.reduce((acc, price) => acc + price, 0);
        return sum / periods;
    }

    /**
     * Calculate Exponential Moving Average
     */
    getEMA(tokenMint: string, periods: number): number | null {
        const prices = this.getRecentPrices(tokenMint, periods + 10);
        if (prices.length < periods) return null;

        const multiplier = 2 / (periods + 1);
        let ema = prices.slice(0, periods).reduce((a, b) => a + b, 0) / periods;

        for (let i = periods; i < prices.length; i++) {
            ema = (prices[i]! - ema) * multiplier + ema;
        }

        return ema;
    }

    /**
     * Calculate Relative Strength Index (RSI)
     */
    getRSI(tokenMint: string, periods: number = 14): number | null {
        const prices = this.getRecentPrices(tokenMint, periods + 1);
        if (prices.length < periods + 1) return null;

        let gains = 0;
        let losses = 0;

        for (let i = 1; i < prices.length; i++) {
            const change = prices[i]! - prices[i - 1]!;
            if (change > 0) {
                gains += change;
            } else {
                losses -= change;
            }
        }

        const avgGain = gains / periods;
        const avgLoss = losses / periods;

        if (avgLoss === 0) return 100;

        const rs = avgGain / avgLoss;
        return 100 - (100 / (1 + rs));
    }

    /**
     * Detect if price is in overbought or oversold territory
     */
    getMarketCondition(
        tokenMint: string,
        oversoldThreshold: number = 30,
        overboughtThreshold: number = 70
    ): 'OVERSOLD' | 'OVERBOUGHT' | 'NEUTRAL' | null {
        const rsi = this.getRSI(tokenMint);
        if (rsi === null) return null;

        if (rsi <= oversoldThreshold) return 'OVERSOLD';
        if (rsi >= overboughtThreshold) return 'OVERBOUGHT';
        return 'NEUTRAL';
    }
}
