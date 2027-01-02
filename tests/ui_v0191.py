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
    p.evaluate("""async () => {
      window.__listResponder = (h) => h === 'cf:alpha' ? { error: 'certificate' } : null;
      await refresh({ targetHost: 'cf:alpha' });
      window.__listResponder = (h) => h === 'cf:alpha' ? { error: 'unauthorized' } : null;
      await verifyCertificate(devices[0]);
    }""")
    assert p.evaluate("() => !devices[0].online && devices[0].authError === 'unauthorized' && !devices[0].control"), "Current-network 401 during verify must transition cleanly to unauthorized"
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

    # Medium-1 regression: extraIds returning 401 AFTER native network switched (even BEFORE JS onNetworkChanged!) MUST NOT apply stale 401!
    p.evaluate("""() => {
      window.__pausedLists = [];
      window.__pauseMatch = (params) => params.host === 'cf:alpha' && Array.isArray(params.ids);
    }""")
    p.locator(".deviceCard", has_text="办公机").get_by_role("button", name="重新验证").click()
    p.wait_for_function("() => window.__pausedLists.length === 1")
    p.evaluate("() => { window.__nativeEpoch = 12; window.__pausedLists.shift().release({ error: 'unauthorized' }); }")
    p.wait_for_timeout(60)
    assert p.evaluate("() => devices[0].authError === 'certificate'"), "Stale-epoch extraIds 401 must NOT bypass nativeNetSwitched guard!"
    p.evaluate("() => { window.__nativeSwitchNetwork(12); }")

    # Finally run cleanly on epoch 12 without interruption -> all pages + pinned row loaded & confirmed ONCE!
    p.evaluate("() => { window.__pauseMatch = null; }")
    p.locator(".deviceCard", has_text="办公机").get_by_role("button", name="重新验证").click()
    p.wait_for_function("() => devices[0].online && !devices[0].authError && devices[0].rows.length === 3")
    assert p.evaluate("() => window.__confirmCalls.filter(c => c.nativeNetEpoch === 12).length === 1")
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


