"""0.16.0 G1 UI regression suite (A01-A05): offline diagnostics, transport labels, fast health vs slow list/models, error taxonomy, race cancellation & anonymized copy."""
import json
from playwright.sync_api import sync_playwright
from ui_v0120 import mount_routes

BASE_MOCK = r"""
(() => {
  const now = Date.now();
  window.__calls = [];
  window.__copied = [];
  window.__cancelHealth = [];
  window.__cfg = {
    networkAvailable: true,
    devices: [
      { host: 'et:lap', name: 'SECRET_CANARY_LAPTOP', ip: 'P2P · lap1', mode: 'easytier', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: now, reason: '' } },
      { host: 'cf:SECRET_CANARY.corp.local', name: 'SECRET_CANARY_OFFICE', ip: 'SECRET_CANARY.corp.local', mode: 'tunnel', connSnapshot: { route: 'tunnel', attempt: 0, phase: 'idle', observedAt: now, reason: '' } },
      { host: '100.64.0.9', name: 'GPU-box', ip: '100.64.0.9', mode: 'tailscale', connSnapshot: { route: 'tailscale', attempt: 0, phase: 'idle', observedAt: now, reason: '' } },
      { host: 'mesh:weird', name: '自定义节点', ip: 'mesh:weird', mode: 'custom_mesh', connSnapshot: { route: 'custom_mesh', attempt: 0, phase: 'idle', observedAt: now, reason: '' } }
    ],
    listMode: {},      // host -> 'ok' | 'offline' | 'timeout' | 'unauthorized' | 'certificate'
    healthMode: {},    // host -> { delay, resp }
    diagSummary: {},   // host -> resp
    diagHarness: {},   // host|hid -> resp
    prefs: {}
  };

  function reply(id, obj, delay = 10) {
    setTimeout(() => window.reply && window.reply(id, JSON.stringify(obj)), delay);
  }

  window.Hub = {
    invoke(id, cmd, raw) {
      const p = raw ? JSON.parse(raw) : {};
      window.__calls.push({ cmd, p, at: Date.now() });
      if (cmd === 'appInfo') return reply(id, { versionName: '0.16.0', versionCode: 50, canInstall: true, hasCachedApk: false, notifGranted: true, watching: false });
      if (cmd === 'watchState') return reply(id, { watching: false, notifGranted: true, stopReason: '' });
      if (cmd === 'getPrefs') return reply(id, window.__cfg.prefs);
      if (cmd === 'setPrefs') { window.__cfg.prefs = p; return reply(id, { ok: true, writeGen: 1 }); }
      if (cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs') return reply(id, { ok: true });
      if (cmd === 'getPendingOps' || cmd === 'getUploads') return reply(id, { items: [] });
      if (cmd === 'copy') { window.__copied.push(p.text || ''); return reply(id, { ok: true }); }
      if (cmd === 'devices' || cmd === 'connStatus') {
        return reply(id, { devices: window.__cfg.devices, networkAvailable: window.__cfg.networkAvailable });
      }
      if (cmd === 'cancelHealth') {
        window.__cancelHealth.push(p.host);
        return reply(id, { ok: true });
      }
      if (cmd === 'health') {
        const cfg = window.__cfg.healthMode[p.host];
        if (!window.__cfg.networkAvailable) {
          return reply(id, { ok: false, error: 'noNetwork', networkAvailable: false, transport: 'tunnel', latencyMs: 0 }, 10);
        }
        if (cfg) {
          return reply(id, cfg.resp, cfg.delay ?? 15);
        }
        const dev = window.__cfg.devices.find(d => d.host === p.host);
        return reply(id, {
          ok: true, httpStatus: 200, networkAvailable: true, version: '0.16.0', apiVersion: 2,
          pairId: 'pair_' + p.host, generation: 'gen1', transport: dev?.mode || 'unknown',
          features: { healthV1: true, diagnosticsV2: true, diagnostics: true }, latencyMs: 42
        }, 15);
      }
      if (cmd === 'diagnostics') {
        if (p.mode === 'harness') {
          const custom = window.__cfg.diagHarness[p.host + '|' + p.harnessId];
          return reply(id, custom || {
            ok: true, mode: 'harness', version: '0.16.0', transport: 'tunnel',
            harness: { id: p.harnessId, name: p.harnessId, protocol: 'http', available: true, modelStatus: 'ok', modelCount: 2, modelNote: '已读取 2 个模型', features: {} }
          }, 25);
        }
        const custom = window.__cfg.diagSummary[p.host];
        return reply(id, custom || {
          ok: true, mode: 'summary', version: '0.16.0', apiVersion: 2, transport: 'tunnel',
          permissions: { control: true, approve: true, upload: true, collab: true, artifacts: true },
          orchestration: { state: 'ready', note: '正常' },
          workspaces: { recentCount: 2 },
          harnesses: [
            { id: 'Codex', name: 'Codex', protocol: 'stdio', available: true, modelStatus: 'unchecked', modelCount: 0, modelNote: '未检测', features: {} },
            { id: 'Pi', name: 'Pi', protocol: 'http', available: false, modelStatus: 'error', modelCount: 0, modelNote: '服务不可达', features: {} }
          ]
        }, 20);
      }
      if (cmd === 'list') {
        const mode = window.__cfg.listMode[p.host] || 'ok';
        if (mode !== 'ok') {
          return reply(id, { error: mode }, 20);
        }
        const dev = window.__cfg.devices.find(d => d.host === p.host);
        return reply(id, {
          rows: [{ id: 'th_' + p.host, kind: 'Codex', title: '会话_' + p.host, workspace: 'D:/work', projectId: 'p1', time: now }],
          remaining: 0, control: true, approve: true, upload: true, collab: true, artifacts: true,
          pairId: 'pair_' + p.host, version: '0.16.0', apiVersion: 2, transport: dev?.mode || 'unknown',
          features: { tasks: true, diagnostics: true, healthV1: true, diagnosticsV2: true },
          harnesses: [{ id: 'Codex', name: 'Codex', protocol: 'stdio', supportsModels: true, features: {} }],
          latencyMs: 35
        }, 20);
      }
      if (cmd === 'tasksSnapshot') return reply(id, { pairId: 'pair_' + p.host, generation: 'gen1', cursor: 1, tasks: [], interactions: [], externalBusy: [] });
      if (cmd === 'history') return reply(id, { messages: [], direct: true, revision: 'r1', kind: 'Codex' });
      if (cmd === 'options') return reply(id, { models: [{ id: 'gpt-5', name: 'GPT-5', levels: [] }] });
      if (cmd === 'queueStatus') return reply(id, { ok: true, items: [] });
      if (cmd === 'forget') {
        window.__cfg.devices = window.__cfg.devices.filter(d => d.host !== p.host);
        return reply(id, { devices: window.__cfg.devices, remote: true });
      }
      return reply(id, { ok: true });
    }
  };
})();
"""


