/**
 * Luna Hardware Button Client
 * Connects via WebSocket to button_daemon.py running on the Raspberry Pi (ws://localhost:8088).
 * When the physical push-button is clicked, triggers onButtonClick to toggle/reveal the information display.
 */

export class ButtonClient {
  constructor(options = {}) {
    this.url = options.url || 'ws://localhost:8088';
    this.onButtonClick = options.onButtonClick || (() => {});
    this.onStatusChange = options.onStatusChange || (() => {});

    this.ws = null;
    this.reconnectTimer = null;
    this.isConnected = false;

    this.connect();
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    try {
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        this.isConnected = true;
        console.log(`[Luna Button] Connected to Raspberry Pi physical button daemon at ${this.url}`);
        this.onStatusChange({ connected: true, url: this.url });
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.action === 'click' || data.action === 'button_press' || data.action === 'toggle') {
            console.log('[Luna Button] Physical single-click received! Toggling display information.');
            this.onButtonClick();
          }
        } catch (err) {
          console.error('[Luna Button] Error parsing WebSocket message:', err);
        }
      };

      this.ws.onclose = () => {
        if (this.isConnected) {
          console.warn('[Luna Button] Connection to button daemon lost. Retrying...');
        }
        this.isConnected = false;
        this.onStatusChange({ connected: false, url: this.url });
        this.scheduleReconnect();
      };

      this.ws.onerror = () => {
        this.isConnected = false;
        this.onStatusChange({ connected: false, url: this.url });
      };
    } catch {
      this.isConnected = false;
      this.onStatusChange({ connected: false, url: this.url });
      this.scheduleReconnect();
    }
  }

  scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2500);
  }
}