def test_b01_distinguishable_verify_cards_and_reverse_receipts(browser):
    p = open_page(browser)
    # Seed 2 same-name threads + paused tasksLookup queue on cf:alpha (办公机 · Codex)
    p.evaluate("""() => {
      window.__pausedLookups = {}; // clientRequestId -> resolve(obj)
      const origInv = window.Hub.invoke;
      window.Hub.invoke = function(id, cmd, raw) {
        const params = raw ? JSON.parse(raw) : {};
        if (cmd === 'tasksLookup') {
          window.__calls.push({ cmd, p: params, epoch: window.__nativeEpoch });
          window.__pausedLookups[params.clientRequestId] = (resp) => {
            window.reply(id, JSON.stringify(resp));
          };
          return;
        }
        return origInv.call(window.Hub, id, cmd, raw);
      };
      const d = devices.find(x => x.host === 'cf:alpha');
      d.rows = [
        { id: 'th_login_1', kind: 'Codex', title: '修复登录后空白页', workspace: 'web', projectId: 'p1', time: Date.now() - 60000, direct: true },
        { id: 'th_same_name_2', kind: 'Codex', title: '修复登录后空白页', workspace: 'web', projectId: 'p1', time: Date.now() - 30000, direct: true }
      ];
      const baseDay = new Date(2027, 0, 2, 10, 42, 15).getTime();
      // Sub A: existing session '修复登录后空白页' at 10:42:15
      const a = msgQueue.enqueue({
        host: 'cf:alpha', pairId: 'pair_alpha', op: 'send', kind: 'Codex',
        threadId: 'th_login_1', clientRequestId: 'cid-b01-alpha-1111111111111111',
        text: 'SECRET_PROMPT_BODY_A'
      });
      msgQueue.applyOutcome({ host: 'cf:alpha', pairId: 'pair_alpha', clientRequestId: a.submission.clientRequestId, status: 'verify', error: 'uncertain' });
      // Sub A2: second submission with SAME session title in the SAME minute (10:42:48) -> must disambiguate with seconds + #seq!
      const a2 = msgQueue.enqueue({
        host: 'cf:alpha', pairId: 'pair_alpha', op: 'send', kind: 'Codex',
        threadId: 'th_same_name_2', clientRequestId: 'cid-b01-alpha2-222222222222222',
        text: 'SECRET_PROMPT_BODY_A2'
      });
      msgQueue.applyOutcome({ host: 'cf:alpha', pairId: 'pair_alpha', clientRequestId: a2.submission.clientRequestId, status: 'verify', error: 'uncertain' });
      // Sub B: unbound new session at 10:47:05
      const b = msgQueue.enqueue({
        host: 'cf:alpha', pairId: 'pair_alpha', op: 'create', kind: 'Codex',
        formId: 'f_b01', projectId: 'p1', clientRequestId: 'cid-b01-beta-33333333333333333',
        text: 'SECRET_PROMPT_BODY_B'
      });
      msgQueue.applyOutcome({ host: 'cf:alpha', pairId: 'pair_alpha', clientRequestId: b.submission.clientRequestId, status: 'verify', error: 'uncertain' });
      // Force deterministic createdAt timestamps via export/import snapshot
      const snap = msgQueue.exportVerifySnapshot();
      for (const s of snap.submissions) {
        if (s.clientRequestId.includes('alpha-')) s.createdAt = baseDay;
        if (s.clientRequestId.includes('alpha2-')) s.createdAt = baseDay + 33000;
        if (s.clientRequestId.includes('beta-')) s.createdAt = baseDay + 5 * 60000 - 10000;
      }
      msgQueue.clearHost('cf:alpha');
      msgQueue.importVerifySnapshot(snap, new Map([['cf:alpha', { host: 'cf:alpha', pairId: 'pair_alpha' }]]));
      window.__calls = [];
    }""")

    # Open Workbench -> Drafts tab MUST issue ZERO network requests and NEVER leak prompt body into DOM or prefs!
    p.evaluate("() => openWorkbench('drafts')")
    p.wait_for_selector("#sheetBody .workItem")
    net_on_open = p.evaluate("() => window.__calls.filter(c => ['list', 'history', 'tasksLookup'].includes(c.cmd)).length")
    assert net_on_open == 0, f"Opening Workbench must issue 0 network requests, got {net_on_open}"
    sheet_txt = p.inner_text("#sheetBody")
    assert "SECRET_PROMPT_BODY" not in sheet_txt
    assert p.evaluate("() => !JSON.stringify(prefs).includes('修复登录后空白页') && !JSON.stringify(prefs).includes('SECRET_PROMPT_BODY')")

    # Verify all 3 cards are clearly distinguishable:
    items_txt = p.locator("#sheetBody .workItem").all_inner_texts()
    assert len(items_txt) == 3, items_txt
    assert any("新建会话 · 尚未绑定" in t and "10:47" in t and "待核对" in t for t in items_txt), f"Missing unbound create card details: {items_txt}"
    same_min_cards = [t for t in items_txt if "修复登录后空白页" in t]
    assert len(same_min_cards) == 2 and same_min_cards[0] != same_min_cards[1], f"Same-title same-minute cards were not disambiguated: {same_min_cards}"
    assert any("10:42:15" in t for t in same_min_cards) and any("10:42:48" in t for t in same_min_cards), same_min_cards

    # Click Card A (10:42:15) and Card B (新建会话 · 尚未绑定) -> duplicate click on A while checking MUST be disabled!
    card_a = p.locator("#sheetBody .workItem", has_text="10:42:15")
    card_b = p.locator("#sheetBody .workItem", has_text="新建会话 · 尚未绑定")
    card_a.click()
    p.wait_for_function("() => !!window.__pausedLookups['cid-b01-alpha-1111111111111111']")
    assert card_a.is_disabled(), "Card A must be disabled while its lookup is in flight"
    assert not card_b.is_disabled(), "Sibling Card B must remain clickable while Card A is checking"
    card_b.click()
    p.wait_for_function("() => !!window.__pausedLookups['cid-b01-beta-33333333333333333']")

    # Reverse-order receipts: B returns FIRST as inFlight (accepted/creating, NOT bound yet) -> MUST NOT show as failed!
    p.evaluate("""() => {
      window.__pausedLookups['cid-b01-beta-33333333333333333']({
        found: true, inFlight: true, pairId: 'pair_alpha'
      });
    }""")
    p.wait_for_timeout(50)
    b_txt_inflight = p.locator("#sheetBody .workItem", has_text="尚未绑定").inner_text()
    assert "失败" not in b_txt_inflight, f"Accepted-but-unbound task must NEVER display as failed: {b_txt_inflight}"

    # Now A returns confirmed & bound -> A shows '回到原会话', B & A2 remain untouched!
    p.evaluate("""() => {
      window.__pausedLookups['cid-b01-alpha-1111111111111111']({
        found: true, pairId: 'pair_alpha', generation: 'g1',
        task: { taskId: 'tsk_a1', clientRequestId: 'cid-b01-alpha-1111111111111111', kind: 'Codex', threadId: 'th_login_1', status: 'succeeded', updatedAt: Date.now() }
      });
    }""")
    p.wait_for_function("() => document.getElementById('sheetBody').innerText.includes('回到原会话')")
    assert p.evaluate("() => msgQueue.findByRequest('cf:alpha', 'cid-b01-alpha2-222222222222222').status === 'verify'"), "Checking A must not overwrite A2"
    assert p.evaluate("() => window.__calls.filter(c => ['send', 'create', 'resolveInteraction', 'uploadAttachment'].includes(c.cmd)).length === 0")
    assert p.evaluate("() => window.__calls.filter(c => c.cmd === 'tasksLookup').length === 2")

    # Tapping '回到原会话' navigates directly to th_login_1!
    p.locator("#sheetBody .workItem", has_text="回到原会话").click()
    p.wait_for_function("() => view === 'chat' && selected?.r?.id === 'th_login_1'")
    assert not p.errors, p.errors
    p.close()