def new_page(browser, extra_js=""):
    p = browser.new_page(viewport={"width": 390, "height": 844})
    p.set_default_timeout(6000)
    p.add_init_script(BASE_MOCK + "\n" + extra_js)
    mount_routes(p)
    p.goto("https://app.agenthub.invalid/index.html")
    p.wait_for_selector("#devicesBtn")
    return p


def test_a01_offline_cold_start(browser):
    # A01: Cold start offline, no serverFeatures cache -> diagnostics MUST open immediately & show unknown layers honestly
    js = """
      window.__cfg.networkAvailable = false;
      window.__cfg.listMode = {
        'et:lap': 'offline',
        'cf:SECRET_CANARY.corp.local': 'offline',
        '100.64.0.9': 'offline',
        'mesh:weird': 'offline'
      };
    """
    p = new_page(browser, js)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.click("#devicesBtn")
    p.wait_for_selector(".deviceCard")
    cards = p.locator(".deviceCard")
    assert cards.count() == 4
    # Diagnostics button is present & enabled on offline card with NO serverFeatures cache
    office_card = cards.nth(1)
    diag_btn = office_card.locator(".diagBtn")
    assert diag_btn.is_visible() and diag_btn.is_enabled(), "Offline diagnostics button must stay enabled"
    diag_btn.click()
    p.wait_for_selector("#sheetVeil:not([hidden])")
    body = p.locator("#sheetBody").inner_text()
    assert "手机网络不可用" in body, body
    assert "尚未检测" in body, body
    assert "已关机" not in body and "未登录" not in body
    p.evaluate("closeSheet()")

    # Manage menu ALSO has diagnostics & single-PC reconnect when offline
    office_card.locator("button", has_text="管理").click()
    p.wait_for_selector("#sheetVeil:not([hidden])")
    mbody = p.locator("#sheetBody").inner_text()
    assert "连接与能力诊断" in mbody and "仅重连此电脑" in mbody, mbody
    assert not errors, errors
    p.close()


def test_a02_transport_labels_and_unknown(browser):
    # A02: EasyTier / Cloudflare / Tailscale / unknown stay consistent across cards, sheet & copied summary
    p = new_page(browser)
    p.click("#devicesBtn")
    p.wait_for_selector(".deviceCard .modeBadge")
    badges = [p.locator(".deviceCard .modeBadge").nth(i).inner_text() for i in range(4)]
    assert badges == ["EasyTier", "Cloudflare", "Tailscale", "未知通道"], badges

    # Open unknown transport card diagnostics and copy anonymized summary
    p.locator(".deviceCard").nth(3).locator(".diagBtn").click()
    p.wait_for_selector(".diagCopyBtn")
    body = p.locator("#sheetBody").inner_text()
    assert "未知通道" in body and "Tailscale" not in body, body
    p.click(".diagCopyBtn")
    p.wait_for_timeout(120)
    copied = json.loads(p.evaluate("window.__copied[window.__copied.length - 1]"))
    assert copied["transport"] == "unknown", copied
    p.close()


