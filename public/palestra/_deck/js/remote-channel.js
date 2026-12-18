/* remote-channel.js — canal de controle remoto dos decks (Supabase Realtime, broadcast).
   ES5 puro de propósito: roda no Safari 12 (iPad antigo) sem build nem supabase-js.
   Fala o protocolo Phoenix v1 direto num WebSocket. Expõe window.RemoteChannel.

   Uso:
     var ch = RemoteChannel.open(code, { onMessage: function (event, payload) {}, onStatus: function (s) {} });
     ch.send("cmd", { a: "next" });
     ch.close();
   onStatus recebe "connecting" | "open" | "closed".
*/
(function () {
  "use strict";

  // chave publishable (pública por design) do projeto Supabase do portfólio.
  // O acesso é isolado pelo código de pareamento, que vira o nome do canal.
  var SUPABASE_REF = "fqakfdfiksdvpjagnpaj";
  var SUPABASE_KEY = "sb_publishable_4N2mbf8lxZBuQkF74EFmoA_per5NHaS";
  var ENDPOINT = "wss://" + SUPABASE_REF + ".supabase.co/realtime/v1/websocket?apikey=" + SUPABASE_KEY + "&vsn=1.0.0";
  var HEARTBEAT_MS = 25000;

  // sem 0/O/1/I/L: o código é digitado à mão num iPad
  var ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

  function newCode() {
    var out = "";
    var buf = null;
    try {
      buf = new Uint8Array(6);
      (window.crypto || window.msCrypto).getRandomValues(buf);
    } catch (_) { buf = null; }
    for (var i = 0; i < 6; i++) {
      var r = buf ? buf[i] : Math.floor(Math.random() * 256);
      out += ALPHABET.charAt(r % ALPHABET.length);
    }
    return out;
  }

  function normalizeCode(raw) {
    return String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  }

  function open(code, handlers) {
    handlers = handlers || {};
    var topic = "realtime:deck-remote-" + normalizeCode(code);
    var ws = null;
    var ref = 0;
    var hbTimer = null;
    var retryTimer = null;
    var retries = 0;
    var closedByUser = false;
    var joined = false;

    function status(s) { if (handlers.onStatus) handlers.onStatus(s); }
    function nextRef() { ref += 1; return String(ref); }
    function raw(msg) {
      if (ws && ws.readyState === 1) { ws.send(JSON.stringify(msg)); return true; }
      return false;
    }

    function connect() {
      status("connecting");
      joined = false;
      try { ws = new WebSocket(ENDPOINT); } catch (_) { scheduleRetry(); return; }

      ws.onopen = function () {
        retries = 0;
        var r = nextRef();
        raw({
          topic: topic, event: "phx_join", ref: r, join_ref: r,
          payload: { config: { broadcast: { self: false, ack: false }, presence: { key: "" }, private: false } }
        });
        hbTimer = setInterval(function () {
          raw({ topic: "phoenix", event: "heartbeat", payload: {}, ref: nextRef() });
        }, HEARTBEAT_MS);
      };

      ws.onmessage = function (ev) {
        var msg;
        try { msg = JSON.parse(ev.data); } catch (_) { return; }
        if (msg.topic !== topic) return;
        if (msg.event === "phx_reply" && msg.payload && msg.payload.status === "ok" && !joined) {
          joined = true;
          status("open");
        } else if (msg.event === "phx_error" || msg.event === "phx_close") {
          status("closed");
        } else if (msg.event === "broadcast" && msg.payload && handlers.onMessage) {
          handlers.onMessage(msg.payload.event, msg.payload.payload || {});
        }
      };

      ws.onclose = function () {
        clearInterval(hbTimer);
        hbTimer = null;
        joined = false;
        status("closed");
        if (!closedByUser) scheduleRetry();
      };
      ws.onerror = function () { try { ws.close(); } catch (_) {} };
    }

    function scheduleRetry() {
      if (closedByUser) return;
      retries += 1;
      var wait = Math.min(8000, 500 * retries);
      clearTimeout(retryTimer);
      retryTimer = setTimeout(connect, wait);
    }

    connect();

    return {
      send: function (event, payload) {
        if (!joined) return false;
        return raw({
          topic: topic, event: "broadcast", ref: nextRef(),
          payload: { type: "broadcast", event: event, payload: payload || {} }
        });
      },
      isOpen: function () { return joined; },
      close: function () {
        closedByUser = true;
        clearTimeout(retryTimer);
        clearInterval(hbTimer);
        try { ws.close(); } catch (_) {}
      }
    };
  }

  window.RemoteChannel = { open: open, newCode: newCode, normalizeCode: normalizeCode };
})();
