(() => {
  'use strict';

  const toggle = document.getElementById('toggleEnabled');
  const blocksFound = document.getElementById('blocksFound');
  const cachedBlocks = document.getElementById('cachedBlocks');
  const previewStatus = document.getElementById('previewStatus');
  const refreshBtn = document.getElementById('refreshBtn');
  const clearCacheBtn = document.getElementById('clearCacheBtn');

  function showNotConnected() {
    blocksFound.textContent = '-';
    cachedBlocks.textContent = '-';
    previewStatus.textContent = 'Not connected';
    previewStatus.className = 'status-value off';
  }

  function updateUI(response) {
    if (!response) return;
    blocksFound.textContent = response.blocksFound ?? 0;
    cachedBlocks.textContent = response.cachedBlocks ?? 0;
    toggle.checked = response.enabled;
    previewStatus.textContent = response.enabled ? 'Active' : 'Disabled';
    previewStatus.className = 'status-value' + (response.enabled ? '' : ' off');
  }

  function sendMessage(msg, callback) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs[0]) {
        showNotConnected();
        return;
      }
      chrome.tabs.sendMessage(tabs[0].id, msg, (response) => {
        if (chrome.runtime.lastError) {
          showNotConnected();
          return;
        }
        callback(response);
      });
    });
  }

  sendMessage({ type: 'STATUS' }, updateUI);

  toggle.addEventListener('change', () => {
    sendMessage({ type: 'TOGGLE', enabled: toggle.checked }, updateUI);
  });

  refreshBtn.addEventListener('click', () => {
    sendMessage({ type: 'FORCE_REFRESH' }, updateUI);
  });

  clearCacheBtn.addEventListener('click', () => {
    sendMessage({ type: 'CLEAR_CACHE' }, updateUI);
  });
})();
