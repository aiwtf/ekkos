# EkkoSol - Solana AI Trading Agent

🚀 Automated trading bot for Solana blockchain with DCA, Swing Trading, and Arbitrage strategies.

## Features

- **DCA Strategy**: Dollar-cost averaging for steady accumulation
- **Swing Trading**: RSI-based overbought/oversold detection
- **Arbitrage**: Triangular arbitrage opportunity scanning
- **Jupiter Integration**: Best swap routing across Solana DEXs
- **Dry Run Mode**: Safe testing without real trades

## Quick Start

```bash
# Install dependencies
npm install

# Setup test wallet (Devnet)
npm run setup:test

# Run the bot
npm run dev
```

## Configuration

Copy `.env.example` to `.env` and configure:

| Variable | Description |
|----------|-------------|
| `SOLANA_PRIVATE_KEY` | Your wallet private key (Base58) |
| `SOLANA_RPC_URL` | RPC endpoint |
| `DRY_RUN` | Set to `true` for simulation mode |

## Strategies

| Strategy | Risk | Description |
|----------|------|-------------|
| DCA | Low | Buys at regular intervals |
| Swing | Medium | RSI-based entry/exit |
| Arbitrage | High | Cross-DEX price differences |

## Project Structure

```
src/
├── wallet/         # Wallet management
├── dex/            # DEX integrations (Jupiter)
├── strategies/     # Trading strategies
├── utils/          # Logging utilities
└── index.ts        # Main entry point
```

## Warning

⚠️ Cryptocurrency trading carries significant risk. Always test with `DRY_RUN=true` first.

## License

MIT