def test_a03_health_vs_slow_list_and_on_demand_deep(browser):
    # A03: List fails/times out on office, but /health succeeds -> "电脑可达，会话列表未就绪", on-demand summary & per-harness probe work!
    js = """
      window.__cfg.listMode['cf:SECRET_CANARY.corp.local'] = 'timeout';
    """
    p = new_page(browser, js)
    p.click("#devicesBtn")
    p.wait_for_selector(".deviceCard")
    office_card = p.locator(".deviceCard").nth(1)
    office_card.locator(".diagBtn").click()
    p.wait_for_selector(".diagActionBar")
    p.wait_for_timeout(150)
    body = p.locator("#sheetBody").inner_text()
    assert "电脑可达，会话列表未就绪" in body, body
    assert "AgentHub v0.16.0 服务正常" in body, body

    # Trigger on-demand deep summary -> shows Codex unchecked & Pi unavailable without auto-probing models
    p.locator(".diagActionBar button", has_text="深度诊断").click()
    p.wait_for_selector(".diagHarnessRow")
    body2 = p.locator("#sheetBody").inner_text()
    assert "未检测" in body2 or "尚未检测" in body2, body2
    assert "服务不可达" in body2, body2

    # Per-harness model probe on Codex
    p.locator(".diagHarnessRow button", has_text="测模型").first.click()
    p.wait_for_timeout(150)
    body3 = p.locator("#sheetBody").inner_text()
    assert "已读取 2 个模型" in body3, body3
    p.close()


def test_a04_gateway_unauth_cert_separation(browser):
    # A04: gatewayError vs unauthorized vs certificate -> distinct wording; auth/cert stop retry & disable reconnect
    js = """
      window.__cfg.listMode['cf:SECRET_CANARY.corp.local'] = 'offline';
      window.__cfg.healthMode['cf:SECRET_CANARY.corp.local'] = {
        delay: 15,
        resp: { ok: false, error: 'gatewayError', httpStatus: 502, networkAvailable: true, transport: 'tunnel', latencyMs: 80 }
      };
      window.__cfg.listMode['100.64.0.9'] = 'offline';
      window.__cfg.healthMode['100.64.0.9'] = {
        delay: 15,
        resp: { ok: false, error: 'unauthorized', httpStatus: 401, networkAvailable: true, transport: 'tailscale', latencyMs: 50 }
      };
      window.__cfg.listMode['et:lap'] = 'offline';
      window.__cfg.healthMode['et:lap'] = {
        delay: 15,
        resp: { ok: false, error: 'certificate', httpStatus: 0, networkAvailable: true, transport: 'easytier', latencyMs: 45 }
      };
    """
    p = new_page(browser, js)
    p.click("#devicesBtn")
    p.wait_for_selector(".deviceCard")

    # 1. Gateway error 502 on Cloudflare
    p.locator(".deviceCard").nth(1).locator(".diagBtn").click()
    p.wait_for_timeout(120)
    gw_text = p.locator("#sheetBody").inner_text()
    assert "已到达公网入口，未确认电脑端服务" in gw_text, gw_text
    assert p.locator(".diagActionBar button", has_text="仅重连此电脑").is_enabled()
    p.evaluate("closeSheet()")

    # 2. Unauthorized 401 on Tailscale
    p.locator(".deviceCard").nth(2).locator(".diagBtn").click()
    p.wait_for_timeout(120)
    unauth_text = p.locator("#sheetBody").inner_text()
    assert "401" in unauth_text and "停止自动重试" in unauth_text, unauth_text
    assert p.locator(".diagActionBar button", has_text="仅重连此电脑").is_disabled()
    p.evaluate("closeSheet()")

    # 3. Certificate mismatch on EasyTier
    p.locator(".deviceCard").nth(0).locator(".diagBtn").click()
    p.wait_for_timeout(120)
    cert_text = p.locator("#sheetBody").inner_text()
    assert "证书" in cert_text and "停止自动重试" in cert_text, cert_text
    assert p.locator(".diagActionBar button", has_text="仅重连此电脑").count()==0
    assert p.locator(".diagActionBar button", has_text="重新验证证书").is_enabled()
    assert gw_text != unauth_text and unauth_text != cert_text
    # Periodic refresh({skipAuthError:true}) MUST skip auth-failed & cert-mismatched hosts (0 auto-retries!)
    p.evaluate("window.__calls = []")
    p.evaluate("() => refresh({skipAuthError:true})")
    retried_auth_hosts = [c["p"].get("host") for c in p.evaluate("window.__calls") if c["cmd"] == "list" and c["p"].get("host") in ("100.64.0.9", "et:lap")]
    assert not retried_auth_hosts, f"Auth/cert failed hosts must NOT be retried by periodic refresh(): {retried_auth_hosts}"
    p.close()


def test_a05_cancel_race_and_anonymized_copy(browser):
    # A05: Slow health probe cancelled on close/switch -> late reply ignored; copied summary strips all SECRET_CANARY markers
    js = """
      window.__cfg.listMode['cf:SECRET_CANARY.corp.local'] = 'offline';
      window.__cfg.healthMode['cf:SECRET_CANARY.corp.local'] = {
        delay: 400,
        resp: { ok: false, error: 'gatewayError', httpStatus: 522, networkAvailable: true, transport: 'tunnel', latencyMs: 390 }
      };
    """
    p = new_page(browser, js)
    p.click("#devicesBtn")
    p.wait_for_selector(".deviceCard")

    # Open office (slow 400ms health), immediately close & open laptop
    p.locator(".deviceCard").nth(1).locator(".diagBtn").click()
    p.wait_for_selector("#sheetVeil:not([hidden])")
    p.evaluate("closeSheet()")
    cancelled = p.evaluate("window.__cancelHealth")
    assert "cf:SECRET_CANARY.corp.local" in cancelled, cancelled

    p.locator(".deviceCard").nth(0).locator(".diagBtn").click()
    p.wait_for_timeout(520)  # Wait past slow office reply
    lap_body = p.locator("#sheetBody").inner_text()
    assert "EasyTier" in lap_body and "522" not in lap_body, lap_body

    # Copy anonymized summary and verify ZERO sensitive markers leak!
    p.click(".diagCopyBtn")
    p.wait_for_timeout(100)
    raw_copy = p.evaluate("window.__copied[window.__copied.length - 1]")
    assert "SECRET_CANARY" not in raw_copy, raw_copy
    assert "corp.local" not in raw_copy, raw_copy
    parsed = json.loads(raw_copy)
    assert parsed["schema"] == "agenthub-diag-v2"
    assert parsed["transport"] == "easytier"
    assert "device" not in parsed and "host" not in parsed
    p.close()


