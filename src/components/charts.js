/**
 * Chart Components - Chart.js wrapper functions for visualizations
 */

import Chart from 'chart.js/auto';

// Store chart instances for cleanup
const chartInstances = {};

// Get CSS custom properties for chart colors
function getChartColors() {
    const style = getComputedStyle(document.documentElement);
    return [
        style.getPropertyValue('--chart-1').trim() || '#3b82f6',
        style.getPropertyValue('--chart-2').trim() || '#10b981',
        style.getPropertyValue('--chart-3').trim() || '#f59e0b',
        style.getPropertyValue('--chart-4').trim() || '#ef4444',
        style.getPropertyValue('--chart-5').trim() || '#8b5cf6',
        style.getPropertyValue('--chart-6').trim() || '#ec4899',
        style.getPropertyValue('--chart-7').trim() || '#06b6d4',
        style.getPropertyValue('--chart-8').trim() || '#84cc16'
    ];
}

function getTextColor() {
    const style = getComputedStyle(document.documentElement);
    return style.getPropertyValue('--color-text-secondary').trim() || '#475569';
}

function getBorderColor() {
    const style = getComputedStyle(document.documentElement);
    return style.getPropertyValue('--color-border').trim() || '#e2e8f0';
}

/**
 * Destroy existing chart instance
 */
function destroyChart(canvasId) {
    if (chartInstances[canvasId]) {
        chartInstances[canvasId].destroy();
        delete chartInstances[canvasId];
    }
}

/**
 * Create a pie chart
 */
