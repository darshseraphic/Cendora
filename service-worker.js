// Open Cendora in Chrome's persistent side panel when its toolbar icon is clicked.
async function enableSidePanelAction() {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (error) {
    console.error("Could not enable the Cendora side panel action.", error);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void enableSidePanelAction();
});

// Also configure on service-worker startup so the behavior is restored reliably.
void enableSidePanelAction();

let creatingOffscreen = null;
let resolveOffscreenReady = null;

async function ensureOffscreenDocument() {
  const offscreenUrl = chrome.runtime.getURL("offscreen.html");
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [offscreenUrl]
  });
  if (contexts.length > 0) return;

  if (!creatingOffscreen) {
    creatingOffscreen = (async () => {
      let timeoutId;
      const ready = new Promise((resolve, reject) => {
        resolveOffscreenReady = resolve;
        timeoutId = setTimeout(() => reject(new Error("The audio engine did not start. Reload the extension and try again.")), 10000);
      });

      try {
        await chrome.offscreen.createDocument({
          url: "offscreen.html",
          reasons: ["AUDIO_PLAYBACK"],
          justification: "Keep selected music playing when the Cendora side panel is closed."
        });
        await ready;
      } finally {
        clearTimeout(timeoutId);
        resolveOffscreenReady = null;
      }
    })().finally(() => {
      creatingOffscreen = null;
    });
  }

  await creatingOffscreen;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "OFFSCREEN_READY") {
    resolveOffscreenReady?.();
    return;
  }

  // chrome.storage is not exposed inside offscreen documents. Proxy storage
  // operations from offscreen.js through this service-worker listener.
  if (message?.target === "service-worker-storage") {
    (async () => {
      switch (message.operation) {
        case "get": {
          const result = await chrome.storage.local.get(message.keys || []);
          sendResponse({ ok: true, result });
          break;
        }
        case "set": {
          await chrome.storage.local.set(message.items || {});
          sendResponse({ ok: true });
          break;
        }
        default:
          throw new Error(`Unknown storage operation: ${message.operation || "(empty)"}`);
      }
    })().catch((error) => {
      sendResponse({ ok: false, error: error?.message || "Extension storage request failed." });
    });
    return true;
  }

  if (message?.target !== "service-worker") return;

  (async () => {
    await ensureOffscreenDocument();
    const response = await chrome.runtime.sendMessage({
      target: "offscreen",
      type: "PLAYER_COMMAND",
      command: message.command,
      payload: message.payload || {}
    });

    if (!response) {
      throw new Error("The audio engine did not respond. Close and reopen the Cendora side panel.");
    }
    sendResponse(response);
  })().catch((error) => {
    sendResponse({ ok: false, error: error?.message || "Could not start the audio player." });
  });

  return true;
});
