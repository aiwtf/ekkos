/**
 * EkkoSol - Solana AI Trading Agent
 * Main entry point and orchestration loop
 */

import { WalletManager, TOKENS } from './wallet/WalletManager';
import { JupiterClient } from './dex/JupiterClient';
import { PriceMonitor } from './dex/PriceMonitor';
import { DCAStrategy, DCAConfig } from './strategies/DCAStrategy';
import { SwingStrategy, SwingConfig } from './strategies/SwingStrategy';
import { ArbitrageStrategy, ArbitrageConfig } from './strategies/ArbitrageStrategy';
import { BaseStrategy } from './strategies/BaseStrategy';
import { config, validateConfig, printConfigSummary } from './config';
import { logger } from './utils/logger';
import { TradeSignal } from './wallet/types';

class EkkoSol {
    private walletManager: WalletManager;
    private jupiterClient: JupiterClient;
    private priceMonitor: PriceMonitor;
    private strategies: BaseStrategy[] = [];
    private isRunning: boolean = false;

    constructor() {
        // Initialize wallet
        this.walletManager = new WalletManager(
            config.solana.privateKey,
            config.solana.rpcUrl
        );

        // Initialize DEX clients
        this.jupiterClient = new JupiterClient(this.walletManager);
        this.priceMonitor = new PriceMonitor(1000);

        // Initialize strategies
        this.initializeStrategies();
    }

    /**
     * Initialize trading strategies based on configuration
     */
    private initializeStrategies(): void {
        // DCA Strategy
        if (config.dca.enabled) {
            const dcaConfig: DCAConfig = {
                name: 'DCA',
                enabled: true,
                tokenMint: TOKENS.JUP,  // Default to JUP accumulation
                baseMint: TOKENS.SOL,
                intervalHours: config.dca.intervalHours,
                amountPerBuy: config.dca.amountSol,
                targetToken: TOKENS.JUP,
            };
            this.strategies.push(
                new DCAStrategy(dcaConfig, this.priceMonitor, this.jupiterClient)
            );
            logger.info('DCA Strategy initialized');
        }

        // Swing Trading Strategy
        if (config.swing.enabled) {
            const swingConfig: SwingConfig = {
                name: 'Swing',
                enabled: true,
                tokenMint: TOKENS.SOL,
                baseMint: TOKENS.USDC,
                rsiOversold: config.swing.rsiOversold,
                rsiOverbought: config.swing.rsiOverbought,
                smaPeriod: config.swing.smaPeriod,
                positionSizePercent: config.trading.maxTradeSizePercent,
                stopLossPercent: config.trading.stopLossPercent,
                takeProfitPercent: config.trading.takeProfitPercent,
            };
            this.strategies.push(
                new SwingStrategy(swingConfig, this.priceMonitor, this.jupiterClient)
            );
            logger.info('Swing Strategy initialized');
        }

        // Arbitrage Strategy
        if (config.arbitrage.enabled) {
            const arbConfig: ArbitrageConfig = {
                name: 'Arbitrage',
                enabled: true,
                tokenMint: TOKENS.SOL,
                baseMint: TOKENS.USDC,
                minProfitPercent: config.arbitrage.minProfitPercent,
                maxTradeSize: config.arbitrage.maxTradeSize,
                pairs: [[TOKENS.SOL, TOKENS.JUP], [TOKENS.SOL, TOKENS.BONK]],
            };
            this.strategies.push(
                new ArbitrageStrategy(arbConfig, this.priceMonitor, this.jupiterClient)
            );
            logger.info('Arbitrage Strategy initialized');
        }
    }

    /**
     * Display wallet status
     */
    async displayStatus(): Promise<void> {
        const state = await this.walletManager.getWalletState();

        logger.info('=== Wallet Status ===');
        logger.info(`Address: ${state.publicKey.toBase58()}`);
        logger.info(`SOL Balance: ${state.solBalance.toFixed(4)} SOL`);

        if (state.tokens.length > 0) {
            logger.info('Token Balances:');
            for (const token of state.tokens) {
                if (token.uiBalance > 0) {
                    logger.info(`  ${token.mint.slice(0, 8)}...: ${token.uiBalance}`);
                }
            }
        }

        // Display strategy stats
        logger.info('=== Strategy Stats ===');
        for (const strategy of this.strategies) {
            const stats = strategy.getStats();
            logger.info(`${stats.name}: ${JSON.stringify(stats)}`);
        }
    }

    /**
     * Run a single analysis cycle for all strategies
     */
    async runAnalysisCycle(): Promise<void> {
        logger.debug('Running analysis cycle...');

        for (const strategy of this.strategies) {
            if (!strategy.isEnabled()) continue;

            try {
                const signal = await strategy.analyze();

                if (signal.action !== 'HOLD' && signal.confidence >= 60) {
                    logger.info(`[${strategy.getName()}] Signal: ${signal.action}`, {
                        confidence: signal.confidence,
                        reason: signal.reason,
                    });

                    // Execute if confidence is high enough
                    if (signal.confidence >= 70) {
                        await strategy.execute(signal, config.trading.dryRun);
                    }
                } else {
                    logger.debug(`[${strategy.getName()}] ${signal.reason}`);
                }
            } catch (error) {
                logger.error(`[${strategy.getName()}] Error: ${error}`);
            }
        }
    }

    /**
     * Main run loop
     */
    async run(): Promise<void> {
        logger.info('==========================================');
        logger.info('  EkkoSol - Solana AI Trading Agent');
        logger.info('==========================================');

        // Validate configuration
        if (!validateConfig()) {
            logger.error('Invalid configuration. Exiting.');
            process.exit(1);
        }

        printConfigSummary();

        // Display initial wallet status
        await this.displayStatus();

        // Start price monitoring
        const tokensToMonitor = [TOKENS.SOL, TOKENS.JUP, TOKENS.BONK, TOKENS.USDC];
        this.priceMonitor.startMonitoring(tokensToMonitor, config.intervals.priceUpdate);

        // Wait for initial price data
        logger.info('Waiting for initial price data...');
        await new Promise(resolve => setTimeout(resolve, 5000));

        this.isRunning = true;
        logger.info('Starting main trading loop...');

        // Main loop
        while (this.isRunning) {
            try {
                await this.runAnalysisCycle();
            } catch (error) {
                logger.error(`Main loop error: ${error}`);
            }

            // Wait before next cycle
            await new Promise(resolve =>
                setTimeout(resolve, config.intervals.strategyCheck)
            );
        }
    }

    /**
     * Stop the bot gracefully
     */
    stop(): void {
        logger.info('Stopping EkkoSol...');
        this.isRunning = false;
        this.priceMonitor.stopMonitoring();
    }
}

// Main execution
async function main(): Promise<void> {
    const bot = new EkkoSol();

    // Handle graceful shutdown
    process.on('SIGINT', () => {
        logger.info('Received SIGINT, shutting down...');
        bot.stop();
        process.exit(0);
    });

    process.on('SIGTERM', () => {
        logger.info('Received SIGTERM, shutting down...');
        bot.stop();
        process.exit(0);
    });

    // Run the bot
    await bot.run();
}

// Start
main().catch((error) => {
    logger.error(`Fatal error: ${error}`);
    process.exit(1);
});
