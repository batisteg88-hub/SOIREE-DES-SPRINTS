
"use client";

function escapeCSVCell(cell: any): string {
    if (cell === null || cell === undefined) {
        return '""';
    }
    const cellString = String(cell);
    // If the cell contains a quote, a comma, a semicolon, or a newline, enclose it in double quotes.
    if (/[",;\n]/.test(cellString)) {
        // Within a quoted field, a double quote must be escaped by another double quote.
        return `"${cellString.replace(/"/g, '""')}"`;
    }
    return `"${cellString}"`;
}


export function downloadAsCSV(data: any[], filename: string) {
    if (!data || data.length === 0) {
        console.warn("No data to export.");
        // Or show an alert to the user.
        return;
    }

    const headers = Object.keys(data[0]);
    // Use semicolon as separator for better Excel compatibility in some regions.
    const csvContent = [
        headers.join(';'),
        ...data.map(row => headers.map(header => escapeCSVCell(row[header])).join(';'))
    ].join('\n');

    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' }); // \uFEFF for BOM
    const link = document.createElement('a');
    
    if (link.download !== undefined) {
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', filename);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }
}


export function downloadAsJSON(data: any, filename: string) {
    if (!data) {
        console.warn("No data to export.");
        return;
    }

    const jsonContent = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
    const link = document.createElement('a');

    if (link.download !== undefined) {
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', filename);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }
}