def test_b01_single_pc_isolation_preserves_other_streams_and_uploads(browser):
    # B01: Laptop actively streaming + GPU-box uploading -> reconnecting office makes ZERO calls to lap/gpu and leaves stream & upload intact!
    js = r"""
      window.__cfg.devices = [
        { host: 'et:lap', name: '笔记本', ip: 'P2P · lap1', mode: 'easytier', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: Date.now(), reason: '' } },
        { host: 'cf:office', name: '办公机', ip: 'office.example', mode: 'tunnel', connSnapshot: { route: 'tunnel', attempt: 0, phase: 'idle', observedAt: Date.now(), reason: '' } },
        { host: '100.64.0.9', name: 'GPU-box', ip: '100.64.0.9', mode: 'tailscale', connSnapshot: { route: 'tailscale', attempt: 0, phase: 'idle', observedAt: Date.now(), reason: '' } }
      ];
      window.__cfg.listMode = { 'cf:office': 'offline' };
    """
    p = new_page(browser, js)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.wait_for_selector("#threads .threadCard")

    # Simulate laptop streaming in open chat + GPU-box active upload in uploadMgr
    p.locator("#threads .threadCard", has_text="会话_et:lap").click()
    p.wait_for_selector("#chat:not([hidden])")
    p.evaluate(r"""() => {
      selected.streaming = true;
      selected.runId = 'run_lap_1';
      activeStream = { id: 901, s: selected };
      const rec = uploadMgr.createAttachment({
        host: '100.64.0.9', pairId: 'pair_100.64.0.9', ownerType: 'draft', ownerId: 'gpu_draft_1',
        localId: 'loc_gpu_1', name: 'gpu.png', mimeType: 'image/png', size: 1024, isImage: true
      });
      uploadMgr.beginAttempt(rec.attId);
      window.__gpuAttId = rec.attId;
      // Office now comes back online when reconnected!
      window.__cfg.listMode['cf:office'] = 'ok';
      window.__calls = [];
    }""")

    # Trigger single-PC reconnect ONLY on office
    res = p.evaluate("() => orderedReconnectRecovery({ reason: 'single', targetHost: 'cf:office' })")
    assert res["results"][0]["status"] == "ok", res

    calls = p.evaluate("window.__calls")
    non_office_net_cmds = [
        c for c in calls
        if c["cmd"] in ("list", "health", "tasksSnapshot", "tasksLookup", "uploadStatus", "uploadFinish", "queueStatus", "send", "create")
        and c["p"].get("host") != "cf:office"
    ]
    assert not non_office_net_cmds, f"Unexpected calls to non-target devices: {non_office_net_cmds}"

    # Verify laptop active stream and GPU-box upload are completely untouched!
    assert p.evaluate("() => activeStream && activeStream.id === 901 && selected.streaming === true")
    assert p.evaluate("() => uploadMgr.get(window.__gpuAttId)?.status === 'uploading'")
    assert not errors, errors
    p.close()


def test_b02_coalesce_10_clicks_and_parallel_global_summary(browser):
    # B02: 10 rapid single-PC clicks coalesce to 1 active recovery; global refresh with 1 slow/failing PC returns honest partial summary
    js = r"""
      window.__cfg.devices = [
        { host: 'et:lap', name: '笔记本', ip: 'P2P · lap1', mode: 'easytier', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: Date.now(), reason: '' } },
        { host: 'cf:office', name: '办公机', ip: 'office.example', mode: 'tunnel', connSnapshot: { route: 'tunnel', attempt: 0, phase: 'idle', observedAt: Date.now(), reason: '' } },
        { host: '100.64.0.9', name: 'GPU-box', ip: '100.64.0.9', mode: 'tailscale', connSnapshot: { route: 'tailscale', attempt: 0, phase: 'idle', observedAt: Date.now(), reason: '' } }
      ];
    """
    p = new_page(browser, js)
    p.wait_for_selector("#threads .threadCard")
    p.evaluate("window.__calls = []")
    # Fire 10 concurrent single-PC recovery requests for office
    results = p.evaluate(r"""async () => {
      const ps = [];
      for (let i = 0; i < 10; i++) ps.push(orderedReconnectRecovery({ reason: 'single', targetHost: 'cf:office' }));
      return await Promise.all(ps);
    }""")
    assert len(results) == 10
    office_lists = [c for c in p.evaluate("window.__calls") if c["cmd"] == "list" and c["p"].get("host") == "cf:office"]
    assert len(office_lists) == 1, f"Expected coalesced 1 list call, got {len(office_lists)}"

    # Now make office fail while lap & gpu succeed -> global refresh reports honest "2 台已恢复，1 台待检查"
    p.evaluate("window.__cfg.listMode['cf:office'] = 'offline'")
    g_res = p.evaluate("() => orderedReconnectRecovery({ reason: 'manual' })")
    assert "2 台已恢复，1 台待检查" in g_res["summaryText"], g_res
    p.close()


