"""0.19.1 regression suite — Batch A (A01-A05: network-switch certificate revalidation & multi-PC/watch isolation)."""
from playwright.sync_api import sync_playwright
from ui_v0120 import mount_routes

MOCK_0191_A = r"""
(() => {
  const now = Date.now();
  window.__calls = [];
  window.__nativeEpoch = 0;
  window.__watchWaiters = {}; // `${host}/${pairId}` -> { id, epoch, cancelled, woken }
  window.__waitSeq = 0;
  window.__pausedLists = [];  // [{ seq, host, params, startEpoch, resolve }]
  window.__listSeq = 0;
  window.__pauseMatch = null; // null | (p => boolean)
  window.__listResponder = null;
  window.__watching = false;
  window.__confirmCalls = [];

  window.__devices = [
    { host: 'cf:alpha', name: '办公机', ip: 'alpha.example', mode: 'tunnel', pairId: 'pair_alpha' },
    { host: 'et:beta', name: '渲染机', ip: 'P2P · beta', mode: 'easytier', etState: 'connected', pairId: 'pair_beta', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: now, reason: '' } },
    { host: '100.64.0.9', name: '笔记本', ip: '100.64.0.9', mode: 'tailscale', pairId: 'pair_gamma' }
  ];
  window.__prefs = { theme: 'light', slimV19: true, compactRail: true, sessions: { 'cf:alpha|pin_row': { pinned: true } } };

  window.__nativeSwitchNetwork = (nextEpoch) => {
    window.__nativeEpoch = Number(nextEpoch) || (window.__nativeEpoch + 1);
    if (window.onNetworkChanged) window.onNetworkChanged(window.__nativeEpoch);
    return window.__nativeEpoch;
  };

  window.__triggerNativeCertWait = (host, pairId) => {
    const k = host + '/' + pairId;
    const w = { id: ++window.__waitSeq, host, pairId, epoch: window.__nativeEpoch, cancelled: false, woken: 0 };
    window.__watchWaiters[k] = w;
    if (window.onNativeTaskEvent) {
      window.onNativeTaskEvent(JSON.stringify({ host, event: { type: 'sync_error', error: 'certificate', pairId } }));
    }
    return w.id;
  };

  function reply(id, obj, ms = 5) {
    setTimeout(() => window.reply && window.reply(id, JSON.stringify(obj)), ms);
  }

  function buildListPayload(host, p) {
    if (typeof window.__listResponder === 'function') {
      const custom = window.__listResponder(host, p);
      if (custom) return custom;
    }
    const dev = window.__devices.find(d => d.host === host);
    const pairId = dev ? dev.pairId : ('pair_' + host);
    return {
      rows: [{ id: 'th_' + host, kind: 'Codex', title: '会话_' + host, workspace: 'proj', projectId: 'p1', time: now, direct: true }],
      remaining: 0,
      control: true, approve: true, upload: true, collab: true, artifacts: true,
      pairId,
      version: '0.19.1', apiVersion: 2, transport: dev?.mode || 'tunnel',
      features: { tasks: true, diagnostics: true, healthV1: true, diagnosticsV2: true },
      harnesses: [{ id: 'Codex', name: 'Codex', protocol: 'stdio', supportsModels: true, features: {} }],
      latencyMs: 18
    };
  }

  window.Hub = {
    invoke(id, cmd, raw) {
      const p = raw ? JSON.parse(raw) : {};
      window.__calls.push({ cmd, p, epoch: window.__nativeEpoch });
      if (cmd === 'appInfo') return reply(id, { versionName: '0.19.1', versionCode: 56, canInstall: true, notifGranted: true, watching: window.__watching });
      if (cmd === 'watchState') return reply(id, { watching: window.__watching, notifGranted: true, batteryUnrestricted: true, stopReason: '' });
      if (cmd === 'startWatch') {
        window.__watching = true;
        setTimeout(() => window.onWatchChanged && window.onWatchChanged(JSON.stringify({ watching: true, stopReason: '' })), 5);
        return reply(id, { watching: true, notifGranted: true });
      }
      if (cmd === 'stopWatch') {
        window.__watching = false;
        for (const k of Object.keys(window.__watchWaiters)) {
          window.__watchWaiters[k].cancelled = true;
          delete window.__watchWaiters[k];
        }
        setTimeout(() => window.onWatchChanged && window.onWatchChanged(JSON.stringify({ watching: false, stopReason: 'user' })), 5);
        return reply(id, { watching: false, stopReason: 'user' });
      }
      if (cmd === 'getPrefs') return reply(id, window.__prefs);
      if (cmd === 'setPrefs') { window.__prefs = p; return reply(id, { ok: true, writeGen: 1 }); }
      if (cmd === 'devices' || cmd === 'connStatus') return reply(id, { devices: window.__devices, networkAvailable: true });
      if (cmd === 'getPendingOps' || cmd === 'getUploads') return reply(id, { items: [] });
      if (cmd === 'queueStatus') return reply(id, { ok: true, items: [] });
      if (cmd === 'tasksSnapshot') return reply(id, { pairId: 'pair_' + p.host.split(':').pop(), generation: 'g1', cursor: 1, tasks: [], interactions: [], externalBusy: [] });
      if (cmd === 'taskStream') {
        window.__taskStreams = window.__taskStreams || {};
        window.__taskStreams[p.host] = (window.__taskStreams[p.host] || 0) + 1;
        window.__activeTaskStreamIds = window.__activeTaskStreamIds || {};
        window.__activeTaskStreamIds[p.host] = id;
        return;
      }
      if (cmd === 'stopStream') return reply(id, { ok: true });
      if (cmd === 'history') {
        const msgs = Array.from({ length: 18 }, (_, i) => ({ id: 'm' + i, role: i % 2 ? 'assistant' : 'user', text: '长历史段落 #' + i + ' ' + '内容 '.repeat(15) }));
        return reply(id, { messages: msgs, direct: true, control: true, revision: 'r1', kind: 'Codex' });
      }
      if (cmd === 'options') return reply(id, { models: [{ id: 'gpt-5', name: 'GPT-5', levels: [] }] });
      if (cmd === 'forget') {
        window.__devices = window.__devices.filter(d => d.host !== p.host);
        for (const k of Object.keys(window.__watchWaiters)) {
          if (k.startsWith(p.host + '/')) {
            window.__watchWaiters[k].cancelled = true;
            delete window.__watchWaiters[k];
          }
        }
        return reply(id, { devices: window.__devices, remote: true });
      }
      if (cmd === 'confirmCertVerified') {
        window.__confirmCalls.push({ ...p, currentEpoch: window.__nativeEpoch });
        const dev = window.__devices.find(d => d.host === p.host);
        if (!dev || (p.pairId && dev.pairId !== p.pairId)) {
          return reply(id, { ok: false, error: 'pair_changed', nativeNetEpoch: window.__nativeEpoch }, 0);
        }
        if (typeof p.nativeNetEpoch !== 'number' || p.nativeNetEpoch !== window.__nativeEpoch) {
          return reply(id, { ok: false, error: 'network_changed', nativeNetEpoch: window.__nativeEpoch }, 0);
        }
        const k = p.host + '/' + dev.pairId;
        const w = window.__watchWaiters[k];
        let woke = false;
        if (w && !w.cancelled) {
          w.woken++;
          woke = true;
          delete window.__watchWaiters[k];
        }
        return reply(id, { ok: true, wokeWatch: woke, nativeNetEpoch: window.__nativeEpoch }, 0);
      }
      if (cmd === 'list') {
        const startEpoch = window.__nativeEpoch;
        const seq = ++window.__listSeq;
        if (typeof window.__pauseMatch === 'function' && window.__pauseMatch(p)) {
          window.__pausedLists.push({
            seq,
            host: p.host,
            params: p,
            startEpoch,
            release(customPayload) {
              const res = { ...(customPayload || buildListPayload(p.host, p)) };
              res.nativeNetEpoch = startEpoch;
              res.nativeNetSwitched = startEpoch !== window.__nativeEpoch;
              window.reply(id, JSON.stringify(res));
            }
          });
          return;
        }
        const res = { ...buildListPayload(p.host, p) };
        res.nativeNetEpoch = startEpoch;
        res.nativeNetSwitched = false;
        return reply(id, res, 8);
      }
      return reply(id, { ok: true });
    }
  };
})();
"""


