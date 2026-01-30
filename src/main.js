/**
 * JSONL Traffic Analyzer - Main Application
 */

import './styles.css';
import { parseJSONL, formatFileSize, formatNumber } from './parsers/jsonl.js';
import { analyzeRedisData } from './parsers/redis.js';
import { analyzeMySQLData } from './parsers/mysql.js';
import {
    createPieChart,
    createBarChart,
    createLineChart,
    createStackedAreaChart,
    createTable,
    formatTimestamp,
    destroyAllCharts
} from './components/charts.js';

// State
let currentData = null;
let redisAnalytics = null;
let mysqlAnalytics = null;
let detectedType = null;
let timeStats = null;

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initFileUpload();
    initCopyButtons();
});

// Global copy function for cheatsheet
window.copyCode = async function (btn) {
    const code = btn.previousElementSibling.textContent;
    try {
        await navigator.clipboard.writeText(code);
        btn.innerHTML = '✅';
        btn.classList.add('copied');
        setTimeout(() => {
            btn.innerHTML = '📋';
            btn.classList.remove('copied');
        }, 1500);
    } catch (err) {
        console.error('Failed to copy:', err);
    }
};

function initCopyButtons() {
    // Copy buttons in cheatsheet are handled by the global copyCode function
    // This function exists for any additional initialization if needed
}

// ========================================
// Theme Management
// ========================================

function initTheme() {
    const themeToggle = document.getElementById('theme-toggle');
    const savedTheme = localStorage.getItem('theme');

    if (savedTheme) {
        document.documentElement.setAttribute('data-theme', savedTheme);
    }

    themeToggle?.addEventListener('click', () => {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

        let newTheme;
        if (currentTheme === 'dark') {
            newTheme = 'light';
        } else if (currentTheme === 'light') {
            newTheme = 'dark';
        } else {
            // No explicit theme set, toggle from system preference
            newTheme = prefersDark ? 'light' : 'dark';
        }

        document.documentElement.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);

        // Refresh charts for new colors
        if (currentData) {
            setTimeout(() => renderDashboard(), 100);
        }
    });
}

// ========================================
// File Upload
// ========================================

function initFileUpload() {
    const dropzone = document.getElementById('dropzone');
    const fileInput = document.getElementById('file-input');

    // Click to upload
    dropzone?.addEventListener('click', () => fileInput?.click());

    // File input change
    fileInput?.addEventListener('change', (e) => {
        if (e.target.files?.length) {
            handleFiles(Array.from(e.target.files));
        }
    });

    // Drag and drop
    dropzone?.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('drag-over');
    });

    dropzone?.addEventListener('dragleave', () => {
        dropzone.classList.remove('drag-over');
    });

    dropzone?.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('drag-over');

        if (e.dataTransfer?.files?.length) {
            handleFiles(Array.from(e.dataTransfer.files));
        }
    });
}

async function handleFiles(files) {
    const fileInfo = document.getElementById('file-info');
    const dashboard = document.getElementById('dashboard');

    // Show loading state
    fileInfo.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
    fileInfo.classList.add('visible');

    // Clear previous data
    currentData = null;
    redisAnalytics = null;
    mysqlAnalytics = null;
    detectedType = null;
    timeStats = null;
    destroyAllCharts();

    try {
        // Read and parse all files
        const allRecords = [];
        const fileDetails = [];

        for (const file of files) {
            const content = await readFile(file);
            const parsed = parseJSONL(content);

            allRecords.push(...parsed.records);
            fileDetails.push({
                name: file.name,
                size: formatFileSize(file.size),
                type: parsed.type,
                redis: parsed.stats.redis,
                mysql: parsed.stats.mysql,
                errors: parsed.errors.length
            });
        }

        currentData = { records: allRecords, files: fileDetails };

        // Determine detected type
        const hasRedis = allRecords.some(r => r.type === 'redis');
        const hasMySQL = allRecords.some(r => r.type === 'mysql');

        if (hasRedis && !hasMySQL) {
            detectedType = 'redis';
        } else if (hasMySQL && !hasRedis) {
            detectedType = 'mysql';
        } else if (hasRedis && hasMySQL) {
            detectedType = 'mixed';
        }

        // Analyze data
        if (hasRedis) {
            redisAnalytics = analyzeRedisData(allRecords);
        }

        if (hasMySQL) {
            mysqlAnalytics = analyzeMySQLData(allRecords);
        }

        // Calculate time stats
        timeStats = calculateTimeStats(allRecords);

        // Display file info with time stats
        renderFileInfo(fileDetails, timeStats);

        // Show dashboard with appropriate content
        dashboard?.classList.remove('hidden');
        updateDashboardVisibility();
        renderDashboard();

        // Hide cheatsheet once file is loaded
        const cheatsheet = document.getElementById('cheatsheet');
        if (cheatsheet) {
            cheatsheet.style.display = 'none';
        }

    } catch (error) {
        console.error('Error processing files:', error);
        fileInfo.innerHTML = `
      <div class="empty-state">
        <span class="empty-state-icon">❌</span>
        <p>Error processing files: ${error.message}</p>
      </div>
    `;
    }
}

function readFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsText(file);
    });
}

function calculateTimeStats(records) {
    if (records.length === 0) return null;

    let minTime = Infinity;
    let maxTime = -Infinity;

    records.forEach(r => {
        let ts;
        if (r.type === 'redis') {
            ts = r.data.ts;
        } else if (r.type === 'mysql') {
            const layers = r.data.layers || {};
            const frameTimeEpoch = layers.frame_time_epoch?.[0];
            ts = frameTimeEpoch ? parseFloat(frameTimeEpoch) : (r.data.timestamp ? parseInt(r.data.timestamp) / 1000 : null);
        }

        if (ts && isFinite(ts)) {
            minTime = Math.min(minTime, ts);
            maxTime = Math.max(maxTime, ts);
        }
    });

    if (!isFinite(minTime) || !isFinite(maxTime)) return null;

    const durationSec = maxTime - minTime;

    return {
        startTime: new Date(minTime * 1000),
        endTime: new Date(maxTime * 1000),
        durationSec,
        durationFormatted: formatDuration(durationSec)
    };
}

function formatDuration(seconds) {
    if (seconds < 1) {
        return `${(seconds * 1000).toFixed(0)}ms`;
    } else if (seconds < 60) {
        return `${seconds.toFixed(2)}s`;
    } else if (seconds < 3600) {
        const mins = Math.floor(seconds / 60);
        const secs = (seconds % 60).toFixed(0);
        return `${mins}m ${secs}s`;
    } else {
        const hours = Math.floor(seconds / 3600);
        const mins = Math.floor((seconds % 3600) / 60);
        return `${hours}h ${mins}m`;
    }
}

function renderFileInfo(files, timeStats) {
    const fileInfo = document.getElementById('file-info');

    let html = files.map(f => `
    <div class="file-info-item">
      <span class="file-name">${f.name}</span>
      <span class="file-meta">
        ${f.size}
        <span class="file-type-badge ${f.type}">${f.type.toUpperCase()}</span>
        ${f.redis > 0 ? `<span class="text-error">${formatNumber(f.redis)} Redis</span>` : ''}
        ${f.mysql > 0 ? `<span class="text-accent">${formatNumber(f.mysql)} MySQL</span>` : ''}
        ${f.errors > 0 ? `<span class="text-warning">${f.errors} errors</span>` : ''}
      </span>
    </div>
  `).join('');

    // Add time stats
    if (timeStats) {
        html += `
    <div class="time-stats">
      <div class="time-stat">
        <span class="time-stat-label">Start</span>
        <span class="time-stat-value">${timeStats.startTime.toLocaleString()}</span>
      </div>
      <div class="time-stat">
        <span class="time-stat-label">End</span>
        <span class="time-stat-value">${timeStats.endTime.toLocaleString()}</span>
      </div>
      <div class="time-stat">
        <span class="time-stat-label">Duration</span>
        <span class="time-stat-value">${timeStats.durationFormatted}</span>
      </div>
    </div>
    `;
    }

    fileInfo.innerHTML = html;
    fileInfo.classList.add('visible');
}

// ========================================
// Dashboard Visibility (hide tabs, show only detected type)
// ========================================

function updateDashboardVisibility() {
    const redisDashboard = document.getElementById('redis-dashboard');
    const mysqlDashboard = document.getElementById('mysql-dashboard');
    const tabNav = document.querySelector('.tab-nav');

    // Hide tab navigation - we auto-detect the type
    if (tabNav) {
        tabNav.style.display = 'none';
    }

    // Show only the relevant dashboard
    if (detectedType === 'redis') {
        redisDashboard?.classList.add('active');
        redisDashboard?.classList.remove('hidden');
        mysqlDashboard?.classList.remove('active');
        mysqlDashboard?.classList.add('hidden');
    } else if (detectedType === 'mysql') {
        mysqlDashboard?.classList.add('active');
        mysqlDashboard?.classList.remove('hidden');
        redisDashboard?.classList.remove('active');
        redisDashboard?.classList.add('hidden');
    } else {
        // Mixed - show both (could add a toggle later)
        redisDashboard?.classList.add('active');
        redisDashboard?.classList.remove('hidden');
        mysqlDashboard?.classList.add('active');
        mysqlDashboard?.classList.remove('hidden');
    }
}

