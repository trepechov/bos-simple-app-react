# AntHeater UI

A React-based web interface for monitoring and configuring Bitcoin miners (Antminer/Braiins OS) on your local network.

## Features

- **Real-time Monitoring**: Live hashrate, power consumption, efficiency, temperature, and fan status via WebSocket subscriptions
- **Configuration**: Adjust power target, fan speed, hot temperature, and dangerous temperature thresholds
- **GraphQL Integration**: Communicates directly with the miner's GraphQL API
- **Session Management**: Secure login with session cookie handling

## Screenshots

### IP Connection

![IP Connection](screenshots/Screenshot%201.png)

### Login

![Login](screenshots/Screenshot%202.png)

### Miner Status

![Miner Status](screenshots/Screenshot%203.png)

### Configuration

![Configuration](screenshots/Screenshot%204.png)

## Getting Started

### Prerequisites

- Node.js 18+ (recommended)
- A Bitcoin miner running Braiins OS with GraphQL API enabled

### Installation

```bash
npm install
```

### Development

```bash
npm run dev
```

The app will start at `http://localhost:5173`

### Configuration

Update the proxy target in `vite.config.ts` to match your miner's IP address:

```typescript
proxy: {
  "/graphql": {
    target: "http://YOUR_MINER_IP",
    changeOrigin: true,
    secure: false,
    ws: true,
  },
}
```

### Build

```bash
npm run build
```

## Tech Stack

- **React 19** with TypeScript
- **Vite** for development and building
- **Apollo Client 4** for GraphQL queries, mutations, and subscriptions
- **graphql-ws** for WebSocket subscriptions

## API Endpoints

The app communicates with the miner via:

- **HTTP**: `http://<miner-ip>/graphql` for mutations (login, configuration)
- **WebSocket**: `ws://<miner-ip>/graphql` for real-time subscriptions

## License

MIT
