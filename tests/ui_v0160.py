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
    assert p.locator(".diagActionBar button", has_text="仅重连此电脑").is_disabled()
    assert gw_text != unauth_text and unauth_text != cert_text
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


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        test_a01_offline_cold_start(b)
        test_a02_transport_labels_and_unknown(b)
        test_a03_health_vs_slow_list_and_on_demand_deep(b)
        test_a04_gateway_unauth_cert_separation(b)
        test_a05_cancel_race_and_anonymized_copy(b)
        b.close()
    print("0.16.0 G1 UI tests (A01-A05) passed")
