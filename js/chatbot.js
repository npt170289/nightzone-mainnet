/* NightZone Mainnet — Chatbot Tier 1 (modal UI) + Tier 2 (Pi AI tab).
   Tier 1: internal keyword bot (js/chatbot-intent.js, Direction A) — no LLM,
   no booking, no payment. Rate limit 20 questions/day/browser via
   /api/chat-limit (fail open); chat history logged fire-and-forget to
   /api/chats (venue 'nightzone-mainnet').
   Tier 2: Pi AI tab lazy-creates an iframe to the Mainnet chatbot shell
   https://nightzonegqu5517.pinet.com on first click ONLY in Pi Browser
   (userAgent contains "PiBrowser"). Outside Pi Browser the AI tab shows a
   friendly VI+EN notice + a button back to the Internal tab. The iframe
   is removed when switching back to Internal. */
(function () {
  "use strict";

  var PI_IFRAME_URL = "https://nightzonegqu5517.pinet.com";
  var VENUE = "nightzone-mainnet";
  var isPiBrowser = /PiBrowser/i.test(navigator.userAgent);

  var sessionId = "web-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);

  function getChatCid() {
    try {
      var k = "chat_cid";
      var cid = sessionStorage.getItem(k);
      if (!cid) {
        cid = "cid-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
        sessionStorage.setItem(k, cid);
      }
      return cid;
    } catch (e) {
      return "cid-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    }
  }

  /* Chat logging helper. Fire-and-forget POST to /api/chats. */
  window.NightZoneChatLog = function (sid, userMessage, botReply) {
    try {
      fetch("/api/chats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sid,
          user_message: userMessage,
          bot_reply: botReply
        })
      }).catch(function () { /* logging must never break the chat */ });
    } catch (e) { /* ignore */ }
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function el(html) {
    var t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstChild;
  }
  function safeHttps(url) {
    return typeof url === "string" && /^https:\/\//.test(url) ? url : null;
  }

  /* ---------- modal UI (Testnet hub pattern, NightZone styling) ---------- */
  var modal = null;
  var chatBody = null;
  var chatInput = null;
  var chipsRow = null;
  var inputRow = null;
  var aiPanel = null;

  function greetingText() {
    return "Dạ chào bạn! Mình là lễ tân 2 quán: 303 Garden Station (Gò Vấp) và Lumina 909 (Chợ Quán).\nMình đưa bạn sang website của quán nhé.\nHi! I'm the receptionist for 2 venues: 303 Garden Station (Gò Vấp) and Lumina 909 (Chợ Quán).\nLet me take you to their websites.\n您好！我是两家店的前台：303 Garden Station（Gò Vấp）和 Lumina 909（Chợ Quán）。\n我来带您进入它们的网站。";
  }

  function addMsg(text, who) {
    var m = document.createElement("div");
    m.className = "nz-msg " + who;
    m.textContent = text;
    chatBody.appendChild(m);
    chatBody.scrollTop = chatBody.scrollHeight;
    return m;
  }
  function addActions(actions) {
    if (!actions || !actions.length) return;
    var row = document.createElement("div");
    row.className = "nz-msg-actions";
    actions.forEach(function (a) {
      if (!safeHttps(a.href)) return;
      var link = document.createElement("a");
      link.className = "nz-msg-link";
      link.href = a.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = a.label;
      row.appendChild(link);
    });
    if (row.childNodes.length) {
      chatBody.appendChild(row);
      chatBody.scrollTop = chatBody.scrollHeight;
    }
  }
  function ask(q) {
    var userQ = (q || "").trim();
    if (!userQ) return;
    addMsg(userQ, "user");
    var intent = window.NightZoneIntent;
    if (!intent) {
      addMsg("Dạ mình chưa tải được bộ não chatbot lúc này ạ. Bạn xem trực tiếp trên website của quán nhé.", "bot");
      return;
    }
    intent.ensureData().then(function () {
      var ans = intent.T(userQ);
      setTimeout(function () {
        // Giới hạn 20 câu/ngày/người (theo trình duyệt, qua /api/chat-limit). Lỗi -> cho qua (fail open).
        fetch("/api/chat-limit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ venue: VENUE, cid: getChatCid() })
        }).then(function (r) { return r.ok ? r.json() : { allowed: true }; })
          .catch(function () { return { allowed: true }; })
          .then(function (d) {
            var allowed = d.allowed !== false;
            var reply = ans.text;
            if (!allowed) {
              var lang = intent.detectLang(userQ);
              reply = lang === "cn" ? "您今天已经问了20个问题，请直接致电场所咨询，工作人员会继续帮您。"
                : lang === "en" ? "You've asked 20 questions today. Please call the venue directly and our staff will help you further."
                : "Dạ bạn đã hỏi đủ 20 câu hôm nay rồi ạ. Bạn gọi hotline của quán để nhân viên hỗ trợ tiếp nhé.";
            }
            addMsg(reply, "bot");
            if (allowed) {
              addActions(ans.actions);
              window.NightZoneChatLog(sessionId, userQ, reply);
            }
          });
      }, 400);
    });
  }

  function switchTab(which) {
    var tabIn = document.getElementById("nz-tab-internal");
    var tabAi = document.getElementById("nz-tab-ai");
    if (!tabIn || !tabAi) return;
    if (which === "ai") {
      tabAi.classList.add("active");
      tabIn.classList.remove("active");
      chatBody.style.display = "none";
      chipsRow.style.display = "none";
      inputRow.style.display = "none";
      aiPanel.style.display = "";
      // Pi AI tab: lazy iframe, Pi Browser only (Lumina909 pattern).
      var notice = document.getElementById("nz-chat-ai-notice");
      if (!isPiBrowser) {
        if (notice) notice.style.display = "";
        return;
      }
      if (notice) notice.style.display = "none";
      if (!document.getElementById("nz-chat-iframe-el")) {
        var frame = document.createElement("iframe");
        frame.id = "nz-chat-iframe-el";
        frame.className = "nz-chat-iframe";
        frame.src = PI_IFRAME_URL;
        frame.title = "NightZone AI Assistant";
        aiPanel.appendChild(frame);
      }
    } else {
      tabIn.classList.add("active");
      tabAi.classList.remove("active");
      var frame = document.getElementById("nz-chat-iframe-el");
      if (frame) frame.remove();
      aiPanel.style.display = "none";
      chatBody.style.display = "";
      chipsRow.style.display = "";
      inputRow.style.display = "";
      if (chatInput) chatInput.focus();
    }
  }

  function openChat() {
    if (document.getElementById("nz-chat-modal")) return;
    if (window.NightZoneIntent) window.NightZoneIntent.loadData();
    modal = el(
      '<div class="nz-chat-backdrop" id="nz-chat-modal">' +
        '<div class="nz-chat-modal" role="dialog" aria-label="NightZone — Lễ tân hub">' +
          '<div class="nz-chat-head">' +
            '<span class="nz-chat-avatar">💬</span>' +
            '<span class="nz-chat-title">NightZone — Lễ tân hub</span>' +
            '<button type="button" class="nz-chat-close" id="nz-chat-close" aria-label="Đóng">✕</button>' +
          '</div>' +
          '<div class="nz-chat-tabs">' +
            '<button type="button" class="nz-chat-tab active" id="nz-tab-internal">Nội bộ</button>' +
            '<button type="button" class="nz-chat-tab" id="nz-tab-ai">AI</button>' +
          '</div>' +
          '<div class="nz-chat-body" id="nz-chat-body"></div>' +
          '<div class="nz-chat-ai" id="nz-chat-ai" style="display:none;">' +
            '<div class="nz-chat-ai-notice" id="nz-chat-ai-notice" style="display:none;">' +
              '<p><b>Trợ lý AI chỉ mở được trong Pi Browser.</b></p>' +
              '<p>Trợ lý AI NightZone cần mở bằng Pi Browser với tài khoản Pi. Bạn đang dùng trình duyệt thường nên không mở được AI ở đây. Hãy mở NightZone bằng Pi Browser rồi bấm tab <b>AI</b> nhé. Hiện tại bạn dùng tab <b>Nội bộ</b> để được hỗ trợ.</p>' +
              '<p class="nz-chat-ai-en">The NightZone AI assistant requires Pi Browser with a Pi account. Please open NightZone in Pi Browser and tap the <b>AI</b> tab. Use the <b>Internal</b> tab for now.</p>' +
              '<button type="button" class="nz-chat-ai-back" id="nz-chat-ai-back">← Quay lại tab Nội bộ</button>' +
            '</div>' +
          '</div>' +
          '<div class="nz-chat-chips" id="nz-chat-chips">' +
            '<button type="button" data-q="Tìm Beer Garden">Tìm Beer Garden</button>' +
            '<button type="button" data-q="Địa chỉ và giờ mở cửa">Địa chỉ &amp; giờ mở cửa</button>' +
          '</div>' +
          '<div class="nz-chat-input-row" id="nz-chat-input-row">' +
            '<input id="nz-chat-input" type="text" placeholder="Nhắn cho NightZone..." autocomplete="off">' +
            '<button type="button" class="nz-chat-send" id="nz-chat-send">Gửi</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
    document.body.appendChild(modal);

    chatBody = document.getElementById("nz-chat-body");
    chatInput = document.getElementById("nz-chat-input");
    chipsRow = document.getElementById("nz-chat-chips");
    inputRow = document.getElementById("nz-chat-input-row");
    aiPanel = document.getElementById("nz-chat-ai");

    addMsg(greetingText(), "bot");
    var intent = window.NightZoneIntent;
    if (intent) {
      intent.ensureData().then(function () {
        addActions(intent.T("NightZone là gì").actions);
      });
    }

    document.getElementById("nz-chat-send").addEventListener("click", function () {
      ask(chatInput.value);
      chatInput.value = "";
      chatInput.focus();
    });
    chatInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { ask(chatInput.value); chatInput.value = ""; }
    });
    chipsRow.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button[data-q]") : null;
      if (b) ask(b.getAttribute("data-q"));
    });
    document.getElementById("nz-tab-internal").addEventListener("click", function () { switchTab("internal"); });
    document.getElementById("nz-tab-ai").addEventListener("click", function () { switchTab("ai"); });
    document.getElementById("nz-chat-ai-back").addEventListener("click", function () { switchTab("internal"); });

    function close() {
      if (modal) { modal.remove(); modal = null; }
    }
    document.getElementById("nz-chat-close").addEventListener("click", close);
    modal.addEventListener("click", function (e) { if (e.target === modal) close(); });
    document.addEventListener("keydown", function escClose(e) {
      if (e.key === "Escape") { close(); document.removeEventListener("keydown", escClose); }
    });
    chatInput.focus();
  }

  function init() {
    var fab = document.getElementById("nz-chat-fab");
    if (!fab) return;
    fab.addEventListener("click", openChat);
    // Warm the data cache so the first question answers immediately.
    if (window.NightZoneIntent) window.NightZoneIntent.loadData();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
