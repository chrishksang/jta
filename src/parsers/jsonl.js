/**
 * JSONL Parser - Parse JSONL files and auto-detect format (Redis or MySQL)
 */

/**
 * Parse a JSONL string into an array of parsed records
 * @param {string} content - Raw JSONL file content
 * @returns {Object} - { type: 'redis'|'mysql'|'mixed', records: Array, errors: Array }
 */
export function parseJSONL(content) {
    const lines = content.split('\n').filter(line => line.trim());
    const records = [];
    const errors = [];

    let redisCount = 0;
    let mysqlCount = 0;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        try {
            const parsed = JSON.parse(line);

            // Skip Elasticsearch bulk index metadata lines
            if (parsed.index && parsed.index._index) {
                continue;
            }

            // Detect format
            if (isRedisFormat(parsed)) {
                records.push({ type: 'redis', data: parsed, lineNumber: i + 1 });
                redisCount++;
            } else if (isMySQLFormat(parsed)) {
                records.push({ type: 'mysql', data: parsed, lineNumber: i + 1 });
                mysqlCount++;
            }
        } catch (e) {
            errors.push({ line: i + 1, content: line.substring(0, 100), error: e.message });
        }
    }

    // Determine primary type
    let type = 'mixed';
    if (redisCount > 0 && mysqlCount === 0) type = 'redis';
    else if (mysqlCount > 0 && redisCount === 0) type = 'mysql';

    return { type, records, errors, stats: { redis: redisCount, mysql: mysqlCount } };
}

/**
 * Check if a parsed JSON object is in Redis format
 */
function isRedisFormat(obj) {
    return obj.cmd !== undefined && obj.argv !== undefined;
}

/**
 * Check if a parsed JSON object is in MySQL format
 */
function isMySQLFormat(obj) {
    return obj.layers?.mysql_query !== undefined || obj.timestamp !== undefined && obj.layers !== undefined;
}

/**
 * Parse file size to human readable format
 */
export function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

/**
 * Format a number with commas
 */
export function formatNumber(num) {
    return num.toLocaleString();
}
