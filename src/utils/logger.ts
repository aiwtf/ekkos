/**
 * Logger Utility - Structured logging for the trading bot
 */

export enum LogLevel {
    DEBUG = 0,
    INFO = 1,
    WARN = 2,
    ERROR = 3,
}

const LOG_COLORS = {
    DEBUG: '\x1b[36m',  // Cyan
    INFO: '\x1b[32m',   // Green
    WARN: '\x1b[33m',   // Yellow
    ERROR: '\x1b[31m',  // Red
    RESET: '\x1b[0m',
};

class Logger {
    private level: LogLevel;
    private prefix: string;

    constructor(prefix: string = 'EkkoSol') {
        this.prefix = prefix;
        const envLevel = process.env.LOG_LEVEL?.toUpperCase() || 'INFO';
        this.level = LogLevel[envLevel as keyof typeof LogLevel] ?? LogLevel.INFO;
    }

    private formatTimestamp(): string {
        return new Date().toISOString();
    }

    private log(level: LogLevel, levelName: string, message: string, data?: any): void {
        if (level < this.level) return;

        const timestamp = this.formatTimestamp();
        const color = LOG_COLORS[levelName as keyof typeof LOG_COLORS];
        const reset = LOG_COLORS.RESET;

        const formattedMessage = `${color}[${timestamp}] [${this.prefix}] [${levelName}]${reset} ${message}`;

        console.log(formattedMessage);
        if (data) {
            console.log(JSON.stringify(data, null, 2));
        }
    }

    debug(message: string, data?: any): void {
        this.log(LogLevel.DEBUG, 'DEBUG', message, data);
    }

    info(message: string, data?: any): void {
        this.log(LogLevel.INFO, 'INFO', message, data);
    }

    warn(message: string, data?: any): void {
        this.log(LogLevel.WARN, 'WARN', message, data);
    }

    error(message: string, data?: any): void {
        this.log(LogLevel.ERROR, 'ERROR', message, data);
    }

    /**
     * Log a trade action
     */
    trade(action: 'BUY' | 'SELL' | 'HOLD', details: any): void {
        const emoji = action === 'BUY' ? '🟢' : action === 'SELL' ? '🔴' : '⚪';
        this.info(`${emoji} [TRADE] ${action}`, details);
    }

    /**
     * Log a dry run trade (not executed)
     */
    dryRun(action: string, details: any): void {
        this.info(`🔶 [DRY RUN] ${action}`, details);
    }

    setLevel(level: LogLevel): void {
        this.level = level;
    }
}

export const logger = new Logger();