// ========================================
// Dashboard Rendering
// ========================================

function renderDashboard() {
    renderSummaryCards();

    if (detectedType === 'redis' || detectedType === 'mixed') {
        renderRedisCharts();
        renderRedisTables();
    }

    if (detectedType === 'mysql' || detectedType === 'mixed') {
        renderMySQLCharts();
        renderMySQLTables();
    }
}

function renderSummaryCards() {
    const container = document.getElementById('summary-cards');
    if (!container) return;

    const cards = [];

    if (redisAnalytics && (detectedType === 'redis' || detectedType === 'mixed')) {
        cards.push({
            value: formatNumber(redisAnalytics.totalCommands),
            label: 'Total Commands'
        });
        cards.push({
            value: redisAnalytics.commandDistribution[0]?.command || '-',
            label: 'Top Command'
        });
        cards.push({
            value: formatNumber(redisAnalytics.topKeys.length),
            label: 'Unique Keys'
        });
        cards.push({
            value: formatNumber(redisAnalytics.largestPayloads[0]?.size || 0),
            label: 'Largest Payload (bytes)'
        });
    }

    if (mysqlAnalytics && (detectedType === 'mysql' || detectedType === 'mixed')) {
        cards.push({
            value: formatNumber(mysqlAnalytics.totalQueries),
            label: 'Total Queries'
        });
        cards.push({
            value: mysqlAnalytics.queryTypeDistribution[0]?.type || '-',
            label: 'Top Query Type'
        });
        cards.push({
            value: formatNumber(mysqlAnalytics.topTables.length),
            label: 'Tables Accessed'
        });
        cards.push({
            value: formatNumber(mysqlAnalytics.complexQueries.length),
            label: 'Complex Queries'
        });
    }

    container.innerHTML = cards.map(card => `
    <div class="summary-card">
      <p class="summary-card-value">${card.value}</p>
      <p class="summary-card-label">${card.label}</p>
    </div>
  `).join('');
}

// ========================================
// Redis Charts
// ========================================

function renderRedisCharts() {
    if (!redisAnalytics) return;

    // Command Distribution (Pie)
    createPieChart('redis-cmd-dist',
        redisAnalytics.commandDistribution.slice(0, 8).map(d => ({
            label: d.command,
            value: d.count
        }))
    );

    // Time Series - Stacked Area Chart by command type
    renderRedisStackedTimeSeries();

    // Top Keys (Bar)
    createBarChart('redis-top-keys',
        redisAnalytics.topKeys.slice(0, 10).map(d => ({
            label: d.key.length > 20 ? d.key.substring(0, 20) + '...' : d.key,
            value: d.count
        })),
        { horizontal: true }
    );

    // Key Prefixes (Bar)
    createBarChart('redis-key-prefixes',
        redisAnalytics.keyPrefixes.map(d => ({
            label: d.prefix,
            value: d.count
        }))
    );

    // Source IPs (Pie)
    createPieChart('redis-source-ips',
        redisAnalytics.sourceIps.map(d => ({
            label: d.ip,
            value: d.count
        }))
    );

    // TTL Distribution (Bar)
    createBarChart('redis-ttl-dist',
        redisAnalytics.ttlDistribution.map(d => ({
            label: d.range,
            value: d.count
        }))
    );
}

function renderRedisStackedTimeSeries() {
    if (!redisAnalytics || redisAnalytics.records.length === 0) return;

    const records = redisAnalytics.records;

    // Get top 6 commands for the stacked chart
    const topCommands = redisAnalytics.commandDistribution.slice(0, 6).map(d => d.command);

    // Group by time bucket (second)
    const timeBuckets = {};
    records.forEach(r => {
        const bucket = Math.floor(r.timestamp);
        if (!timeBuckets[bucket]) {
            timeBuckets[bucket] = {};
            topCommands.forEach(cmd => timeBuckets[bucket][cmd] = 0);
            timeBuckets[bucket]['Other'] = 0;
        }
        if (topCommands.includes(r.command)) {
            timeBuckets[bucket][r.command]++;
        } else {
            timeBuckets[bucket]['Other']++;
        }
    });

    // Sort by timestamp
    const sortedTimes = Object.keys(timeBuckets).map(Number).sort((a, b) => a - b);
    const labels = sortedTimes.map(ts => formatTimestamp(ts));

    // Create datasets for each command
    const allCommands = [...topCommands];
    if (Object.values(timeBuckets).some(b => b['Other'] > 0)) {
        allCommands.push('Other');
    }

    const datasets = allCommands.map(cmd => ({
        label: cmd,
        data: sortedTimes.map(ts => timeBuckets[ts][cmd] || 0)
    }));

    createStackedAreaChart('redis-time-series', labels, datasets);
}