def test_b02_recheck_races_cold_boot_and_isolation(browser):
    p = open_page(browser)
    # 1. Lookup in flight while user switches to Devices tab -> MUST NOT forcibly yank user to chat!
    #    AND native pendingOp without pairId on same-name computer ('办公机') MUST NOT guess ownership!
    p.evaluate("""() => {
      window.__pausedLookups = {};
      const origInv = window.Hub.invoke;
      window.Hub.invoke = function(id, cmd, raw) {
        const params = raw ? JSON.parse(raw) : {};
        if (cmd === 'tasksLookup') {
          window.__calls.push({ cmd, p: params });
          window.__pausedLookups[params.clientRequestId] = (resp) => window.reply(id, JSON.stringify(resp));
          return;
        }
        return origInv.call(window.Hub, id, cmd, raw);
      };
      // Add an ambiguous native localVerifyOp WITHOUT pairId on same-named '办公机' -> must NOT appear in Workbench!
      localVerifyOps.set('cf:other_same_name|cid-no-pair', {
        host: 'cf:other_same_name', pairId: '', deviceName: '办公机',
        clientRequestId: 'cid-no-pair', op: 'send', kind: 'Codex', threadId: 'th_cf:alpha', at: Date.now()
      });
      // Restored cold-boot verify record WITHOUT text and WITHOUT loaded row title -> shows '已有会话' cleanly!
      const c = msgQueue.enqueue({
        host: 'cf:alpha', pairId: 'pair_alpha', op: 'send', kind: 'Codex',
        threadId: 'th_unloaded_99', clientRequestId: 'cid-b02-cold-11111111111111111', text: ''
      });
      msgQueue.applyOutcome({ host: 'cf:alpha', pairId: 'pair_alpha', clientRequestId: c.submission.clientRequestId, status: 'verify', error: 'uncertain' });
      // Interrupted upload on laptop (100.64.0.9) + corrupt encrypted draft flag check
      const u = uploadMgr.createAttachment({ host: '100.64.0.9', pairId: 'pair_gamma', ownerType: 'draft', ownerId: 'd1', localId: 'loc_g', name: 'spec.pdf', size: 2048, isImage: false });
      uploadMgr.beginAttempt(u.attId);
      uploadMgr.applyResult({ attId: u.attId, attempt: 1, host: '100.64.0.9', pairId: 'pair_gamma', ok: false, error: 'network', offset: 512 });
      window.__attGamma = u.attId;
    }""")
    p.evaluate("() => openWorkbench('drafts')")
    p.wait_for_selector("#sheetBody .workItem")
    # Only the verified pair_alpha record appears (NOT cid-no-pair!), and missing title falls back to '已有会话'
    cards = p.locator("#sheetBody .workItem").all_inner_texts()
    assert len(cards) == 1 and "已有会话" in cards[0], f"Expected 1 fallback '已有会话' card, got: {cards}"

    # Start lookup, then immediately close sheet & switch to Devices tab BEFORE lookup returns!
    p.locator("#sheetBody .workItem").first.click()
    p.wait_for_function("() => !!window.__pausedLookups['cid-b02-cold-11111111111111111']")
    p.evaluate("() => { closeSheet(); show('devices'); }")
    p.evaluate("""() => {
      window.__pausedLookups['cid-b02-cold-11111111111111111']({
        found: true, pairId: 'pair_alpha', generation: 'g1',
        task: { taskId: 'tsk_cold', clientRequestId: 'cid-b02-cold-11111111111111111', kind: 'Codex', threadId: 'th_cf:alpha', status: 'succeeded', updatedAt: Date.now() }
      });
    }""")
    p.wait_for_timeout(60)
    assert p.evaluate("() => view === 'devices'"), "Lookup completion after user switched page MUST NOT yank view to chat!"

    # Re-pair during lookup + encLoadCorrupt protection (never overwrites encrypted file with empty snapshot)
    p.evaluate("""() => {
      window.__encSaveCount = 0;
      const origInv = window.Hub.invoke;
      window.Hub.invoke = function(id, cmd, raw) {
        if (cmd === 'saveEncryptedDrafts') window.__encSaveCount++;
        return origInv.call(window.Hub, id, cmd, raw);
      };
      const r2 = msgQueue.enqueue({
        host: 'cf:alpha', pairId: 'pair_alpha', op: 'create', kind: 'Codex',
        formId: 'f_re', projectId: 'p1', clientRequestId: 'cid-b02-repair-222222222222222', text: ''
      });
      msgQueue.applyOutcome({ host: 'cf:alpha', pairId: 'pair_alpha', clientRequestId: r2.submission.clientRequestId, status: 'verify', error: 'uncertain' });
      openWorkbench('drafts');
    }""")
    p.locator("#sheetBody .workItem", has_text="尚未绑定").click()
    p.wait_for_function("() => !!window.__pausedLookups['cid-b02-repair-222222222222222']")
    # Re-pair cf:alpha to pair_alpha_new while lookup is in flight!
    p.evaluate("() => { devices[0].pairId = 'pair_alpha_new'; if (workSheet) workSheet(); }")
    assert p.locator("#sheetBody .workItem").count() == 0, "Re-pairing must immediately hide old-pair verify card"
    p.evaluate("""() => {
      window.__pausedLookups['cid-b02-repair-222222222222222']({
        found: true, pairId: 'pair_alpha', generation: 'g1',
        task: { taskId: 'tsk_old', clientRequestId: 'cid-b02-repair-222222222222222', kind: 'Codex', threadId: 'th_cf:alpha', status: 'succeeded', updatedAt: Date.now() }
      });
    }""")
    p.wait_for_timeout(50)
    # Simulate corrupt encrypted draft load -> persistEncryptedDraftsNow MUST refuse to overwrite corrupt file with empty data!
    p.evaluate("""async () => {
      prefs.persistDraftsEncrypted = true;
      encLoadCorrupt = true;
      await persistEncryptedDraftsNow();
    }""")
    assert p.evaluate("() => window.__encSaveCount === 0"), "Corrupt encrypted draft file MUST NOT be overwritten!"
    assert p.evaluate("() => uploadMgr.get(window.__attGamma).host === '100.64.0.9' && uploadMgr.get(window.__attGamma).pairId === 'pair_gamma'")
    assert p.evaluate("() => !window.__calls.some(c => ['send', 'create'].includes(c.cmd))")
    assert not p.errors, p.errors
    p.close()


