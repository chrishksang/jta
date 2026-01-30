# JSONL Traffic Analyzer

A browser-based analytics dashboard for analyzing tcpdump JSONL files containing Redis and MySQL traffic. All processing happens client-side with no server storage.

## Features

### Redis Analytics
- Command distribution chart
- Commands over time trend
- Top keys accessed
- Key prefix analysis
- Source IP breakdown
- TTL distribution
- Largest payloads (big SET values)
- Lock pattern analysis
- Lua script viewer
- Hot key detection

### MySQL Analytics
- Query type distribution (SELECT, INSERT, UPDATE, DELETE)
- Queries over time trend
- Top tables accessed
- Query length distribution
- Column access frequency
- Query pattern analysis
- Join analysis
- Complex query detection
- Index optimization hints

## Getting Started

### Local Development

```bash
npm install
npm run dev
```

### Production Build

```bash
npm run build
npm run preview
```

### Deploy to GitHub Pages

Push to `main` branch - GitHub Actions will automatically build and deploy.

## Data Format

### Redis JSONL
```json
{"ts": 1768925737.984164, "cmd": "SET", "argv": ["key", "value", "px", "30000"], "src": "10.1.163.3:14346", "dst": "10.1.135.7:39971"}
```

### MySQL JSONL
```json
{"timestamp":"1766054519396","layers":{"frame_time_epoch":["1766054519.396277000"],"mysql_query":["SELECT * FROM users WHERE id = 1"]}}
```

## License

MIT