def test_b03_b05_pending_ops_and_queue_no_duplicate_writes(browser):
    # B03 + B05: Pending ops lookup reconciles found=true once and keeps found=false as verify; ZERO duplicate send/create/queueEnqueue/resolveInteraction!
    js = r"""
      window.__cfg.devices = [
        { host: 'et:lap', name: '笔记本', ip: 'P2P · lap1', mode: 'easytier', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: Date.now(), reason: '' } },
        { host: 'cf:office', name: '办公机', ip: 'office.example', mode: 'tunnel', connSnapshot: { route: 'tunnel', attempt: 0, phase: 'idle', observedAt: Date.now(), reason: '' } }
      ];
      const origInvoke = window.Hub.invoke;
      window.Hub.invoke = function(id, cmd, raw) {
        const p = raw ? JSON.parse(raw) : {};
        if (cmd === 'getPendingOps') {
          window.__calls.push({ cmd, p });
          return setTimeout(() => window.reply(id, JSON.stringify({
            items: [
              { host: 'cf:office', clientRequestId: 'cid-delivered-111111111111111111', op: 'create', kind: 'Codex', threadId: '', at: Date.now() - 5000 },
              { host: 'cf:office', clientRequestId: 'cid-missing-22222222222222222222', op: 'send', kind: 'Codex', threadId: 'th_cf:office', at: Date.now() - 5000 },
              { host: 'et:lap', clientRequestId: 'cid-other-host-3333333333333333', op: 'send', kind: 'Codex', threadId: 'th_et:lap', at: Date.now() - 5000 }
            ]
          })), 10);
        }
        if (cmd === 'tasksLookup') {
          window.__calls.push({ cmd, p });
          if (p.clientRequestId === 'cid-delivered-111111111111111111') {
            return setTimeout(() => window.reply(id, JSON.stringify({
              found: true, inFlight: false, task: { taskId: 'tk_deliv', status: 'succeeded', threadId: 'th_cf:office' }
            })), 10);
          }
          return setTimeout(() => window.reply(id, JSON.stringify({ found: false, inFlight: false, task: null })), 10);
        }
        return origInvoke.call(window.Hub, id, cmd, raw);
      };
    """
    p = new_page(browser, js)
    p.wait_for_selector("#threads .threadCard")
    p.wait_for_timeout(250)
    p.evaluate(r"""() => {
      msgQueue.enqueue({ host: 'cf:office', pairId: 'pair_cf:office', op: 'create', kind: 'Codex', threadId: '', formId: 'f1', clientRequestId: 'cid-delivered-111111111111111111', text: '已送达' });
      msgQueue.reconcileReceipt({ host: 'cf:office', pairId: 'pair_cf:office', clientRequestId: 'cid-delivered-111111111111111111', status: 'verify' });
      msgQueue.enqueue({ host: 'cf:office', pairId: 'pair_cf:office', op: 'send', kind: 'Codex', threadId: 'th_cf:office', clientRequestId: 'cid-missing-22222222222222222222', text: '未到达' });
      msgQueue.reconcileReceipt({ host: 'cf:office', pairId: 'pair_cf:office', clientRequestId: 'cid-missing-22222222222222222222', status: 'verify' });
      window.__calls = [];
    }""")
    p.evaluate("() => orderedReconnectRecovery({ reason: 'single', targetHost: 'cf:office' })")
    calls = p.evaluate("window.__calls")
    # Zero lookups for et:lap, zero duplicate send/create/queueEnqueue/resolveInteraction!
    assert not [c for c in calls if c["cmd"] == "tasksLookup" and c["p"].get("host") == "et:lap"], calls
    assert not [c for c in calls if c["cmd"] in ("send", "create", "queueEnqueue", "resolveInteraction")], calls
    # Missing submission stays verify (NOT silently dropped or re-sent)
    missing_st = p.evaluate("() => msgQueue.listAll().find(x => x.clientRequestId === 'cid-missing-22222222222222222222')?.status")
    assert missing_st == "verify", missing_st
    p.close()