export function createPieChart(canvasId, data, options = {}) {
    destroyChart(canvasId);

    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    const colors = getChartColors();
    const textColor = getTextColor();

    const chart = new Chart(canvas, {
        type: 'pie',
        data: {
            labels: data.map(d => d.label),
            datasets: [{
                data: data.map(d => d.value),
                backgroundColor: colors.slice(0, data.length),
                borderWidth: 2,
                borderColor: 'rgba(255,255,255,0.8)'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: {
                    position: 'right',
                    labels: {
                        color: textColor,
                        padding: 15,
                        font: { size: 12 }
                    }
                },
                tooltip: {
                    callbacks: {
                        label: (context) => {
                            const total = context.dataset.data.reduce((a, b) => a + b, 0);
                            const percentage = ((context.parsed / total) * 100).toFixed(1);
                            return `${context.label}: ${context.parsed.toLocaleString()} (${percentage}%)`;
                        }
                    }
                }
            },
            ...options
        }
    });

    chartInstances[canvasId] = chart;
    return chart;
}

/**
 * Create a bar chart
 */
export function createBarChart(canvasId, data, options = {}) {
    destroyChart(canvasId);

    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    const colors = getChartColors();
    const textColor = getTextColor();
    const borderColor = getBorderColor();

    const chart = new Chart(canvas, {
        type: 'bar',
        data: {
            labels: data.map(d => d.label),
            datasets: [{
                label: options.datasetLabel || 'Count',
                data: data.map(d => d.value),
                backgroundColor: colors[0],
                borderColor: colors[0],
                borderWidth: 1,
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            indexAxis: options.horizontal ? 'y' : 'x',
            plugins: {
                legend: {
                    display: false
                }
            },
            scales: {
                x: {
                    grid: {
                        color: borderColor
                    },
                    ticks: {
                        color: textColor,
                        maxRotation: 45,
                        font: { size: 11 }
                    }
                },
                y: {
                    grid: {
                        color: borderColor
                    },
                    ticks: {
                        color: textColor,
                        font: { size: 11 }
                    },
                    beginAtZero: true
                }
            },
            ...options
        }
    });

    chartInstances[canvasId] = chart;
    return chart;
}

/**
 * Create a line chart (time series)
 */
export function createLineChart(canvasId, data, options = {}) {
    destroyChart(canvasId);

    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    const colors = getChartColors();
    const textColor = getTextColor();
    const borderColor = getBorderColor();

    const chart = new Chart(canvas, {
        type: 'line',
        data: {
            labels: data.map(d => d.label),
            datasets: [{
                label: options.datasetLabel || 'Count',
                data: data.map(d => d.value),
                borderColor: colors[0],
                backgroundColor: colors[0] + '20',
                fill: true,
                tension: 0.3,
                pointRadius: data.length > 50 ? 0 : 3,
                pointHoverRadius: 5
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            interaction: {
                intersect: false,
                mode: 'index'
            },
            plugins: {
                legend: {
                    display: false
                }
            },
            scales: {
                x: {
                    grid: {
                        color: borderColor
                    },
                    ticks: {
                        color: textColor,
                        maxTicksLimit: 10,
                        font: { size: 11 }
                    }
                },
                y: {
                    grid: {
                        color: borderColor
                    },
                    ticks: {
                        color: textColor,
                        font: { size: 11 }
                    },
                    beginAtZero: true
                }
            },
            ...options
        }
    });

    chartInstances[canvasId] = chart;
    return chart;
}

/**
 * Create a stacked area chart (for multiple data series)
 */
export function createStackedAreaChart(canvasId, labels, datasets, options = {}) {
    destroyChart(canvasId);

    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    const colors = getChartColors();
    const textColor = getTextColor();
    const borderColor = getBorderColor();

    const chartDatasets = datasets.map((ds, i) => ({
        label: ds.label,
        data: ds.data,
        borderColor: colors[i % colors.length],
        backgroundColor: colors[i % colors.length] + '80',
        fill: true,
        tension: 0.3,
        pointRadius: labels.length > 50 ? 0 : 2,
        pointHoverRadius: 4
    }));

    const chart = new Chart(canvas, {
        type: 'line',
        data: {
            labels,
            datasets: chartDatasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            interaction: {
                intersect: false,
                mode: 'index'
            },
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        color: textColor,
                        padding: 10,
                        font: { size: 11 }
                    }
                }
            },
            scales: {
                x: {
                    grid: {
                        color: borderColor
                    },
                    ticks: {
                        color: textColor,
                        maxTicksLimit: 10,
                        font: { size: 11 }
                    }
                },
                y: {
                    stacked: true,
                    grid: {
                        color: borderColor
                    },
                    ticks: {
                        color: textColor,
                        font: { size: 11 }
                    },
                    beginAtZero: true
                }
            },
            ...options
        }
    });

    chartInstances[canvasId] = chart;
    return chart;
}

/**
 * Create an HTML table
 */
export function createTable(containerId, columns, rows, options = {}) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (rows.length === 0) {
        container.innerHTML = `
      <div class="empty-state">
        <span class="empty-state-icon">📭</span>
        <p>No data available</p>
      </div>
    `;
        return;
    }

    const table = document.createElement('table');
    table.className = 'data-table';

    // Header
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    columns.forEach(col => {
        const th = document.createElement('th');
        th.textContent = col.label;
        if (col.width) th.style.width = col.width;
        headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    // Body
    const tbody = document.createElement('tbody');
    const maxRows = options.maxRows || 100;

    rows.slice(0, maxRows).forEach(row => {
        const tr = document.createElement('tr');
        columns.forEach(col => {
            const td = document.createElement('td');
            let value = row[col.key];

            if (col.type === 'code') {
                td.className = 'code-cell-wrapper';

                // Create wrapper for code content and copy button
                const codeWrapper = document.createElement('div');
                codeWrapper.className = 'code-cell-content';

                const codeSpan = document.createElement('span');
                codeSpan.className = 'code-cell';
                codeSpan.textContent = value ?? '-';
                codeSpan.title = value;

                const copyBtn = document.createElement('button');
                copyBtn.className = 'copy-btn';
                copyBtn.innerHTML = '📋';
                copyBtn.title = 'Copy to clipboard';
                copyBtn.onclick = async (e) => {
                    e.stopPropagation();
                    try {
                        await navigator.clipboard.writeText(value);
                        copyBtn.innerHTML = '✅';
                        copyBtn.classList.add('copied');
                        setTimeout(() => {
                            copyBtn.innerHTML = '📋';
                            copyBtn.classList.remove('copied');
                        }, 1500);
                    } catch (err) {
                        console.error('Failed to copy:', err);
                    }
                };

                codeWrapper.appendChild(codeSpan);
                codeWrapper.appendChild(copyBtn);
                td.appendChild(codeWrapper);
            } else if (col.type === 'number') {
                td.className = 'number-cell';
                td.textContent = typeof value === 'number' ? value.toLocaleString() : (value ?? '-');
            } else if (col.truncate) {
                td.className = 'truncate';
                td.title = value;
                td.textContent = value ?? '-';
            } else {
                td.textContent = value ?? '-';
            }

            tr.appendChild(td);
        });
        tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    container.innerHTML = '';
    container.appendChild(table);

    if (rows.length > maxRows) {
        const note = document.createElement('p');
        note.className = 'text-muted';
        note.style.padding = '0.5rem';
        note.style.fontSize = '0.75rem';
        note.textContent = `Showing ${maxRows} of ${rows.length} rows`;
        container.appendChild(note);
    }
}

/**
 * Format timestamp for display
 */
export function formatTimestamp(ts) {
    const date = new Date(ts * 1000);
    return date.toLocaleTimeString();
}

/**
 * Update all charts (for theme changes)
 */
export function updateAllCharts() {
    Object.values(chartInstances).forEach(chart => {
        chart.update();
    });
}

/**
 * Destroy all charts
 */
export function destroyAllCharts() {
    Object.keys(chartInstances).forEach(destroyChart);
}
