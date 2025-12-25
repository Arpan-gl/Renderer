const logger = window.console ?? { info: () => {}, error: () => {} };

document.addEventListener('DOMContentLoaded', () => {
    const dropZone = document.getElementById('dropZone');
    const fileInput = document.getElementById('fileInput');
    const fileName = document.getElementById('fileName');
    const translateBtn = document.getElementById('translateBtn');
    const targetLangInput = document.getElementById('targetLang');
    const sourceLangInput = document.getElementById('sourceLang');
    const modelInput = document.getElementById('pdfModel');
    const pagesInput = document.getElementById('pages');
    const noTextLayerInput = document.getElementById('noTextLayer');
    const noOptimizeInput = document.getElementById('noOptimize');
    const simpleContextInput = document.getElementById('simpleContext');
    const verboseInput = document.getElementById('verbose');
    const parallelPagesInput = document.getElementById('parallelPages');
    const maxWorkersInput = document.getElementById('maxWorkers');
    const ollamaModelInput = document.getElementById('ollamaModel');
    const ollamaUrlInput = document.getElementById('ollamaUrl');
    const apiKeyInput = document.getElementById('apiKey');
    const progressSection = document.querySelector('.progress-section');
    const progressBar = document.getElementById('progressBar');
    const statusLabel = document.getElementById('status');
    const logContainer = document.getElementById('logContainer');
    const apiCallsValue = document.getElementById('apiCalls');
    const cachedValue = document.getElementById('cached');
    const actionButtons = document.querySelector('.action-buttons');

    if (!dropZone || !fileInput || !translateBtn) {
        logger.error('Required DOM elements missing from page.');
        return;
    }

    const state = {
        currentFile: null,
        downloadButton: null,
        decoder: new TextDecoder(),
    };

    /**
     * Drag-and-drop bindings
     */
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, preventDefaults, false);
        document.body.addEventListener(eventName, preventDefaults, false);
    });

    ['dragenter', 'dragover'].forEach(eventName => {
        dropZone.addEventListener(eventName, () => dropZone.classList.add('dragover'), false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, () => dropZone.classList.remove('dragover'), false);
    });

    dropZone.addEventListener('drop', event => {
        handleFiles(event.dataTransfer?.files ?? []);
    });

    fileInput.addEventListener('change', () => {
        handleFiles(fileInput.files ?? []);
    });

    translateBtn.addEventListener('click', startTranslation);

    function preventDefaults(event) {
        event.preventDefault();
        event.stopPropagation();
    }

    function handleFiles(fileList) {
        if (!fileList || fileList.length === 0) {
            return;
        }
        const [file] = fileList;
        if (!file.name.toLowerCase().endsWith('.pdf')) {
            fileName.textContent = 'Please choose a PDF file';
            translateBtn.disabled = true;
            addLog('Only PDF files are supported right now.', 'error');
            return;
        }
        state.currentFile = file;
        fileName.textContent = file.name;
        translateBtn.disabled = false;
        addLog(`Ready to upload ${file.name}`);
    }

    function resetUiForTranslation() {
        progressSection.style.display = 'block';
        statusLabel.textContent = 'Uploading PDF...';
        progressBar.style.width = '0%';
        logContainer.innerHTML = '';
        apiCallsValue.textContent = '0';
        cachedValue.textContent = '0';
        removeDownloadButton();
    }

    function addLog(message, variant = 'info') {
        if (!logContainer) {
            return;
        }
        const row = document.createElement('div');
        row.className = `log-entry ${variant}`;
        const timestamp = new Date().toLocaleTimeString();
        row.textContent = `[${timestamp}] ${message}`;
        logContainer.appendChild(row);
        logContainer.scrollTop = logContainer.scrollHeight;
        logger.info(message);
    }

    function updateStats(data) {
        if (typeof data.apiCalls === 'number') {
            apiCallsValue.textContent = data.apiCalls.toString();
        }
        if (typeof data.cached === 'number') {
            cachedValue.textContent = data.cached.toString();
        }
    }

    function setProgress(value) {
        const safeValue = Math.max(0, Math.min(100, Number(value) || 0));
        progressBar.style.width = `${safeValue}%`;
    }

    function handleProgressUpdate(data) {
        if (!data || typeof data !== 'object') {
            return;
        }
        if (Object.prototype.hasOwnProperty.call(data, 'progress')) {
            setProgress(data.progress);
        }
        if (typeof data.status === 'string') {
            statusLabel.textContent = data.status;
        }
        updateStats(data);
        if (data.message) {
            addLog(data.message);
        }
        if (data.downloadUrl) {
            addDownloadButton(data.downloadUrl);
        }
    }

    function addDownloadButton(downloadUrl) {
        if (!actionButtons) {
            return;
        }
        if (!state.downloadButton) {
            const button = document.createElement('button');
            button.className = 'primary-btn download-btn';
            button.innerHTML = '<i class="fas fa-download"></i> Download translated PDF';
            actionButtons.innerHTML = '';
            actionButtons.appendChild(button);
            state.downloadButton = button;
        }
        state.downloadButton.onclick = () => {
            window.location.href = downloadUrl;
            addLog('Downloading translated PDF...');
        };
    }

    function removeDownloadButton() {
        if (!actionButtons) {
            return;
        }
        actionButtons.innerHTML = '<p class="muted">Download links will appear here when ready.</p>';
        state.downloadButton = null;
    }

    function buildFormData(file) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('targetLang', targetLangInput.value);
        formData.append('sourceLang', sourceLangInput.value);
        formData.append('model', modelInput.value);
        const pageSelection = pagesInput.value.trim();
        if (pageSelection) {
            formData.append('pages', pageSelection);
        }
        formData.append('noTextLayer', noTextLayerInput.checked);
        formData.append('noOptimize', noOptimizeInput.checked);
        formData.append('simpleContext', simpleContextInput.checked);
        formData.append('verbose', verboseInput.checked);
        if (parallelPagesInput) {
            formData.append('parallelPages', parallelPagesInput.checked);
        }
        if (maxWorkersInput && maxWorkersInput.value) {
            formData.append('maxWorkers', maxWorkersInput.value);
        }
        formData.append('ollamaModel', ollamaModelInput.value);
        formData.append('ollamaUrl', ollamaUrlInput.value);
        const apiKey = apiKeyInput.value.trim();
        if (apiKey) {
            formData.append('apiKey', apiKey);
        }
        return formData;
    }

    async function startTranslation() {
        const file = state.currentFile ?? (fileInput.files?.[0] ?? null);
        if (!file) {
            addLog('Please pick a PDF before starting.', 'error');
            return;
        }
        translateBtn.disabled = true;
        resetUiForTranslation();
        addLog('Uploading PDF and starting translation...');

        try {
            const response = await fetch('/translate-pdf', {
                method: 'POST',
                body: buildFormData(file),
            });

            if (!response.ok || !response.body) {
                throw new Error(`Server responded with status ${response.status}`);
            }

            await readStream(response.body.getReader());
            addLog('Translation stream finished.');
        } catch (error) {
            statusLabel.textContent = 'Error';
            addLog(`Translation failed: ${error.message}`, 'error');
            logger.error('Translation error', error);
        } finally {
            translateBtn.disabled = false;
        }
    }

    async function readStream(reader) {
        let buffer = '';
        while (true) {
            const { done, value } = await reader.read();
            if (done) {
                buffer += state.decoder.decode();
                if (buffer.trim()) {
                    processChunk(buffer);
                }
                break;
            }
            buffer += state.decoder.decode(value, { stream: true });
            buffer = processChunk(buffer);
        }
    }

    function processChunk(chunk) {
        const lines = chunk.split('\n');
        const remainder = lines.pop() ?? '';
        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) {
                continue;
            }
            try {
                const payload = JSON.parse(trimmed);
                handleProgressUpdate(payload);
            } catch (error) {
                addLog(`Received non-JSON update: ${trimmed}`, 'warn');
                logger.error('Failed to parse stream chunk', error);
            }
        }
        return remainder;
    }
});