def test_b04_composer_typing_selection_and_scroll_preserved(browser):
    # B04: User typing Chinese with selection range & scrolled up in lap chat while office reconnects -> 0 disruption!
    js = r"""
      window.__cfg.devices = [
        { host: 'et:lap', name: '笔记本', ip: 'P2P · lap1', mode: 'easytier', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: Date.now(), reason: '' } },
        { host: 'cf:office', name: '办公机', ip: 'office.example', mode: 'tunnel', connSnapshot: { route: 'tunnel', attempt: 0, phase: 'idle', observedAt: Date.now(), reason: '' } }
      ];
    """
    p = new_page(browser, js)
    p.wait_for_selector("#threads .threadCard")
    p.locator("#threads .threadCard", has_text="会话_et:lap").click()
    p.wait_for_selector("#message")
    p.wait_for_function("() => !!selected && !!selected.history")
    p.evaluate(r"""() => {
      const box = by('messages');
      box.innerHTML = '<div style="height:2400px">长历史消息内容</div>';
      box.scrollTop = 420;
      const ta = by('message');
      ta.focus();
      ta.value = '正在输入中文草稿不被覆盖';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.setSelectionRange(2, 6);
    }""")
    p.evaluate("() => orderedReconnectRecovery({ reason: 'single', targetHost: 'cf:office' })")
    state = p.evaluate(r"""() => ({
      val: by('message').value,
      selStart: by('message').selectionStart,
      selEnd: by('message').selectionEnd,
      scrollTop: by('messages').scrollTop,
      focused: document.activeElement === by('message')
    })""")
    assert state["val"] == "正在输入中文草稿不被覆盖", state
    assert state["selStart"] == 2 and state["selEnd"] == 6, state
    assert state["scrollTop"] == 420, state
    assert state["focused"] is True, state
    p.close()


def test_b06_handoff_card_ordering_scope_readonly_and_safe_fallback(browser):
    # B06: Handoff card strictly orders Pending -> Verify -> Resume (max 3), isolates same-title sessions across PCs, respects read-only, falls back safely to filtered Tasks tab!
    js = r"""
      window.__cfg.devices = [
        { host: 'et:lap', name: '笔记本', ip: 'P2P · lap1', mode: 'easytier', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: Date.now(), reason: '' } },
        { host: 'cf:office', name: '办公机', ip: 'office.example', mode: 'tunnel', connSnapshot: { route: 'tunnel', attempt: 0, phase: 'idle', observedAt: Date.now(), reason: '' } }
      ];
      const origInvoke = window.Hub.invoke;
      window.Hub.invoke = function(id, cmd, raw) {
        const p = raw ? JSON.parse(raw) : {};
        if (cmd === 'list') {
          window.__calls.push({ cmd, p });
          return setTimeout(() => window.reply(id, JSON.stringify({
            rows: [
              { id: 'same_title_' + p.host, kind: 'Codex', title: '同名核心项目', workspace: 'D:/work', projectId: 'p1', time: Date.now(), direct: p.host !== 'cf:office' }
            ],
            remaining: 0, control: p.host !== 'cf:office', approve: true, upload: true, collab: true, artifacts: true,
            pairId: 'pair_' + p.host, version: '0.16.0', apiVersion: 2, transport: p.host === 'et:lap' ? 'easytier' : 'tunnel',
            features: { tasks: true, diagnostics: true, healthV1: true, diagnosticsV2: true },
            harnesses: [{ id: 'Codex', name: 'Codex', protocol: 'stdio', supportsModels: true, features: {} }],
            latencyMs: 25
          })), 15);
        }
        if (cmd === 'tasksSnapshot' && p.host === 'cf:office') {
          window.__calls.push({ cmd, p });
          return setTimeout(() => window.reply(id, JSON.stringify({
            pairId: 'pair_cf:office', generation: 'gen1', cursor: 1,
            tasks: [
              { taskId: 'tk_v1', pairId: 'pair_cf:office', status: 'verify', threadId: 'missing_thread_id', title: '未绑定回执', kind: 'Codex' },
              { taskId: 'tk_r1', pairId: 'pair_cf:office', status: 'running', threadId: 'same_title_cf:office', title: '同名核心项目', kind: 'Codex' },
              { taskId: 'tk_extra', pairId: 'pair_cf:office', status: 'running', threadId: 'same_title_cf:office', title: '超出上限第四条', kind: 'Codex' }
            ],
            interactions: [
              { interactionId: 'int_1', pairId: 'pair_cf:office', taskId: 'tk_r1', type: 'approval', status: 'pending', title: '审批执行命令', kind: 'Codex', expiresAt: Date.now() + 60000 }
            ],
            externalBusy: []
          })), 15);
        }
        return origInvoke.call(window.Hub, id, cmd, raw);
      };
    """
    p = new_page(browser, js)
    p.wait_for_selector("#threads .threadCard")
    p.evaluate("() => orderedReconnectRecovery({ reason: 'single', targetHost: 'cf:office' })")
    p.wait_for_timeout(120)
    p.click("#devicesBtn")
    p.wait_for_selector(".handoffCard")

    office_card = p.locator(".deviceCard").nth(1)
    rows = office_card.locator(".handoffRow")
    assert rows.count() == 3, f"Expected max 3 handoff items, got {rows.count()}"
    badges = [rows.nth(i).locator(".handoffBadge").inner_text() for i in range(3)]
    assert badges == ["待审批", "待核实", "只读"], badges

    # Clicking verify item whose threadId is missing falls back safely to filtered Tasks tab with ZERO implicit create!
    p.evaluate("window.__calls = []")
    rows.nth(1).locator(".handoffBtn").click()
    p.wait_for_timeout(120)
    assert p.evaluate("() => view === 'tasks' && taskMachineFilter === 'cf:office'")
    assert not [c for c in p.evaluate("window.__calls") if c["cmd"] == "create"]
    p.close()


