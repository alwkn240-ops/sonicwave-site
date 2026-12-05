(() => {
  const form = document.getElementById("loginForm");
  const inputs = [...document.querySelectorAll(".code-input")];
  const status = document.getElementById("status");
  const submit = document.getElementById("submitBtn");
  const path = location.pathname.replace(/^\/+|\/+$/g, "");
  const requestId = /^[A-Za-z0-9_-]{16,64}$/.test(path) ? path : "";
  const ITERATIONS = 150000;
  const MAX_ATTEMPTS = 8;
  let busy = false;

  const params = new URLSearchParams(location.hash.replace(/^#/, ""));
  const verifier = params.get("v") || "";
  const expires = Number(params.get("e") || 0);

  function setStatus(text, kind) {
    status.textContent = text || "";
    status.className = "status" + (kind ? " " + kind : "");
  }

  function collect() {
    return inputs.map(input => input.value).join("");
  }

  function clearInputs() {
    for (const input of inputs) {
      input.value = "";
      input.classList.remove("filled");
    }
    inputs[0].focus();
  }

  function markError() {
    for (const input of inputs) input.classList.add("error");
    setTimeout(() => {
      for (const input of inputs) input.classList.remove("error");
    }, 520);
  }

  function fill(value) {
    const digits = String(value || "").replace(/\D/g, "").slice(0, 5);
    inputs.forEach((input, index) => {
      input.value = digits[index] || "";
      input.classList.toggle("filled", Boolean(input.value));
    });
    const next = Math.min(digits.length, inputs.length - 1);
    inputs[next].focus();
    if (digits.length === inputs.length) submit.focus();
  }

  function toBase64Url(bytes) {
    let binary = "";
    for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  async function verifyCode(code) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(code),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: encoder.encode(requestId),
        iterations: ITERATIONS,
        hash: "SHA-256"
      },
      key,
      256
    );
    return toBase64Url(bits) === verifier;
  }

  function attemptsKey() {
    return "sw-attempts:" + requestId;
  }

  function attemptsLeft() {
    const used = Number(sessionStorage.getItem(attemptsKey()) || 0);
    return Math.max(0, MAX_ATTEMPTS - used);
  }

  function noteAttempt() {
    sessionStorage.setItem(attemptsKey(), String(Number(sessionStorage.getItem(attemptsKey()) || 0) + 1));
  }

  const linkBroken = !requestId || !verifier || !Number.isFinite(expires);
  const linkExpired = !linkBroken && expires <= Date.now();
  const linkInvalid = linkBroken || linkExpired;

  inputs.forEach((input, index) => {
    input.addEventListener("input", () => {
      const digits = input.value.replace(/\D/g, "");
      input.value = digits.slice(-1);
      input.classList.toggle("filled", Boolean(input.value));
      if (input.value && index < inputs.length - 1) inputs[index + 1].focus();
      if (collect().length === inputs.length) submit.focus();
      if (status.textContent) setStatus("", "");
    });

    input.addEventListener("keydown", event => {
      if (event.key === "Backspace" && !input.value && index > 0) {
        const previous = inputs[index - 1];
        previous.value = "";
        previous.classList.remove("filled");
        previous.focus();
        event.preventDefault();
      }
      if (event.key === "ArrowLeft" && index > 0) inputs[index - 1].focus();
      if (event.key === "ArrowRight" && index < inputs.length - 1) inputs[index + 1].focus();
    });

    input.addEventListener("paste", event => {
      event.preventDefault();
      const digits = (event.clipboardData?.getData("text") || "").replace(/\D/g, "").slice(0, 5);
      if (!digits) return;
      fill(digits);
    });

    input.addEventListener("focus", () => input.select());
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;

    if (linkBroken) {
      setStatus("Откройте персональную ссылку, которую выдал бот в Discord.", "error");
      markError();
      return;
    }

    if (linkExpired) {
      setStatus("Ссылка истекла. Получите новую через +logadmin.", "error");
      markError();
      return;
    }

    if (attemptsLeft() <= 0) {
      setStatus("Слишком много попыток. Получите новую ссылку через +logadmin.", "error");
      markError();
      return;
    }

    const code = collect();
    if (!/^\d{5}$/.test(code)) {
      setStatus("Введите все пять цифр кода.", "error");
      markError();
      return;
    }

    busy = true;
    submit.disabled = true;
    submit.classList.add("loading");
    setStatus("Проверяем код...", "");

    try {
      const valid = await verifyCode(code);
      if (valid) {
        history.replaceState(null, "", "/" + requestId);
        form.hidden = true;
        document.getElementById("successCode").textContent = code;
        document.getElementById("success").hidden = false;
        return;
      }
      noteAttempt();
      setStatus("Неверный код. Проверьте сообщение от бота.", "error");
      clearInputs();
      markError();
    } catch {
      setStatus("Не удалось проверить код. Попробуйте ещё раз.", "error");
      markError();
    } finally {
      busy = false;
      submit.disabled = false;
      submit.classList.remove("loading");
    }
  });

  if (linkBroken) {
    setStatus("Введите код из сообщения +logadmin. Нужна персональная ссылка.", "");
  } else if (linkExpired) {
    setStatus("Ссылка истекла. Получите новую через +logadmin.", "error");
  }

  inputs[0].focus();
})();