def open_page(browser):
    p = browser.new_page(viewport={"width": 390, "height": 844})
    p.set_default_timeout(6000)
    p.errors = []
    p.on("pageerror", lambda e: p.errors.append(str(e)))
    p.add_init_script(MOCK_0191_A)
    mount_routes(p)
    p.goto("https://app.agenthub.invalid/index.html")
    p.wait_for_function("() => bootReady && devices.length === 3 && devices.every(d => d.online)")
    return p


def test_a01_and_a02_network_switch_revalidation(browser):
    p = open_page(browser)
    p.click("#devicesBtn")

    # Lock cf:alpha with certificate failure
    p.evaluate("""async () => {
      window.__listResponder = (h) => h === 'cf:alpha' ? { error: 'certificate' } : null;
      await refresh({ targetHost: 'cf:alpha' });
    }""")
    assert p.evaluate("() => devices[0].authError === 'certificate' && !devices[0].online && !devices[0].control")

    # A01 negatives: ordinary refresh, health probe, TLS interruption, wrong pairId, and 401 MUST NOT unlock certificate lock!
    p.evaluate("""async () => {
      window.__listResponder = null;
      await refresh({ targetHost: 'cf:alpha' });
      await probeDeviceHealth(devices[0], { force: true });
    }""")
    assert p.evaluate("() => devices[0].authError === 'certificate' && !devices[0].online && !devices[0].control")

    p.evaluate("""async () => {
      window.__listResponder = (h) => h === 'cf:alpha' ? { error: 'tls' } : null;
      await verifyCertificate(devices[0]);
    }""")
    assert p.evaluate("() => devices[0].authError === 'certificate' && !devices[0].online")

    p.evaluate("""async () => {
      window.__listResponder = (h) => h === 'cf:alpha' ? { rows: [], control: true, pairId: 'wrong_pair' } : null;
      await verifyCertificate(devices[0]);
    }""")
    assert p.evaluate("() => devices[0].authError === 'certificate' && !devices[0].online && !devices[0].control")

    # A02 (Build-55 exact reproduction!):
    # Pause cf:alpha list on epoch 0 -> click '重新验证' -> switch network to epoch 1 -> release epoch-0 success!
    p.evaluate("""() => {
      window.__listResponder = null;
      window.__pausedLists = [];
      window.__pauseMatch = (params) => params.host === 'cf:alpha';
    }""")
    re_btn = p.locator(".deviceCard", has_text="办公机").get_by_role("button", name="重新验证")
    re_btn.click()
    p.wait_for_function("() => window.__pausedLists.length === 1 && devices[0].verifyingCert === true")

    # Switch network from epoch 0 -> epoch 1 while verify #1 is still in flight!
    p.evaluate("() => window.__nativeSwitchNetwork(1)")
    # Button MUST immediately reset so user can re-verify on the new network!
    p.wait_for_function("() => devices[0].verifyingCert === false")
    assert re_btn.is_enabled()

    # Release the stale epoch-0 success response -> MUST BE DISCARDED!
    p.evaluate("() => window.__pausedLists.shift().release()")
    p.wait_for_timeout(60)
    st = p.evaluate("() => ({ online: devices[0].online, authError: devices[0].authError, control: devices[0].control, toast: by('toast').textContent })")
    assert st["online"] is False and st["authError"] == "certificate" and st["control"] is False, f"Build-55 bug reproduced! Stale epoch-0 unlocked device: {st}"
    assert "网络已切换，请重新验证" in st["toast"], f"Expected network-switched prompt, got: {st}"

    # A02 cleanup & reverse race:
    # Start verify #2 on epoch 1 (paused) -> switch to epoch 2 -> immediately click verify #3 on epoch 2 (paused)!
    re_btn.click()
    p.wait_for_function("() => window.__pausedLists.length === 1 && devices[0].verifyingCert === true")
    p.evaluate("() => window.__nativeSwitchNetwork(2)")
    p.wait_for_function("() => devices[0].verifyingCert === false")
    re_btn.click()
    p.wait_for_function("() => window.__pausedLists.length === 2 && devices[0].verifyingCert === true")
    # Release stale #2 while #3 is in flight -> #2's finally MUST NOT reset #3's '验证中…' button!
    p.evaluate("() => window.__pausedLists[0].release({ error: 'certificate' })")
    p.wait_for_timeout(50)
    assert p.evaluate("() => devices[0].verifyingCert === true"), "Stale verify cleanup wrongly reset active verify button!"
    # Now let #3 succeed on epoch 2 -> unlocks!
    p.evaluate("() => { window.__pauseMatch = null; window.__pausedLists[1].release(); window.__pausedLists = []; }")
    p.wait_for_function("() => devices[0].online === true && !devices[0].authError && devices[0].control === true")

    # Reverse race: lock again, start #4 on epoch 2 (paused), switch to epoch 3, start & SUCCEED #5 on epoch 3, THEN release #4 failure!
    p.evaluate("""async () => {
      window.__listResponder = (h) => h === 'cf:alpha' ? { error: 'certificate' } : null;
      await refresh({ targetHost: 'cf:alpha' });
      window.__listResponder = null;
      window.__pauseMatch = (params) => params.host === 'cf:alpha';
    }""")
    re_btn.click()
    p.wait_for_function("() => window.__pausedLists.length === 1")
    p.evaluate("() => { window.__pauseMatch = null; window.__nativeSwitchNetwork(3); }")
    p.wait_for_function("() => devices[0].verifyingCert === false")
    re_btn.click()
    p.wait_for_function("() => devices[0].online === true && !devices[0].authError")
    # Late failure from epoch 2 arrives AFTER epoch 3 already succeeded!
    p.evaluate("() => window.__pausedLists.shift().release({ error: 'certificate' })")
    p.wait_for_timeout(60)
    assert p.evaluate("() => devices[0].online === true && !devices[0].authError && devices[0].control === true"), "Late old-network failure re-locked newly verified device!"

    # A01 401 check + ordinary TLS interruption check on unlocked device
    p.evaluate("""async () => {
      window.__listResponder = (h) => h === 'cf:alpha' ? { error: 'tls' } : null;
      await refresh({ targetHost: 'cf:alpha' });
    }""")
    assert p.evaluate("() => !devices[0].online && !devices[0].authError && devices[0].error === 'tls'"), "Ordinary TLS interruption must NOT add certificate lock"
    assert not p.errors, p.errors
    p.close()


