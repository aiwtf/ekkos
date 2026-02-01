/**
 * BaseStrategy - Abstract base class for all trading strategies
 */

import { TradeSignal, PriceData } from '../wallet/types';
import { PriceMonitor } from '../dex/PriceMonitor';
import { JupiterClient } from '../dex/JupiterClient';
import { logger } from '../utils/logger';

export interface StrategyConfig {
    name: string;
    enabled: boolean;
    tokenMint: string;
    baseMint: string;  // Usually SOL or USDC
}

export abstract class BaseStrategy {
    protected config: StrategyConfig;
    protected priceMonitor: PriceMonitor;
    protected jupiterClient: JupiterClient;

    constructor(
        config: StrategyConfig,
        priceMonitor: PriceMonitor,
        jupiterClient: JupiterClient
    ) {
        this.config = config;
        this.priceMonitor = priceMonitor;
        this.jupiterClient = jupiterClient;
    }

    /**
     * Get the strategy name
     */
    getName(): string {
        return this.config.name;
    }

    /**
     * Check if strategy is enabled
     */
    isEnabled(): boolean {
        return this.config.enabled;
    }

    /**
     * Analyze market conditions and generate a trade signal
     * Must be implemented by child classes
     */
    abstract analyze(): Promise<TradeSignal>;

    /**
     * Execute the trade based on the signal
     * Returns true if trade was executed (or would be in dry run)
     */
    abstract execute(signal: TradeSignal, dryRun: boolean): Promise<boolean>;

    /**
     * Get strategy statistics
     */
    abstract getStats(): Record<string, any>;
}
