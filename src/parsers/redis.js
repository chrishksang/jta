/**
 * Redis Parser - Extract and normalize Redis command data
 */

/**
 * Parse a Redis record and extract relevant information
 * @param {Object} record - Raw Redis record { ts, cmd, argv, src, dst }
 * @returns {Object} - Normalized Redis command data
 */
export function parseRedisRecord(record) {
    const { ts, cmd, argv = [], src, dst } = record;

    // Extract key (usually first argv element for most commands)
    const key = extractKey(cmd, argv);

    // Extract value/payload information
    const payload = extractPayload(cmd, argv);

    // Extract TTL if present (px, ex options)
    const ttl = extractTTL(argv);

    // Parse source IP and port
    const [srcIp, srcPort] = (src || '').split(':');
    const [dstIp, dstPort] = (dst || '').split(':');

    return {
        timestamp: ts,
        command: cmd?.toUpperCase() || 'UNKNOWN',
        key,
        keyPrefix: extractKeyPrefix(key),
        payload,
        payloadSize: payload ? payload.length : 0,
        ttl,
        srcIp,
        srcPort,
        dstIp,
        dstPort,
        argv,
        isLock: isLockCommand(key),
        isLuaScript: cmd?.toUpperCase() === 'EVAL' || cmd?.toUpperCase() === 'EVALSHA'
    };
}

/**
 * Extract the key from Redis command arguments
 */
function extractKey(cmd, argv) {
    if (!argv || argv.length === 0) return null;

    const command = (cmd || '').toUpperCase();

    // Commands where key is first argument
    const keyFirstCommands = [
        'GET', 'SET', 'DEL', 'EXISTS', 'EXPIRE', 'TTL', 'PTTL',
        'INCR', 'DECR', 'INCRBY', 'DECRBY', 'APPEND', 'GETSET',
        'SETNX', 'SETEX', 'PSETEX', 'MSET', 'MSETNX',
        'HGET', 'HSET', 'HDEL', 'HGETALL', 'HMSET', 'HMGET',
        'LPUSH', 'RPUSH', 'LPOP', 'RPOP', 'LRANGE', 'LLEN',
        'SADD', 'SREM', 'SMEMBERS', 'SISMEMBER', 'SCARD',
        'ZADD', 'ZREM', 'ZRANGE', 'ZRANK', 'ZSCORE', 'ZCARD',
        'PFADD', 'PFCOUNT'
    ];

    if (keyFirstCommands.includes(command)) {
        return argv[0];
    }

    // EVAL: key count is argv[1], keys start at argv[2]
    if (command === 'EVAL' || command === 'EVALSHA') {
        const keyCount = parseInt(argv[1], 10);
        if (keyCount > 0 && argv.length > 2) {
            return argv[2]; // Return first key
        }
    }

    return argv[0];
}

/**
 * Extract payload (value being set) from Redis commands
 */
function extractPayload(cmd, argv) {
    const command = (cmd || '').toUpperCase();

    if (command === 'SET' && argv.length >= 2) {
        return argv[1];
    }

    if (command === 'HSET' && argv.length >= 3) {
        return argv[2];
    }

    if ((command === 'LPUSH' || command === 'RPUSH') && argv.length >= 2) {
        return argv.slice(1).join(', ');
    }

    if (command === 'EVAL' && argv.length >= 1) {
        return argv[0]; // Lua script
    }

    return null;
}

/**
 * Extract TTL from command arguments (px, ex, pxat, exat)
 */
function extractTTL(argv) {
    if (!argv) return null;

    for (let i = 0; i < argv.length - 1; i++) {
        const opt = (argv[i] || '').toLowerCase();
        const value = parseInt(argv[i + 1], 10);

        if (opt === 'px' && !isNaN(value)) {
            return { type: 'px', value, ms: value };
        }
        if (opt === 'ex' && !isNaN(value)) {
            return { type: 'ex', value, ms: value * 1000 };
        }
    }

    return null;
}

/**
 * Extract key prefix (text before first underscore or colon)
 */
function extractKeyPrefix(key) {
    if (!key) return 'unknown';

    // Try underscore first
    const underscoreIndex = key.indexOf('_');
    if (underscoreIndex > 0 && underscoreIndex < 30) {
        return key.substring(0, underscoreIndex);
    }

    // Try colon
    const colonIndex = key.indexOf(':');
    if (colonIndex > 0 && colonIndex < 30) {
        return key.substring(0, colonIndex);
    }

    // Return first 20 chars if no delimiter found
    return key.length > 20 ? key.substring(0, 20) : key;
}

/**
 * Check if this is a lock-related command
 */
function isLockCommand(key) {
    if (!key) return false;
    const lowerKey = key.toLowerCase();
    return lowerKey.includes('lock') || lowerKey.includes('semaphore') || lowerKey.includes('mutex');
}

/**
 * Process an array of Redis records for analytics
 * @param {Array} records - Array of { type: 'redis', data: {...} }
 * @returns {Object} - Aggregated analytics data
 */
