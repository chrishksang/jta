/**
 * MySQL Parser - Extract and normalize MySQL query data
 */

/**
 * Parse a MySQL record and extract relevant information
 * @param {Object} record - Raw MySQL record from tcpdump
 * @returns {Object} - Normalized MySQL query data
 */
export function parseMySQLRecord(record) {
    const { timestamp, layers = {} } = record;

    // Extract query from layers
    const queryArray = layers.mysql_query || [];
    const query = (queryArray[0] || '').trim();

    // Extract timestamp from layers if not at top level
    const frameTimeEpoch = layers.frame_time_epoch?.[0];
    const ts = frameTimeEpoch ? parseFloat(frameTimeEpoch) : (timestamp ? parseInt(timestamp) / 1000 : Date.now() / 1000);

    // Parse query type
    const queryType = extractQueryType(query);

    // Extract tables
    const tables = extractTables(query, queryType);

    // Extract columns
    const columns = extractColumns(query, queryType);

    // Check for joins
    const joins = extractJoins(query);

    // Check for subqueries
    const hasSubquery = query.toLowerCase().includes('select') &&
        (query.match(/\(\s*select/gi) || []).length > 0;

    return {
        timestamp: ts,
        query,
        queryLength: query.length,
        queryType,
        tables,
        columns,
        joins,
        hasSubquery,
        hasWhere: /\bwhere\b/i.test(query),
        hasOrderBy: /\border\s+by\b/i.test(query),
        hasGroupBy: /\bgroup\s+by\b/i.test(query),
        hasLimit: /\blimit\b/i.test(query),
        complexity: calculateComplexity(query, joins, hasSubquery)
    };
}

/**
 * Extract query type (SELECT, INSERT, UPDATE, DELETE, etc.)
 */
function extractQueryType(query) {
    const normalized = query.trim().toUpperCase();

    if (normalized.startsWith('SELECT')) return 'SELECT';
    if (normalized.startsWith('INSERT')) return 'INSERT';
    if (normalized.startsWith('UPDATE')) return 'UPDATE';
    if (normalized.startsWith('DELETE')) return 'DELETE';
    if (normalized.startsWith('REPLACE')) return 'REPLACE';
    if (normalized.startsWith('CREATE')) return 'CREATE';
    if (normalized.startsWith('ALTER')) return 'ALTER';
    if (normalized.startsWith('DROP')) return 'DROP';
    if (normalized.startsWith('TRUNCATE')) return 'TRUNCATE';
    if (normalized.startsWith('SHOW')) return 'SHOW';
    if (normalized.startsWith('DESCRIBE') || normalized.startsWith('DESC')) return 'DESCRIBE';
    if (normalized.startsWith('EXPLAIN')) return 'EXPLAIN';
    if (normalized.startsWith('SET')) return 'SET';
    if (normalized.startsWith('BEGIN') || normalized.startsWith('START')) return 'TRANSACTION';
    if (normalized.startsWith('COMMIT')) return 'COMMIT';
    if (normalized.startsWith('ROLLBACK')) return 'ROLLBACK';

    return 'OTHER';
}

/**
 * Extract table names from query
 */
function extractTables(query, queryType) {
    const tables = new Set();
    const normalized = query.replace(/\s+/g, ' ').trim();

    // FROM clause
    const fromMatch = normalized.match(/\bFROM\s+([a-zA-Z_][a-zA-Z0-9_]*(?:\s*,\s*[a-zA-Z_][a-zA-Z0-9_]*)*)/i);
    if (fromMatch) {
        fromMatch[1].split(',').forEach(t => tables.add(t.trim().split(/\s+/)[0]));
    }

    // JOIN clauses
    const joinMatches = normalized.matchAll(/\bJOIN\s+([a-zA-Z_][a-zA-Z0-9_]*)/gi);
    for (const match of joinMatches) {
        tables.add(match[1]);
    }

    // UPDATE table
    if (queryType === 'UPDATE') {
        const updateMatch = normalized.match(/\bUPDATE\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
        if (updateMatch) tables.add(updateMatch[1]);
    }

    // INSERT INTO table
    if (queryType === 'INSERT' || queryType === 'REPLACE') {
        const insertMatch = normalized.match(/\bINTO\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
        if (insertMatch) tables.add(insertMatch[1]);
    }

    // DELETE FROM table
    if (queryType === 'DELETE') {
        const deleteMatch = normalized.match(/\bFROM\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
        if (deleteMatch) tables.add(deleteMatch[1]);
    }

    return Array.from(tables);
}

/**
 * Extract column names from query
 */
function extractColumns(query, queryType) {
    const columns = new Set();

    if (queryType === 'SELECT') {
        // Check for SELECT *
        if (/SELECT\s+\*/i.test(query)) {
            columns.add('*');
            return Array.from(columns);
        }

        // Extract column names from SELECT clause
        const selectMatch = query.match(/SELECT\s+([\s\S]+?)\s+FROM/i);
        if (selectMatch) {
            const colPart = selectMatch[1];
            // Split by comma, handling functions
            const parts = colPart.split(/,(?![^(]*\))/);
            parts.forEach(p => {
                // Extract column name or alias
                const cleaned = p.trim().split(/\s+(?:as\s+)?/i).pop();
                if (cleaned && !cleaned.includes('(')) {
                    columns.add(cleaned.replace(/[`'"]/g, ''));
                }
            });
        }
    }

    // WHERE clause columns
    const whereMatches = query.matchAll(/\b([a-zA-Z_][a-zA-Z0-9_.]*)\s*(?:=|!=|<>|>|<|>=|<=|LIKE|IN|IS)\b/gi);
    for (const match of whereMatches) {
        const col = match[1];
        if (!['AND', 'OR', 'NOT', 'NULL'].includes(col.toUpperCase())) {
            columns.add(col);
        }
    }

    return Array.from(columns);
}

/**
 * Extract JOIN information from query
 */
function extractJoins(query) {
    const joins = [];
    const joinPattern = /\b((?:INNER|LEFT|RIGHT|FULL|CROSS|OUTER)?\s*JOIN)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+(?:AS\s+)?([a-zA-Z_][a-zA-Z0-9_]*)?\s*(?:ON\s+(.+?))?(?=\s+(?:INNER|LEFT|RIGHT|FULL|CROSS|OUTER)?\s*JOIN|\s+WHERE|\s+GROUP|\s+ORDER|\s+LIMIT|$)/gi;

    let match;
    while ((match = joinPattern.exec(query)) !== null) {
        joins.push({
            type: match[1].trim().toUpperCase(),
            table: match[2],
            alias: match[3] || null,
            condition: match[4] ? match[4].trim() : null
        });
    }

    // Simpler fallback
    if (joins.length === 0) {
        const simpleMatches = query.matchAll(/\b((?:INNER|LEFT|RIGHT|FULL|CROSS)?\s*JOIN)\s+([a-zA-Z_][a-zA-Z0-9_]*)/gi);
        for (const m of simpleMatches) {
            joins.push({
                type: m[1].trim().toUpperCase(),
                table: m[2],
                alias: null,
                condition: null
            });
        }
    }

    return joins;
}

/**
 * Calculate query complexity score
 */
function calculateComplexity(query, joins, hasSubquery) {
    let score = 1;

    score += joins.length * 2;
    if (hasSubquery) score += 3;
    if (/\bGROUP\s+BY\b/i.test(query)) score += 1;
    if (/\bHAVING\b/i.test(query)) score += 1;
    if (/\bUNION\b/i.test(query)) score += 2;
    if (/\bDISTINCT\b/i.test(query)) score += 1;

    return score;
}

/**
 * Process an array of MySQL records for analytics
 * @param {Array} records - Array of { type: 'mysql', data: {...} }
 * @returns {Object} - Aggregated analytics data
 */
export function analyzeMySQLData(records) {
    const mysqlRecords = records
        .filter(r => r.type === 'mysql')
        .map(r => parseMySQLRecord(r.data))
        .filter(r => r.query && r.query.length > 0);

    return {
        totalQueries: mysqlRecords.length,
        records: mysqlRecords,
        queryTypeDistribution: computeQueryTypeDistribution(mysqlRecords),
        timeSeries: computeTimeSeries(mysqlRecords),
        topTables: computeTopTables(mysqlRecords),
        queryLengthDistribution: computeQueryLengthDistribution(mysqlRecords),
        columnAccess: computeColumnAccess(mysqlRecords),
        queryPatterns: computeQueryPatterns(mysqlRecords),
        joinAnalysis: computeJoinAnalysis(mysqlRecords),
        complexQueries: computeComplexQueries(mysqlRecords),
        indexHints: computeIndexHints(mysqlRecords)
    };
}

function computeQueryTypeDistribution(records) {
    const counts = {};
    records.forEach(r => {
        counts[r.queryType] = (counts[r.queryType] || 0) + 1;
    });
    return Object.entries(counts)
        .map(([type, count]) => ({ type, count }))
        .sort((a, b) => b.count - a.count);
}

function computeTimeSeries(records) {
    if (records.length === 0) return [];

    const buckets = {};
    records.forEach(r => {
        const second = Math.floor(r.timestamp);
        buckets[second] = (buckets[second] || 0) + 1;
    });

    return Object.entries(buckets)
        .map(([ts, count]) => ({ timestamp: parseInt(ts), count }))
        .sort((a, b) => a.timestamp - b.timestamp);
}

function computeTopTables(records) {
    const counts = {};
    records.forEach(r => {
        r.tables.forEach(table => {
            counts[table] = (counts[table] || 0) + 1;
        });
    });
    return Object.entries(counts)
        .map(([table, count]) => ({ table, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
}

function computeQueryLengthDistribution(records) {
    const buckets = {
        '<100': 0,
        '100-200': 0,
        '200-500': 0,
        '500-1000': 0,
        '>1000': 0
    };

    records.forEach(r => {
        const len = r.queryLength;
        if (len < 100) buckets['<100']++;
        else if (len < 200) buckets['100-200']++;
        else if (len < 500) buckets['200-500']++;
        else if (len < 1000) buckets['500-1000']++;
        else buckets['>1000']++;
    });

    return Object.entries(buckets)
        .map(([range, count]) => ({ range, count }))
        .filter(b => b.count > 0);
}

function computeColumnAccess(records) {
    const counts = {};
    records.forEach(r => {
        r.columns.forEach(col => {
            if (col !== '*') {
                counts[col] = (counts[col] || 0) + 1;
            }
        });
    });
    return Object.entries(counts)
        .map(([column, count]) => ({ column, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
}

function computeQueryPatterns(records) {
    const patterns = {};

    records.forEach(r => {
        // Create a pattern by normalizing the query
        let pattern = r.query
            .replace(/\s+/g, ' ')
            .replace(/=\s*'[^']*'/g, "= '?'")
            .replace(/=\s*"[^"]*"/g, '= "?"')
            .replace(/=\s*\d+/g, '= ?')
            .replace(/IN\s*\([^)]+\)/gi, 'IN (?)')
            .trim();

        if (pattern.length > 100) {
            pattern = pattern.substring(0, 100) + '...';
        }

        if (!patterns[pattern]) {
            patterns[pattern] = { pattern, count: 0, tables: new Set() };
        }
        patterns[pattern].count++;
        r.tables.forEach(t => patterns[pattern].tables.add(t));
    });

    return Object.values(patterns)
        .map(p => ({ ...p, tables: Array.from(p.tables) }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
}

function computeJoinAnalysis(records) {
    const joinPairs = {};

    records.forEach(r => {
        if (r.joins.length > 0 && r.tables.length > 0) {
            const baseTable = r.tables[0];
            r.joins.forEach(j => {
                const pair = [baseTable, j.table].sort().join(' ↔ ');
                if (!joinPairs[pair]) {
                    joinPairs[pair] = { pair, count: 0, joinTypes: {} };
                }
                joinPairs[pair].count++;
                joinPairs[pair].joinTypes[j.type] = (joinPairs[pair].joinTypes[j.type] || 0) + 1;
            });
        }
    });

    return Object.values(joinPairs)
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
}

function computeComplexQueries(records) {
    return records
        .filter(r => r.complexity >= 3)
        .sort((a, b) => b.complexity - a.complexity)
        .slice(0, 20)
        .map(r => ({
            query: r.query.length > 200 ? r.query.substring(0, 200) + '...' : r.query,
            complexity: r.complexity,
            tables: r.tables,
            joins: r.joins.length,
            hasSubquery: r.hasSubquery
        }));
}

function computeIndexHints(records) {
    const hints = [];

    // Find WHERE clauses without apparent indexes
    const tableColumnUsage = {};

    records.forEach(r => {
        if (r.hasWhere && r.tables.length > 0) {
            const table = r.tables[0];
            r.columns.forEach(col => {
                if (col !== '*' && !col.includes('.')) {
                    const key = `${table}.${col}`;
                    if (!tableColumnUsage[key]) {
                        tableColumnUsage[key] = { table, column: col, count: 0 };
                    }
                    tableColumnUsage[key].count++;
                }
            });
        }
    });

    // Suggest indexes for frequently used columns in WHERE clauses
    return Object.values(tableColumnUsage)
        .filter(t => t.count >= 3)
        .sort((a, b) => b.count - a.count)
        .slice(0, 20)
        .map(t => ({
            table: t.table,
            column: t.column,
            queryCount: t.count,
            suggestion: `CREATE INDEX idx_${t.table}_${t.column} ON ${t.table}(${t.column});`
        }));
}
