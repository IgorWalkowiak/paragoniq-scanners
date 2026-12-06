// ==UserScript==
// @name         Lidl scanner
// @namespace    scanner
// @version      0.1
// @description  Pobieranie paragonów html z lidl.pl
// @updateURL    https://github.com/IgorWalkowiak/paragoniq-scanners/raw/refs/heads/master/src/lidl.user.js
// @downloadURL  https://github.com/IgorWalkowiak/paragoniq-scanners/raw/refs/heads/master/src/lidl.user.js
// @match        https://www.lidl.pl/mre*
// @match        https://www.lidl.pl/mla*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const API_URL =
        'https://www.lidl.pl/mre/api/v1/tickets';

    const DELAY = 700;

    let receiptIds = [];

    // Pobieranie listy ID z odpowiedzi API - test update
    function extractReceiptIds(data) {
        const ids = new Set();

        function search(obj) {
            if (obj === null || obj === undefined) return;

            if (typeof obj === 'string') {
                if (/^\d{20,30}$/.test(obj)) {
                    ids.add(obj);
                }
                return;
            }

            if (Array.isArray(obj)) {
                for (const item of obj) {
                    search(item);
                }
                return;
            }

            if (typeof obj === 'object') {
                for (const value of Object.values(obj)) {
                    search(value);
                }
            }
        }

        search(data);

        return [...ids];
    }

    // Pobieranie listy paragonów z API

    async function fetchReceiptList() {
        const allIds = new Set();
        let page = 1;

        while (true) {
            const url = `${API_URL}?country=PL&page=${page}`;

            status.textContent =
                `Pobieranie listy paragonów...\nStrona: ${page}`;

            const response = await fetch(url, {
                method: 'GET',
                credentials: 'include',
                headers: {
                    'Accept': 'application/json'
                }
            });

            if (!response.ok) {
                throw new Error(
                    `Błąd pobierania listy: HTTP ${response.status}, strona ${page}`
                );
            }

            const data = await response.json();

            const ids = extractReceiptIds(data);

            if (ids.length === 0) {
                break;
            }

            const previousCount = allIds.size;

            ids.forEach(id => allIds.add(id));

            // Zabezpieczenie przed nieskończoną pętlą
            if (allIds.size === previousCount) {
                break;
            }

            page++;
        }

        return [...allIds];
    }

    // Wyszukiwanie HTML paragonu w odpowiedzi API
    function findReceiptHtml(data) {
        if (!data || typeof data !== 'object') return null;

        if (
            typeof data.htmlPrintedReceipt === 'string' &&
            data.htmlPrintedReceipt.trim()
        ) {
            return data.htmlPrintedReceipt;
        }

        for (const value of Object.values(data)) {
            if (value && typeof value === 'object') {
                const found = findReceiptHtml(value);
                if (found) return found;
            }
        }

        return null;
    }

    function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // Pobieranie pojedynczego paragonu
    async function fetchReceipt(id) {
        const url =
            API_URL + '/' + encodeURIComponent(id) +
            '?country=PL&languageCode=pl-PL';

        const response = await fetch(url, {
            method: 'GET',
            credentials: 'include',
            headers: {
                'Accept': 'application/json'
            }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const text = await response.text();

        let data;

        try {
            data = JSON.parse(text);
        } catch (e) {
            throw new Error(
                'API nie zwróciło JSON: ' + text.slice(0, 100)
            );
        }

        const html = findReceiptHtml(data);

        if (!html) {
            throw new Error(
                'Nie znaleziono htmlPrintedReceipt. Odpowiedź: ' +
                JSON.stringify(data).slice(0, 300)
            );
        }

        return html;
    }

    // Pobieranie pliku HTML
    function downloadHtml(id, html) {
        const blob = new Blob(
            [html],
            { type: 'text/html;charset=utf-8' }
        );

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');

        a.href = url;
        a.download = `lidl_${id}.html`;

        document.body.appendChild(a);
        a.click();
        a.remove();

        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    // Panel
    const panel = document.createElement('div');

    panel.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        z-index: 999999;
        background: white;
        color: #222;
        border: 1px solid #aaa;
        border-radius: 8px;
        padding: 14px;
        width: 260px;
        box-shadow: 0 2px 12px #0003;
        font: 14px Arial, sans-serif;
    `;

    panel.innerHTML = `
        <div style="font-weight:bold;margin-bottom:10px">
            Lidl – pobieranie paragonów 5.0
        </div>

        <button id="lidl-scan"
            style="width:100%;padding:8px;margin-bottom:6px">
            Pobierz listę paragonów
        </button>

        <button id="lidl-download"
            style="width:100%;padding:8px" disabled>
            Pobierz wszystkie HTML
        </button>

        <div id="lidl-status"
            style="margin-top:10px;white-space:pre-line">
            Kliknij „Pobierz listę paragonów”.
        </div>
    `;

    document.body.appendChild(panel);

    const status = panel.querySelector('#lidl-status');
    const scanButton = panel.querySelector('#lidl-scan');
    const downloadButton = panel.querySelector('#lidl-download');

    // Pobieranie listy
    scanButton.addEventListener('click', async () => {
        scanButton.disabled = true;
        downloadButton.disabled = true;

        status.textContent = 'Pobieranie listy paragonów z API...';

        try {
            receiptIds = await fetchReceiptList();

            status.textContent =
                `Znaleziono paragonów: ${receiptIds.length}`;

            downloadButton.disabled = receiptIds.length === 0;

        } catch (error) {
            receiptIds = [];

            status.textContent =
                'Błąd pobierania listy:\n' + error.message;

            console.error(error);

        } finally {
            scanButton.disabled = false;
        }
    });

    // Pobieranie wszystkich paragonów
    downloadButton.addEventListener('click', async () => {
        if (!receiptIds.length) return;

        scanButton.disabled = true;
        downloadButton.disabled = true;

        let success = 0;
        let errors = 0;

        for (let i = 0; i < receiptIds.length; i++) {
            const id = receiptIds[i];

            status.textContent =
                `Pobieranie ${i + 1}/${receiptIds.length}\n` +
                `ID: ${id}\n` +
                `Pobrano: ${success}, błędy: ${errors}`;

            try {
                const html = await fetchReceipt(id);

                downloadHtml(id, html);
                success++;

            } catch (error) {
                errors++;

                console.error(
                    `Błąd pobierania paragonu ${id}:`,
                    error
                );
            }

            await sleep(DELAY);
        }

        status.textContent =
            `Zakończono!\n` +
            `Pobrano: ${success}\n` +
            `Błędy: ${errors}`;

        scanButton.disabled = false;
        downloadButton.disabled = false;
    });

})();