export function analyzeRedisData(records) {
    const redisRecords = records
        .filter(r => r.type === 'redis')
        .map(r => parseRedisRecord(r.data));

    return {
        totalCommands: redisRecords.length,
        records: redisRecords,
        commandDistribution: computeCommandDistribution(redisRecords),
        timeSeries: computeTimeSeries(redisRecords),
        topKeys: computeTopKeys(redisRecords),
        keyPrefixes: computeKeyPrefixes(redisRecords),
        sourceIps: computeSourceIps(redisRecords),
        ttlDistribution: computeTTLDistribution(redisRecords),
        largestPayloads: computeLargestPayloads(redisRecords),
        lockAnalysis: computeLockAnalysis(redisRecords),
        luaScripts: computeLuaScripts(redisRecords),
        hotKeys: computeHotKeys(redisRecords)
    };
}

function computeCommandDistribution(records) {
    const counts = {};
    records.forEach(r => {
        counts[r.command] = (counts[r.command] || 0) + 1;
    });
    return Object.entries(counts)
        .map(([command, count]) => ({ command, count }))
        .sort((a, b) => b.count - a.count);
}

function computeTimeSeries(records) {
    if (records.length === 0) return [];

    // Group by second
    const buckets = {};
    records.forEach(r => {
        const second = Math.floor(r.timestamp);
        buckets[second] = (buckets[second] || 0) + 1;
    });

    const sorted = Object.entries(buckets)
        .map(([ts, count]) => ({ timestamp: parseInt(ts), count }))
        .sort((a, b) => a.timestamp - b.timestamp);

    return sorted;
}

function computeTopKeys(records) {
    const counts = {};
    records.forEach(r => {
        if (r.key) {
            counts[r.key] = (counts[r.key] || 0) + 1;
        }
    });
    return Object.entries(counts)
        .map(([key, count]) => ({ key, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
}

function computeKeyPrefixes(records) {
    const counts = {};
    records.forEach(r => {
        if (r.keyPrefix) {
            counts[r.keyPrefix] = (counts[r.keyPrefix] || 0) + 1;
        }
    });
    return Object.entries(counts)
        .map(([prefix, count]) => ({ prefix, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 15);
}

function computeSourceIps(records) {
    const counts = {};
    records.forEach(r => {
        if (r.srcIp) {
            counts[r.srcIp] = (counts[r.srcIp] || 0) + 1;
        }
    });
    return Object.entries(counts)
        .map(([ip, count]) => ({ ip, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10);
}

function computeTTLDistribution(records) {
    const buckets = {
        '<1s': 0,
        '1-10s': 0,
        '10-60s': 0,
        '1-5m': 0,
        '5-30m': 0,
        '>30m': 0,
        'no ttl': 0
    };

    records.forEach(r => {
        if (!r.ttl) {
            buckets['no ttl']++;
        } else {
            const ms = r.ttl.ms;
            if (ms < 1000) buckets['<1s']++;
            else if (ms < 10000) buckets['1-10s']++;
            else if (ms < 60000) buckets['10-60s']++;
            else if (ms < 300000) buckets['1-5m']++;
            else if (ms < 1800000) buckets['5-30m']++;
            else buckets['>30m']++;
        }
    });

    return Object.entries(buckets)
        .map(([range, count]) => ({ range, count }))
        .filter(b => b.count > 0);
}

function computeLargestPayloads(records) {
    return records
        .filter(r => r.payload && r.payloadSize > 0)
        .sort((a, b) => b.payloadSize - a.payloadSize)
        .slice(0, 20)
        .map(r => ({
            key: r.key,
            command: r.command,
            size: r.payloadSize,
            preview: r.payload.substring(0, 100) + (r.payload.length > 100 ? '...' : '')
        }));
}

function computeLockAnalysis(records) {
    const locks = records.filter(r => r.isLock);
    const lockKeys = {};

    locks.forEach(r => {
        if (!lockKeys[r.key]) {
            lockKeys[r.key] = { key: r.key, count: 0, commands: {} };
        }
        lockKeys[r.key].count++;
        lockKeys[r.key].commands[r.command] = (lockKeys[r.key].commands[r.command] || 0) + 1;
    });

    return Object.values(lockKeys)
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
}

function computeLuaScripts(records) {
    return records
        .filter(r => r.isLuaScript)
        .slice(0, 20)
        .map(r => ({
            key: r.key,
            script: r.payload ? r.payload.substring(0, 200) : '',
            keyCount: r.argv[1] || '0'
        }));
}

function computeHotKeys(records) {
    const keyCounts = {};
    records.forEach(r => {
        if (r.key) {
            keyCounts[r.key] = (keyCounts[r.key] || 0) + 1;
        }
    });

    // Calculate average and std dev
    const counts = Object.values(keyCounts);
    if (counts.length === 0) return [];

    const avg = counts.reduce((a, b) => a + b, 0) / counts.length;
    const stdDev = Math.sqrt(counts.reduce((sum, c) => sum + Math.pow(c - avg, 2), 0) / counts.length);

    // Hot keys are those with count > avg + 2*stdDev
    const threshold = avg + 2 * stdDev;

    return Object.entries(keyCounts)
        .filter(([, count]) => count > threshold)
        .map(([key, count]) => ({ key, count, score: ((count - avg) / stdDev).toFixed(2) }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
}