def test_c01_c05_x01_external_observation_ui_and_legacy_fallback(browser):
    # C01-C05 + X01: Split running summary, truncation notice, unverified bucket (not in red badge, not in done), zero abort button on external card, legacy 0.15.1 404 health fallback!
    js = r"""
      window.__cfg.devices = [
        { host: 'et:lap', name: '笔记本', ip: 'P2P · lap1', mode: 'easytier', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: Date.now(), reason: '' } },
        { host: 'cf:oldpc', name: '旧版办公机', ip: 'old.example', mode: 'tunnel', connSnapshot: { route: 'tunnel', attempt: 0, phase: 'idle', observedAt: Date.now(), reason: '' } }
      ];
      window.__cfg.healthMode['cf:oldpc'] = {
        delay: 10,
        resp: { ok: false, error: 'unsupported', httpStatus: 404, networkAvailable: true, transport: 'tunnel', latencyMs: 30 }
      };
      const origInvoke = window.Hub.invoke;
      window.Hub.invoke = function(id, cmd, raw) {
        const p = raw ? JSON.parse(raw) : {};
        if (cmd === 'version' && p.host === 'cf:oldpc') {
          window.__calls.push({ cmd, p });
          return setTimeout(() => window.reply(id, JSON.stringify({ version: '0.15.1', apiVersion: 2, pairId: 'pair_cf:oldpc', transport: 'tunnel', features: { tasks: true, externalTaskRefresh: true } })), 10);
        }
        if (cmd === 'tasksSnapshot' && p.host === 'et:lap') {
          window.__calls.push({ cmd, p });
          const extList = Array.from({ length: 20 }, (_, i) => ({
            threadId: 'ext_th_' + i, kind: 'Pi', title: '外部任务_' + i, workspace: 'work', updatedAt: Date.now()
          }));
          return setTimeout(() => window.reply(id, JSON.stringify({
            pairId: 'pair_et:lap', generation: 'gen_lap', cursor: 1,
            tasks: [{ taskId: 'tk_lap_1', pairId: 'pair_et:lap', status: 'running', threadId: 'th_et:lap', title: '账本主任务', kind: 'Codex' }],
            interactions: [],
            externalBusy: extList,
            externalObservation: { state: 'partial', ageMs: 2000, returned: 20, hasMore: true, observedCount: 23, failedHarnesses: [] },
            features: { externalTaskRefresh: true, externalObservationV1: true },
            serverTime: Date.now() + 90000
          })), 15);
        }
        if (cmd === 'tasksSnapshot' && p.host === 'cf:oldpc') {
          window.__calls.push({ cmd, p });
          return setTimeout(() => window.reply(id, JSON.stringify({
            pairId: 'pair_cf:oldpc', generation: 'gen_old', cursor: 1,
            tasks: [],
            interactions: [],
            externalBusy: [{ threadId: 'old_ext_1', kind: 'Codex', title: '旧版外部任务', workspace: 'oldw', updatedAt: Date.now() }],
            features: { externalTaskRefresh: true },
            serverTime: Date.now() - 90000
          })), 15);
        }
        return origInvoke.call(window.Hub, id, cmd, raw);
      };
    """
    p = new_page(browser, js)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.wait_for_selector("#threads .threadCard")
    p.wait_for_timeout(200)

    # 1. Verify Tasks tab split summary, truncation notice, zero abort buttons on external cards, and legacy notice
    p.click("#tasksBtn")
    p.wait_for_selector(".runningSplitBar")
    split_txt = p.locator(".runningSplitBar").inner_text()
    assert "AgentHub 1 · 外部只读 21" in split_txt, split_txt
    task_body = p.locator("#taskList").inner_text()
    assert "已显示 20 条，另有记录" in task_body and "23 条" in task_body, task_body
    assert "旧端观察信息有限" in task_body, task_body
    # External cards MUST NOT have any abort/stop button
    ext_cards = p.locator(".externalCard")
    assert ext_cards.count() == 21
    assert "中止" not in ext_cards.first.inner_text()

    # 2. Keyword query while truncated explicitly notes "仅统计已加载项"
    p.click('#boardToggle')
    p.fill("#boardQuery", "外部任务_0")
    p.wait_for_timeout(80)
    assert "当前筛选仅统计已加载项" in p.locator(".runningSplitBar").inner_text()
    p.click("#boardClear")

    # 3. Simulate external observation becoming unavailable on et:lap -> moves to "外部状态未核实", red badge drops from 22 to 2 (1 ledger + 1 legacy ext), durable ledger task untouched!
    p.evaluate(r"""() => {
      const lap = devices.find(d => d.host === 'et:lap');
      lap.taskSync.externalObs = { state: 'unavailable', ageMs: 0, returned: 0, hasMore: false, observedCount: 0, failedHarnesses: [] };
      updateTasksBadge();
      renderTasks();
    }""")
    p.wait_for_timeout(80)
    assert "外部状态未核实" in p.locator("#taskList").inner_text()
    assert "AgentHub 1 · 外部只读 1" in p.locator(".runningSplitBar").inner_text()
    assert p.locator("#tasksBadge").inner_text() == "2"

    # 4. X01: Legacy 0.15.1 desktop returns 404 on /health -> falls back cleanly to /version in diagnostics!
    p.click("#devicesBtn")
    p.locator(".deviceCard").nth(1).locator(".diagBtn").click()
    p.wait_for_timeout(150)
    sheet_txt = p.locator("#sheetBody").inner_text()
    assert "旧版电脑端 v0.15.1 已响应" in sheet_txt, sheet_txt
    assert not errors, errors
    p.close()