def test_b03_accepted_pending_bind_and_native_verify_ops(browser):
    # Regressions for blind-review MEDIUM #3 (accepted/pending_bind per-card disable + inFlight)
    # and MEDIUM #4 (native-only localVerifyOps surfaces #workOpen, queries ONLY tapped item, disables & flips to '回到原会话')
    p = open_page(browser)
    p.evaluate("async () => { await reconcilePendingOps(); }")
    p.wait_for_timeout(40)
    p.evaluate("""() => {
      window.__pausedLookups = {};
      const origInv = window.Hub.invoke;
      window.Hub.invoke = function(id, cmd, raw) {
        const params = raw ? JSON.parse(raw) : {};
        if (cmd === 'tasksLookup') {
          window.__calls.push({ cmd, p: params });
          window.__pausedLookups[params.clientRequestId] = (resp) => window.reply(id, JSON.stringify(resp));
          return;
        }
        return origInv.call(window.Hub, id, cmd, raw);
      };
      // 1. Native-only localVerifyOps (empty msgQueue, default persistDraftsEncrypted=false) -> MUST surface #workOpen!
      const t0 = new Date(2027, 0, 2, 11, 10, 0).getTime();
      window.__mockPendingOps = [
        { host: 'cf:alpha', pairId: 'pair_alpha', clientRequestId: 'cid-nat-1', op: 'send', kind: 'Codex', threadId: 'th_cf:alpha', at: t0 },
        { host: 'cf:alpha', pairId: 'pair_alpha', clientRequestId: 'cid-nat-2', op: 'create', kind: 'Codex', threadId: '', at: t0 + 60000 }
      ];
      const prevInv2 = window.Hub.invoke;
      window.Hub.invoke = function(id, cmd, raw) {
        if (cmd === 'getPendingOps') return setTimeout(() => window.reply(id, JSON.stringify({ items: window.__mockPendingOps })), 5);
        return prevInv2.call(window.Hub, id, cmd, raw);
      };
      for (const it of window.__mockPendingOps) {
        localVerifyOps.set(it.host + '|' + it.clientRequestId, { ...it });
      }
      updateWorkStrip();
    }""")
    assert p.is_visible("#workOpen"), "Native localVerifyOps with valid pairId must surface #workOpen"
    p.click("#workOpen")
    p.locator(".workTabs button").nth(1).click()
    p.evaluate("() => { window.__calls = []; }")

    # Click ONLY Card 1 (cid-nat-1) -> MUST query ONLY cid-nat-1 (1 lookup, NOT 2!), disable Card 1, keep Card 2 enabled!
    c1 = p.locator("#sheetBody .workItem", has_text="11:10")
    c2 = p.locator("#sheetBody .workItem", has_text="11:11")
    c1.click()
    p.wait_for_function("() => !!window.__pausedLookups['cid-nat-1']")
    assert c1.is_disabled(), "Native verify card 1 must disable during lookup"
    assert not c2.is_disabled(), "Native verify card 2 must remain clickable"
    assert p.evaluate("() => window.__calls.filter(c => c.cmd === 'tasksLookup').length === 1"), "Must query ONLY the tapped native op!"

    # Resolve cid-nat-1 -> flips in-place to '回到原会话' without mutating other ops!
    p.evaluate("""() => {
      window.__pausedLookups['cid-nat-1']({
        found: true, pairId: 'pair_alpha', generation: 'g1',
        task: { taskId: 'tsk_nat_1', clientRequestId: 'cid-nat-1', kind: 'Codex', threadId: 'th_cf:alpha', status: 'succeeded', updatedAt: Date.now() }
      });
    }""")
    p.wait_for_function("() => document.getElementById('sheetBody').innerText.includes('回到原会话')")
    p.evaluate("closeSheet()")

    # 2. Accepted + pending_bind submission in msgQueue -> per-card disable during lookup + inFlight keeps processing without error!
    p.evaluate("""() => {
      window.__mockPendingOps = [];
      localVerifyOps.clear();
      const s = msgQueue.enqueue({
        host: 'cf:alpha', pairId: 'pair_alpha', op: 'create', kind: 'Codex',
        formId: 'f_pb', projectId: 'p1', clientRequestId: 'cid-pb-333333333333333333333333', text: 'pb'
      });
      msgQueue.reconcileReceipt({
        host: 'cf:alpha', pairId: 'pair_alpha', clientRequestId: s.submission.clientRequestId,
        status: 'accepted', taskId: 'tsk_pb'
      });
      window.__calls = [];
      openWorkbench('drafts');
    }""")
    pb_card = p.locator("#sheetBody .workItem", has_text="尚未绑定")
    pb_card.click()
    p.wait_for_function("() => !!window.__pausedLookups['cid-pb-333333333333333333333333']")
    assert pb_card.is_disabled(), "Accepted pending_bind card must disable during lookup!"
    # Resolve with inFlight:true -> re-enables cleanly without error toast!
    p.evaluate("""() => {
      by('toast').textContent = '';
      window.__pausedLookups['cid-pb-333333333333333333333333']({ found: true, inFlight: true, pairId: 'pair_alpha' });
    }""")
    p.wait_for_function("() => !document.querySelector('#sheetBody .workItem').disabled")
    assert "暂未核实" not in (p.locator("#toast").text_content() or "")
    assert "处理中" in pb_card.inner_text() and "失败" not in pb_card.inner_text()
    assert not p.errors, p.errors
    p.close()


