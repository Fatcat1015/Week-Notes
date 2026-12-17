(() => {
  let invite = location.hash.slice(1);
  history.replaceState(null,"",location.pathname);
  const key = "week-note:" + new URL("./",location.href).pathname;
  const zh = (localStorage.getItem(key+":language") || navigator.language).startsWith("zh");
  const t = (en,cn) => zh ? cn : en;
  const get = id => document.getElementById(id);
  const message = get("message"), button = get("claim"), remember = get("remember");
  const endpoint = "https://week-note-link-fc1015.pages.dev";
  document.documentElement.lang = zh ? "zh" : "en";
  get("title").textContent = t("Sync phone with PC","手机与电脑同步");
  get("trust").textContent = t("Remember this private device for 90 days","信任这台私人设备 90 天");
  get("cancel").textContent = t("Return to Week Note","返回 Week Note");
  const expired = t("This code is invalid, expired or already used. Generate a new one on your PC.",
    "二维码无效、已过期或已使用。请在电脑上重新生成。");
  if (!/^[0-9a-f]{32}\.[0-9a-f]{64}$/.test(invite)) {
    message.textContent = expired;
    return;
  }
  const device = Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,"0")).join("");
  const secret = invite.slice(0,33)+device;
  let claimed = false;
  async function request(op) {
    const response = await fetch(endpoint+"/pair", {
      method:"POST",cache:"no-store",credentials:"omit",redirect:"error",
      headers:{"Content-Type":"application/json", Authorization:"Bearer "+(op==="claim"?invite:secret)},
      body:JSON.stringify(op==="claim"?{op,device}:{op}),signal:AbortSignal.timeout(20000)
    });
    if (response.status === 403 || response.status === 410) return {stage:"expired"};
    if (!response.ok) throw Error();
    return response.json();
  }
  async function check() {
    button.hidden=true;
    remember.disabled=true;
    try {
      const result = await request(claimed ? "ready" : "claim");
      if (result.stage === "expired") {
        get("number").textContent="";
        message.textContent=expired;
        return;
      }
      if (result.stage === "approved") {
        sessionStorage.setItem(key+":handoff",JSON.stringify({secret,remember:remember.checked,until:result.until}));
        location.replace("./update.html?v=pair1#paired");
        return;
      }
      if (result.stage !== "confirm" || !/^[0-9]{6}$/.test(result.code)) throw Error();
      claimed = true;
      invite = "";
      message.textContent = t("Check this number on your PC. If it matches, approve there and keep this page open.",
        "请核对电脑上的数字，确认一致后在电脑上批准。保持本页打开。");
      get("number").textContent=result.code;
      setTimeout(check,2500);
    } catch {
      message.textContent=t("Couldn’t finish pairing. Check your network and try again.","配对未完成。请检查网络并重试。");
      button.textContent=t("Retry","重试");
      button.hidden=false;
    }
  }
  button.onclick=check;
  button.textContent=t("Pair","配对");
  button.hidden=false;
  message.textContent=t("Pair only with your own PC. Check the number on both screens. You’ll review changes before tasks sync.",
    "请仅与自己的电脑配对，并核对两端数字。同步前可预览变更。");
})();
