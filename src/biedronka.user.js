// ==UserScript==
// @name         Biedronka scanner
// @namespace    scanner
// @version      0.1
// @description  Pobieranie paragonów pdf z moja.biedronka.pl
// @updateURL    https://github.com/IgorWalkowiak/paragoniq-scanners/raw/refs/heads/master/src/biedronka.user.js
// @downloadURL  https://github.com/IgorWalkowiak/paragoniq-scanners/raw/refs/heads/master/src/biedronka.user.js
// @match        https://moja.biedronka.pl/panel/paragons*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const API_URL = '/panel/ajax/paragons';
    const DOWNLOAD_URL = '/panel/download/';

    const panel = document.createElement('div');

    Object.assign(panel.style, {
        position: 'fixed',
        top: '20px',
        right: '20px',
        zIndex: '999999',
        background: '#fff',
        color: '#222',
        padding: '18px',
        border: '1px solid #ccc',
        borderRadius: '12px',
        width: '380px',
        maxHeight: '80vh',
        overflowY: 'auto',
        boxShadow: '0 4px 20px #0003',
        font: '14px Arial'
    });

    panel.innerHTML = `
        <h3 style="margin-top:0">🧾 Biedronka Receipts</h3>

        <button id="scan" style="padding:10px;width:100%">
            Skanuj paragony
        </button>

        <div id="status" style="margin:12px 0">
            Gotowy
        </div>

        <div id="summary"></div>

        <button id="downloadAll"
            style="padding:10px;width:100%;margin-top:10px"
            disabled>
            Pobierz wszystkie PDF
        </button>

        <div id="results" style="margin-top:15px"></div>
    `;

    document.body.appendChild(panel);

    const $ = id => panel.querySelector('#' + id);

    let receipts = [];
    let downloaded = [];

    function formatSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024)
            return (bytes / 1024).toFixed(2) + ' KB';

        return (bytes / 1024 / 1024).toFixed(2) + ' MB';
    }

    function formatDate(date) {
        return new Date(date).toLocaleString('pl-PL');
    }

    async function fetchReceiptList() {
        const response = await fetch(API_URL, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: new URLSearchParams({})
        });

        if (!response.ok) {
            throw new Error('HTTP ' + response.status);
        }

        return await response.json();
    }

    async function fetchPDF(receipt) {
        const response = await fetch(
            DOWNLOAD_URL + encodeURIComponent(receipt.Id),
            {
                credentials: 'same-origin'
            }
        );

        if (!response.ok) {
            throw new Error('HTTP ' + response.status);
        }

        const blob = await response.blob();

        if (
            blob.type !== 'application/pdf' &&
            !blob.type.includes('octet-stream')
        ) {
            throw new Error('Odpowiedź nie jest PDF: ' + blob.type);
        }

        return blob;
    }

    function renderResults() {
        $('results').innerHTML = '';

        receipts.forEach(receipt => {
            const item = downloaded.find(
                x => x.id === receipt.Id
            );

            const row = document.createElement('div');

            row.style.cssText =
                'border-top:1px solid #ddd;padding:10px 0';

            row.innerHTML = `
                <strong>${receipt.Number}</strong>
                <span style="float:right">
                    ${receipt.TotalValue.toFixed(2)} zł
                </span>
                <div style="font-size:12px;color:#666;margin:4px 0">
                    ${formatDate(receipt.DateTime)}
                </div>
                <div class="size" style="font-size:12px">
                    ${item ? formatSize(item.size) : 'Nie pobrano'}
                </div>
                <button class="download" style="margin-top:5px">
                    Pobierz PDF
                </button>
            `;

            row.querySelector('.download').onclick = async () => {
                await downloadOne(receipt);
            };

            $('results').appendChild(row);
        });
    }

    function updateSummary() {
        const totalSize = downloaded.reduce(
            (sum, item) => sum + item.size, 0
        );

        $('summary').innerHTML = `
            <div><strong>Paragony:</strong> ${receipts.length}</div>
            <div><strong>Pobrane:</strong> ${downloaded.length}</div>
            <div><strong>Łączny rozmiar:</strong>
                ${formatSize(totalSize)}
            </div>
        `;
    }

    async function downloadOne(receipt) {
        $('status').textContent =
            'Pobieranie paragonu ' + receipt.Number + '...';

        try {
            const blob = await fetchPDF(receipt);

            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');

            a.href = url;
            a.download = `paragon_${receipt.Id}.pdf`;
            a.click();

            setTimeout(() => URL.revokeObjectURL(url), 10000);

            downloaded = downloaded.filter(
                x => x.id !== receipt.Id
            );

            downloaded.push({
                id: receipt.Id,
                size: blob.size
            });

            renderResults();
            updateSummary();

            $('status').textContent = 'Pobrano paragon ' + receipt.Number;

        } catch (error) {
            $('status').textContent =
                'Błąd pobierania: ' + error.message;
        }
    }

    $('scan').onclick = async () => {
        $('status').textContent = 'Pobieranie listy...';
        $('results').innerHTML = '';
        receipts = [];
        downloaded = [];

        try {
            const data = await fetchReceiptList();

            receipts = data.Receipts || [];

            $('status').textContent =
                `Znaleziono ${receipts.length} paragonów. ` +
                `Stron: ${data.NumberOfPages}`;

            $('downloadAll').disabled = receipts.length === 0;

            renderResults();
            updateSummary();

        } catch (error) {
            $('status').textContent =
                'Błąd: ' + error.message;
        }
    };

    $('downloadAll').onclick = async () => {
        $('downloadAll').disabled = true;

        for (const receipt of receipts) {
            if (downloaded.some(x => x.id === receipt.Id)) {
                continue;
            }

            await downloadOne(receipt);

            // Krótka przerwa między pobraniami
            await new Promise(resolve => setTimeout(resolve, 300));
        }

        $('status').textContent = 'Zakończono pobieranie!';
        $('downloadAll').disabled = false;
    };

})();