def devices_demo(browser):
    p = new_page(browser, """
      window.__cfg.devices.pop()
      Object.assign(window.__cfg.devices[0], {host:'cf:lap',name:'笔记本',mode:'tunnel',ip:'laptop.example.invalid'})
      Object.assign(window.__cfg.devices[1], {name:'办公机',ip:'office.example.invalid'})
    """)
    p.wait_for_selector('#threads .threadCard')
    p.click('#devicesBtn')
    p.wait_for_selector('#machines .deviceCard')
    p.evaluate("""() => {
      const [a,b,c]=devices
      Object.assign(a,{online:false,loading:true,connUncertain:true,conn:{route:'tunnel',phase:'reconnecting'},rows:[],harnesses:[]})
      Object.assign(b,{latencyMs:1988,control:true,approve:true,upload:true,artifacts:true,collab:true,
        serverFeatures:{...b.serverFeatures,collab:true,artifacts:true},lastRecoveryAt:Date.now(),
        harnesses:['Codex','Pi','Claude Code','OpenCode'].map(name=>({name,id:name.replace(' ','')})),
        rows:Array.from({length:80},(_,i)=>({...b.rows[0],kind:i===2?'OpenCode':'Pi',direct:true,
          id:'demo'+i,title:['Jupyter 工作区环境检查与依赖更新','提交今天的文档修改，核对三台电脑上的版本是否一致','Python 数据分析脚本'][i]||'测试'}))})
      Object.assign(c,{latencyMs:85, lastRecoveryAt:0})
      by('summary').textContent='2 / 3 台在线'
      renderDevices()
      showNetPill('reconnecting','笔记本：正在重连…')
    }""")
    return p


def test_devices_readability(browser):
    """Mixed heights, 80 sessions, ongoing reconnect and 3 recent conversations."""
    p = devices_demo(browser)
    assert p.locator("#machines .handoffBtn").count() == 3
    assert p.locator("#machines .deviceIp").count() == 0
    assert "80 条会话" in p.locator(".deviceSub").nth(1).inner_text()
    for width in (320, 360, 390, 412, 760, 1280):
        p.set_viewport_size(dict(width=width, height=844))
        p.wait_for_function("split => document.body.classList.contains('splitView') === split", arg=width >= 960)
        if width == 1280:
            p.evaluate("""() => {
              document.documentElement.dataset.theme='dark'
              devices[0].name='笔记本电脑-LongUnbrokenDisplayName'
              renderDevices()
              for(const node of document.querySelectorAll('#machines *')){
                node.style.fontSize=(parseFloat(getComputedStyle(node).fontSize)*1.25)+'px'
              }
            }""")
        problems = p.evaluate("""() => {
          const issues=[], rect=node=>node.getBoundingClientRect()
          const grid=by('machines'), banner=rect(by('netPill'))
          if(!banner.height || banner.top<rect(document.querySelector('#home header')).bottom ||
             banner.bottom>rect(by('devicesBtn')).top)issues.push('header overlap')
          for(const card of grid.children){
            const r=rect(card)
            if(grid.clientWidth<680 && r.width<grid.clientWidth-1)issues.push('narrow column')
            if(rect(card.querySelector('.deviceActions')).top-rect(card.querySelector('.deviceHead')).bottom>20)
              issues.push('empty space above actions')
            for(const node of card.querySelectorAll('.deviceHead,.deviceName,.deviceSub,.handoffMeta,button')){
              if(node.scrollWidth>node.clientWidth+1 || rect(node).right>r.right+1)issues.push(node.className)
              if(node.matches('button') && (rect(node).width<44 || rect(node).height<44))issues.push('small target')
            }
            for(const title of card.querySelectorAll('.handoffTitle')){
              if(rect(title).width<r.width*0.75)issues.push('crushed title')
            }
          }
          return issues
        }""")
        assert not problems, (width, problems)
    p.locator(".deviceManage").nth(1).click()
    p.wait_for_selector("#sheetBody .deviceInfo")
    assert "office.example.invalid" in p.locator("#sheetBody .deviceIp").inner_text()
    assert p.locator("#sheetBody .permPill").count() == 5
    assert p.locator("#sheetBody .capTag").count() == 4
    p.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        test_devices_readability(b)
        test_a01_offline_cold_start(b)
        test_a02_transport_labels_and_unknown(b)
        test_a03_health_vs_slow_list_and_on_demand_deep(b)
        test_a04_gateway_unauth_cert_separation(b)
        test_a05_cancel_race_and_anonymized_copy(b)
        test_b01_single_pc_isolation_preserves_other_streams_and_uploads(b)
        test_b02_coalesce_10_clicks_and_parallel_global_summary(b)
        test_b03_b05_pending_ops_and_queue_no_duplicate_writes(b)
        test_b04_composer_typing_selection_and_scroll_preserved(b)
        test_b06_handoff_card_ordering_scope_readonly_and_safe_fallback(b)
        test_c01_c05_x01_external_observation_ui_and_legacy_fallback(b)
        b.close()
    print("0.16.0 G1+G2+G3 UI tests (A01-A05, B01-B06, C01-C05, X01) passed")