function renderRedisTables() {
    if (!redisAnalytics) return;

    // Largest Payloads
    createTable('redis-largest-payloads',
        [
            { key: 'key', label: 'Key', truncate: true },
            { key: 'command', label: 'Command' },
            { key: 'size', label: 'Size (bytes)', type: 'number' },
            { key: 'preview', label: 'Preview', type: 'code' }
        ],
        redisAnalytics.largestPayloads
    );

    // Lock Analysis
    createTable('redis-lock-analysis',
        [
            { key: 'key', label: 'Lock Key', truncate: true },
            { key: 'count', label: 'Operations', type: 'number' },
            { key: 'commandsSummary', label: 'Commands' }
        ],
        redisAnalytics.lockAnalysis.map(l => ({
            ...l,
            commandsSummary: Object.entries(l.commands).map(([k, v]) => `${k}:${v}`).join(', ')
        }))
    );

    // Lua Scripts
    createTable('redis-lua-scripts',
        [
            { key: 'key', label: 'Key' },
            { key: 'keyCount', label: 'Key Count' },
            { key: 'script', label: 'Script', type: 'code' }
        ],
        redisAnalytics.luaScripts
    );

    // Hot Keys
    createTable('redis-hot-keys',
        [
            { key: 'key', label: 'Key', truncate: true },
            { key: 'count', label: 'Access Count', type: 'number' },
            { key: 'score', label: 'Heat Score' }
        ],
        redisAnalytics.hotKeys
    );
}

// ========================================
// MySQL Charts
// ========================================

function renderMySQLCharts() {
    if (!mysqlAnalytics) return;

    // Query Type Distribution (Pie)
    createPieChart('mysql-query-types',
        mysqlAnalytics.queryTypeDistribution.slice(0, 8).map(d => ({
            label: d.type,
            value: d.count
        }))
    );

    // Time Series (Line)
    const timeSeries = mysqlAnalytics.timeSeries;
    if (timeSeries.length > 0) {
        createLineChart('mysql-time-series',
            timeSeries.map(d => ({
                label: formatTimestamp(d.timestamp),
                value: d.count
            })),
            { datasetLabel: 'Queries/sec' }
        );
    }

    // Top Tables (Bar)
    createBarChart('mysql-top-tables',
        mysqlAnalytics.topTables.slice(0, 10).map(d => ({
            label: d.table,
            value: d.count
        })),
        { horizontal: true }
    );

    // Column Access (Bar) - moved to where query length was
    createBarChart('mysql-column-access',
        mysqlAnalytics.columnAccess.slice(0, 10).map(d => ({
            label: d.column,
            value: d.count
        }))
    );
}

function renderMySQLTables() {
    if (!mysqlAnalytics) return;

    // Query Patterns
    createTable('mysql-query-patterns',
        [
            { key: 'pattern', label: 'Query Pattern', type: 'code' },
            { key: 'count', label: 'Count', type: 'number' },
            { key: 'tablesList', label: 'Tables' }
        ],
        mysqlAnalytics.queryPatterns.map(p => ({
            ...p,
            tablesList: p.tables.join(', ')
        }))
    );

    // Join Analysis
    createTable('mysql-join-analysis',
        [
            { key: 'pair', label: 'Table Pair' },
            { key: 'count', label: 'Join Count', type: 'number' },
            { key: 'typesSummary', label: 'Join Types' }
        ],
        mysqlAnalytics.joinAnalysis.map(j => ({
            ...j,
            typesSummary: Object.entries(j.joinTypes).map(([k, v]) => `${k}:${v}`).join(', ')
        }))
    );

    // Complex Queries
    createTable('mysql-complex-queries',
        [
            { key: 'query', label: 'Query', type: 'code' },
            { key: 'complexity', label: 'Complexity', type: 'number' },
            { key: 'joins', label: 'Joins', type: 'number' },
            { key: 'tablesList', label: 'Tables' }
        ],
        mysqlAnalytics.complexQueries.map(q => ({
            ...q,
            tablesList: q.tables.join(', ')
        }))
    );

    // Index Hints
    createTable('mysql-index-hints',
        [
            { key: 'table', label: 'Table' },
            { key: 'column', label: 'Column' },
            { key: 'queryCount', label: 'Query Count', type: 'number' },
            { key: 'suggestion', label: 'Suggested Index', type: 'code' }
        ],
        mysqlAnalytics.indexHints
    );
}