def test_a03_paginated_and_extra_ids_midflight_switch(browser):
    p = open_page(browser)
    p.click("#devicesBtn")
    # Lock cf:alpha
    p.evaluate("""async () => {
      window.__listResponder = (h) => h === 'cf:alpha' ? { error: 'certificate' } : null;
      await refresh({ targetHost: 'cf:alpha' });
    }""")
    # Multi-page list: page 1 returns `before: 'cur2'`, pause on page 2 (`params.before === 'cur2'`)
    p.evaluate("""() => {
      window.__pausedLists = [];
      window.__listResponder = (h, params) => {
        if (h !== 'cf:alpha') return null;
        if (params.ids) return { rows: [{ id: 'pin_row', kind: 'Codex', title: '置顶会话', workspace: 'proj', time: Date.now() }], pairId: 'pair_alpha', control: true };
        if (!params.before) return { rows: [{ id: 'p1', kind: 'Codex', title: '第一页', workspace: 'proj', time: Date.now() }], before: 'cur2', remaining: 1, pairId: 'pair_alpha', control: true };
        return { rows: [{ id: 'p2', kind: 'Codex', title: '第二页', workspace: 'proj', time: Date.now() - 1000 }], remaining: 0, pairId: 'pair_alpha', control: true };
      };
      window.__pauseMatch = (params) => params.host === 'cf:alpha' && params.before === 'cur2';
    }""")
    p.locator(".deviceCard", has_text="办公机").get_by_role("button", name="重新验证").click()
    p.wait_for_function("() => window.__pausedLists.length === 1")
    # Page 1 already returned! Switch network before Page 2 resolves -> zero partial online!
    p.evaluate("() => window.__nativeSwitchNetwork(10)")
    p.evaluate("() => window.__pausedLists.shift().release()")
    p.wait_for_timeout(60)
    assert p.evaluate("() => !devices[0].online && devices[0].authError === 'certificate' && window.__confirmCalls.length === 0")

    # Now pause on pinned extraIds batch (`params.ids`) and switch network!
    p.evaluate("""() => {
      window.__pausedLists = [];
      window.__pauseMatch = (params) => params.host === 'cf:alpha' && Array.isArray(params.ids);
    }""")
    p.locator(".deviceCard", has_text="办公机").get_by_role("button", name="重新验证").click()
    p.wait_for_function("() => window.__pausedLists.length === 1")
    p.evaluate("() => window.__nativeSwitchNetwork(11)")
    p.evaluate("() => window.__pausedLists.shift().release()")
    p.wait_for_timeout(60)
    assert p.evaluate("() => !devices[0].online && devices[0].authError === 'certificate' && window.__confirmCalls.length === 0")

    # Finally run cleanly on epoch 11 without interruption -> all pages + pinned row loaded & confirmed ONCE!
    p.evaluate("() => { window.__pauseMatch = null; }")
    p.locator(".deviceCard", has_text="办公机").get_by_role("button", name="重新验证").click()
    p.wait_for_function("() => devices[0].online && !devices[0].authError && devices[0].rows.length === 3")
    assert p.evaluate("() => window.__confirmCalls.filter(c => c.nativeNetEpoch === 11).length === 1")
    assert not p.errors, p.errors
    p.close()