def test_u01_responsive_ergonomics(browser):
    p = open_page(browser)
    # Normal home inbox MUST have zero extra permanent rows (idle workStrip=0px, updateBanner hidden, netPill hidden)
    assert p.evaluate("() => !by('workOpen').offsetHeight && by('updateBanner').hidden && by('netPill').hidden")

    # Verify Files return button, Computers Settings drawer, and Workbench entry across 320/360/390/412, dark mode, 130% font, keyboard, gesture & 3-button insets, and landscape
    p.locator(".threadCard").first.click()
    p.wait_for_selector("#messages .msgWrap")

    for w in (320, 360, 390, 412):
        p.set_viewport_size({"width": w, "height": 800})
        # Test both gesture nav inset (16px) and 3-button nav inset (48px), dark theme, and 130% font scaling
        for nav_inset, theme, font_pct in [(16, "light", "100%"), (48, "dark", "130%")]:
            p.evaluate("""([inset, th, fs]) => {
              document.documentElement.style.setProperty('--safe-bottom', inset + 'px');
              document.documentElement.dataset.theme = th;
              document.documentElement.style.fontSize = fs;
              by('state').textContent = '连接中断 · 请核对网络后重试';
            }""", [nav_inset, theme, font_pct])
            p.wait_for_timeout(40)
            ok = p.evaluate("""() => {
              if (document.documentElement.scrollWidth > window.innerWidth + 1) return 'overflow';
              const hdr = document.querySelector('#chat .chatHeader').getBoundingClientRect();
              const menu = by('menuBtn').getBoundingClientRect();
              const title = by('title').getBoundingClientRect();
              const more = by('chatMoreBtn').getBoundingClientRect();
              if (menu.right > title.left + 1 || title.right > more.left + 1) return 'header_overlap';
              if (hdr.height > 76) return 'header_tall:' + hdr.height;
              const send = by('send').getBoundingClientRect();
              const state = by('state').getBoundingClientRect();
              if (state.top < send.bottom - 1 && state.right > send.left) return 'state_overlaps_send';
              const hit = document.elementFromPoint(send.left + send.width / 2, send.top + send.height / 2);
              if (!by('send').contains(hit)) return 'send_obscured';
              return 'ok';
            }""")
            assert ok == "ok", f"U01 failed at width={w} inset={nav_inset} theme={theme} font={font_pct}: {ok}"

        # Soft keyboard open check: #send must remain visible and hittable
        p.evaluate("() => { document.documentElement.style.fontSize = '100%'; by('state').textContent = ''; window.keyboardChanged(true); }")
        p.set_viewport_size({"width": w, "height": 420})
        assert p.evaluate("""() => {
          const r = by('send').getBoundingClientRect();
          return r.height >= 43.5 && r.bottom <= window.innerHeight && by('send').contains(document.elementFromPoint(r.left + 12, r.top + 12));
        }"""), f"U01 keyboard #send check failed at {w}px"
        p.evaluate("() => window.keyboardChanged(false)")

    # Landscape check (844x390) + Files back bar + Settings drawer + Workbench entrypoints
    p.set_viewport_size({"width": 844, "height": 390})
    p.wait_for_timeout(50)
    assert p.evaluate("() => document.documentElement.scrollWidth <= 845")
    p.click("#chatMoreBtn")
    p.locator("#sheetBody .sheetOption", has_text="浏览工作区文件").click()
    p.wait_for_selector("#files:not([hidden])")
    assert p.locator("#filesBackBtn").is_visible()
    p.click("#filesBackBtn")
    p.wait_for_selector("#inbox:not([hidden])")
    p.click("#compactFilterBtn")
    p.locator("#sheetBody .sheetOption", has_text="最近工作台与草稿").click()
    p.wait_for_selector("#sheetBody .workTabs")
    p.evaluate("closeSheet()")
    p.click("#devicesBtn")
    p.click("#devicesSettingsBtn")
    p.wait_for_selector("#devicesSettingsDrawer:not([hidden])")
    assert not p.errors, p.errors
    p.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        test_a01_and_a02_network_switch_revalidation(b)
        test_a03_paginated_and_extra_ids_midflight_switch(b)
        test_a04_and_a05_isolation_and_watch_wakeup(b)
        test_b01_distinguishable_verify_cards_and_reverse_receipts(b)
        test_b02_recheck_races_cold_boot_and_isolation(b)
        test_b03_accepted_pending_bind_and_native_verify_ops(b)
        test_u01_responsive_ergonomics(b)
        b.close()
    print("0.19.1 Batch A (A01-A05) + Batch B (B01-B03) + U01 PASSED")
