/**
 * Configuration Management
 * Loads and validates trading bot configuration from environment
 */

import * as dotenv from 'dotenv';
import { TradingConfig } from './wallet/types';
import { logger } from './utils/logger';

// Load .env file
dotenv.config();

/**
 * Get environment variable with default value
 */
function getEnv(key: string, defaultValue: string = ''): string {
    return process.env[key] || defaultValue;
}

/**
 * Get numeric environment variable
 */
function getEnvNumber(key: string, defaultValue: number): number {
    const value = process.env[key];
    if (!value) return defaultValue;
    const parsed = parseFloat(value);
    return isNaN(parsed) ? defaultValue : parsed;
}

/**
 * Get boolean environment variable
 */
function getEnvBoolean(key: string, defaultValue: boolean): boolean {
    const value = process.env[key]?.toLowerCase();
    if (value === 'true' || value === '1') return true;
    if (value === 'false' || value === '0') return false;
    return defaultValue;
}

/**
 * Application configuration
 */
export const config = {
    // Solana Connection
    solana: {
        privateKey: getEnv('SOLANA_PRIVATE_KEY'),
        rpcUrl: getEnv('SOLANA_RPC_URL', 'https://api.mainnet-beta.solana.com'),
        network: getEnv('SOLANA_NETWORK', 'mainnet-beta'),
    },

    // Trading Settings
    trading: {
        dryRun: getEnvBoolean('DRY_RUN', true),
        maxTradeSizePercent: getEnvNumber('MAX_TRADE_SIZE_PERCENT', 25),
        stopLossPercent: getEnvNumber('STOP_LOSS_PERCENT', 10),
        takeProfitPercent: getEnvNumber('TAKE_PROFIT_PERCENT', 20),
    } as TradingConfig,

    // DCA Strategy
    dca: {
        enabled: getEnvBoolean('DCA_ENABLED', true),
        intervalHours: getEnvNumber('DCA_INTERVAL_HOURS', 24),
        amountSol: getEnvNumber('DCA_AMOUNT_SOL', 0.05),
    },

    // Swing Trading Strategy
    swing: {
        enabled: getEnvBoolean('SWING_ENABLED', true),
        rsiOversold: getEnvNumber('RSI_OVERSOLD', 30),
        rsiOverbought: getEnvNumber('RSI_OVERBOUGHT', 70),
        smaPeriod: getEnvNumber('SMA_PERIOD', 20),
    },

    // Arbitrage Strategy
    arbitrage: {
        enabled: getEnvBoolean('ARBITRAGE_ENABLED', false),
        minProfitPercent: getEnvNumber('MIN_PROFIT_PERCENT', 0.5),
        maxTradeSize: getEnvNumber('ARB_MAX_TRADE_SIZE', 0.1),
    },

    // Notifications
    telegram: {
        botToken: getEnv('TELEGRAM_BOT_TOKEN'),
        chatId: getEnv('TELEGRAM_CHAT_ID'),
    },

    // Logging
    logLevel: getEnv('LOG_LEVEL', 'info'),

    // Monitoring intervals
    intervals: {
        priceUpdate: getEnvNumber('PRICE_UPDATE_INTERVAL_MS', 60000),    // 1 minute
        strategyCheck: getEnvNumber('STRATEGY_CHECK_INTERVAL_MS', 300000), // 5 minutes
    },
};

/**
 * Validate configuration
 */
export function validateConfig(): boolean {
    const errors: string[] = [];

    if (!config.solana.privateKey) {
        errors.push('SOLANA_PRIVATE_KEY is required');
    }

    if (!config.solana.rpcUrl) {
        errors.push('SOLANA_RPC_URL is required');
    }

    if (config.dca.amountSol <= 0) {
        errors.push('DCA_AMOUNT_SOL must be positive');
    }

    if (config.swing.rsiOversold >= config.swing.rsiOverbought) {
        errors.push('RSI_OVERSOLD must be less than RSI_OVERBOUGHT');
    }

    if (errors.length > 0) {
        for (const error of errors) {
            logger.error(`Config error: ${error}`);
        }
        return false;
    }

    return true;
}

/**
 * Print configuration summary
 */
export function printConfigSummary(): void {
    logger.info('=== EkkoSol Configuration ===');
    logger.info(`Network: ${config.solana.network}`);
    logger.info(`Dry Run: ${config.trading.dryRun}`);
    logger.info(`DCA Enabled: ${config.dca.enabled}`);
    logger.info(`Swing Enabled: ${config.swing.enabled}`);
    logger.info(`Arbitrage Enabled: ${config.arbitrage.enabled}`);
    logger.info('=============================');
}