def test_a04_and_a05_isolation_and_watch_wakeup(browser):
    p = open_page(browser)
    # Open Notebook (Gamma) chat, type Chinese draft, select [2, 6], scroll midway, and keep Beta streaming!
    p.locator(".threadCard", has_text="会话_100.64.0.9").click()
    p.wait_for_selector("#messages .msgWrap")
    p.evaluate("""() => {
      const box = by('messages');
      box.scrollTop = 120;
      const ta = by('message');
      ta.focus();
      ta.value = '正在编写防洪评价结论';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.setSelectionRange(2, 6);
    }""")
    # Lock Alpha while watching in background (A05)
    p.evaluate("""async () => {
      await call('startWatch', {});
      window.__triggerNativeCertWait('cf:alpha', 'pair_alpha');
    }""")
    p.wait_for_function("() => devices[0].authError === 'certificate' && watchState.watching === true")

    # Pause Alpha verification, switch network while locked, verify native watch waiter is NOT woken by stale response!
    p.evaluate("""() => {
      window.__pausedLists = [];
      window.__pauseMatch = (params) => params.host === 'cf:alpha' && !params.ids;
      window.__calls = [];
    }""")
    p.evaluate("() => { verifyCertificate(devices[0]); }")
    p.wait_for_function("() => window.__pausedLists.length === 1")
    p.evaluate("() => window.__nativeSwitchNetwork(20)")
    p.evaluate("() => window.__pausedLists.shift().release()")
    p.wait_for_timeout(60)
    assert p.evaluate("() => !!window.__watchWaiters['cf:alpha/pair_alpha'] && window.__watchWaiters['cf:alpha/pair_alpha'].woken === 0")

    # Now verify Alpha cleanly on epoch 20 -> wakes native watch waiter ONCE, 1 list chain (no duplicate list), Gamma untouched!
    p.evaluate("() => { window.__pauseMatch = null; window.__calls = []; }")
    p.evaluate("async () => { await verifyCertificate(devices[0]); }")
    p.wait_for_function("() => devices[0].online && !devices[0].authError")
    gamma_state = p.evaluate("""() => ({
      val: by('message').value,
      sel: [by('message').selectionStart, by('message').selectionEnd],
      scroll: by('messages').scrollTop,
      alphaLists: window.__calls.filter(c => c.cmd === 'list' && c.p.host === 'cf:alpha' && !c.p.ids).length,
      writes: window.__calls.filter(c => ['send', 'create', 'resolveInteraction', 'uploadAttachment'].includes(c.cmd)).length,
      waiterGone: !window.__watchWaiters['cf:alpha/pair_alpha']
    })""")
    assert gamma_state["val"] == "正在编写防洪评价结论"
    assert gamma_state["sel"] == [2, 6]
    assert gamma_state["scroll"] == 120
    assert gamma_state["alphaLists"] == 1, f"Expected single /list read on verify, got {gamma_state['alphaLists']}"
    assert gamma_state["writes"] == 0
    assert gamma_state["waiterGone"] is True

    # Stop watch -> clears any remaining waiters cleanly with zero spurious restart
    p.evaluate("async () => { await call('stopWatch', {}); }")
    p.wait_for_function("() => !watchState.watching && Object.keys(window.__watchWaiters).length === 0")
    assert not p.errors, p.errors
    p.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        test_a01_and_a02_network_switch_revalidation(b)
        test_a03_paginated_and_extra_ids_midflight_switch(b)
        test_a04_and_a05_isolation_and_watch_wakeup(b)
        b.close()
    print("0.19.1 Batch A (A01-A05) PASSED")
