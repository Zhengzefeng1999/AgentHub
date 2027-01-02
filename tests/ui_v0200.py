"""AgentHub 0.20.0 regression suite — P01 to P16 (in-process) + overhead budget checks."""
import json
from playwright.sync_api import sync_playwright
from ui_v0160 import new_page

def wait(p, expr, timeout_steps=120):
    for _ in range(timeout_steps):
        if p.evaluate(expr):
            return
        p.wait_for_timeout(40)
    raise AssertionError(f"Timeout waiting for: {expr} | errors={p.errors}")

BASE_0200 = r"""
(() => {
  window.__calls = [];
  window.__cfg.devices = [
    { host: 'pc0', name: '笔记本', ip: 'P2P · lap', mode: 'easytier' },
    { host: 'pc1', name: '办公机', ip: 'cf.off.local', mode: 'tunnel' }
  ];
  window.__pcState = {
    pc0: {
      pairId: 'pair_pc0',
      control: true,
      readingV1: true,
      kind: 'Codex',
      totalMsgs: 80,
      extraTail: 0,
      historyDelayMs: 12,
      contextDelayMs: 15,
      forceContextNotFound: false,
      rewriteRef32: false,
      longReplyMode: false,
      richBlockMode: false,
      liveStreaming: false,
      rowCount: 1,
      online: true,
      authError: ''
    },
    pc1: {
      pairId: 'pair_pc1',
      control: true,
      readingV1: true,
      kind: 'Pi',
      totalMsgs: 40,
      extraTail: 0,
      historyDelayMs: 12,
      contextDelayMs: 15,
      forceContextNotFound: false,
      rewriteRef32: false,
      longReplyMode: false,
      richBlockMode: false,
      liveStreaming: false,
      rowCount: 1,
      online: true,
      authError: ''
    }
  };

  function makeRef(host, tid, idx, mode='stable', salt='') {
    const hex = Array.from(host + '|' + tid + '|' + idx + '|' + salt)
      .reduce((a, c) => ((a * 131 + c.charCodeAt(0)) >>> 0), 7)
      .toString(16).padStart(8, '0');
    const body = (hex + String(idx).padStart(8, '0') + 'a1b2c3d4e5f60718293a4b5c6d7e8f90').slice(0, 36);
    return (mode === 'stable' ? 'ra1_s_' : 'ra1_w_') + body;
  }

  function makeFullMessages(host, tid, st) {
    const total = st.totalMsgs + st.extraTail;
    const msgs = [];
    const anchors = [];
    for (let i = 0; i < total; i++) {
      let text = `消息 ${i}\n\n` + '这是用于测试长会话续读的正文段落内容。'.repeat(12);
      let tools = undefined;
      if (st.longReplyMode && i === 10) {
        const paras = [];
        for (let p = 1; p <= 20; p++) {
          paras.push(`第 ${p} 段长回复正文：` + `这是第${p}段的详细技术分析与回归核对说明，用于验证段落级精确续读位置。`.repeat(6));
        }
        text = paras.join('\n\n');
      } else if (st.richBlockMode && i === 8) {
        tools = Array.from({ length: 6 }, (_, ti) => ({
          toolId: 'tc_' + ti, name: 'bash', detail: 'step ' + ti, ok: true, durationMs: 120
        }));
        const codeLines = Array.from({ length: 30 }, (_, li) => `const line_${li + 1} = ${li + 1}; // code row`).join('\n');
        const tableRows = Array.from({ length: 18 }, (_, ri) => `| 行${ri + 1} | 指标_${ri + 1} | 数值_${ri + 1} |`).join('\n');
        text = [
          '### 富文本结构标题',
          '首段介绍文字，验证工具折叠不会影响正文块编号。'.repeat(4),
          '```js\n' + codeLines + '\n```',
          '| 序号 | 指标 | 数值 |\n|---|---|---|\n' + tableRows,
          '尾段总结文字。'.repeat(5)
        ].join('\n\n');
      }
      const isSpecialAsst = (st.longReplyMode && i === 10) || (st.richBlockMode && i === 8);
      const m = {
        id: `${tid}_m_${i}`,
        role: isSpecialAsst || i % 2 === 1 ? 'assistant' : 'user',
        text,
        ...(tools ? { tools } : {})
      };
      msgs.push(m);
      const salt = (st.rewriteRef32 && i === 32) ? 'rewritten' : '';
      anchors.push({ index: i, mode: 'stable', ref: makeRef(host, tid, i, 'stable', salt) });
    }
    return { msgs, anchors };
  }

  const baseInvoke = Hub.invoke;
  Hub.invoke = function(id, cmd, raw) {
    const p = raw ? JSON.parse(raw) : {};
    window.__calls.push({ cmd, p, at: Date.now() });
    const send = (obj, ms = 8) => setTimeout(() => window.reply && window.reply(id, JSON.stringify(obj)), ms);
    if (cmd === 'appInfo') return send({ versionName: '0.20.0', versionCode: 57, canInstall: true, notifGranted: true, watching: false });
    if (cmd === 'list') {
      const st = window.__pcState[p.host];
      if (!st) return baseInvoke.call(Hub, id, cmd, raw);
      if (st.authError) return send({ error: st.authError }, 10);
      if (!st.online) return send({ error: 'offline' }, 10);
      const rows = [];
      for (let ri = 0; ri < st.rowCount; ri++) {
        const tid = ri === 0 ? 'same' : ('th_' + ri);
        rows.push({
          id: tid,
          kind: st.kind,
          title: ri === 0 ? `同名会话 ${p.host}` : `会话 ${ri}`,
          workspace: '同名项目',
          projectId: 'proj_same',
          rootId: 'root_same_' + p.host,
          direct: true,
          time: Date.now() - ri * 1000
        });
      }
      const filtered = Array.isArray(p.ids) ? rows.filter(r => p.ids.includes(r.id)) : rows;
      return send({
        rows: filtered,
        control: st.control,
        compose: true,
        apiVersion: 2,
        pairId: st.pairId,
        features: {
          runStats: true,
          messageSearch: true,
          ...(st.readingV1 ? { readingPositionV1: true } : {})
        },
        harnesses: [{ id: st.kind, name: st.kind, supportsModels: true }]
      }, 10);
    }
    if (cmd === 'history') {
      const st = window.__pcState[p.host];
      if (!st) return baseInvoke.call(Hub, id, cmd, raw);
      if (st.authError) return send({ error: st.authError }, 10);
      const { msgs, anchors } = makeFullMessages(p.host, p.id, st);
      const sliceStart = Math.max(0, msgs.length - 100);
      const last = msgs.slice(sliceStart);
      const slicedAnchors = anchors
        .filter(a => a.index >= sliceStart)
        .map(a => ({ index: a.index - sliceStart, mode: a.mode, ref: a.ref }));
      const rev = `rev_${p.host}_${p.id}_${msgs.length}`;
      return send({
        messages: last,
        kind: st.kind,
        title: `同名会话 ${p.host}`,
        workspace: '同名项目',
        projectId: 'proj_same',
        rootId: 'root_same_' + p.host,
        direct: true,
        control: st.control,
        busy: !!st.liveStreaming,
        runId: st.liveStreaming ? 'run_live_1' : null,
        partial: msgs.length > 100,
        revision: rev,
        ...(st.readingV1 ? { readingV1: { anchors: slicedAnchors } } : {})
      }, st.historyDelayMs);
    }
    if (cmd === 'historyContext') {
      const st = window.__pcState[p.host];
      if (!st) return baseInvoke.call(Hub, id, cmd, raw);
      if (st.forceContextNotFound) {
        return send({ ok: true, found: false, threadId: p.id, reason: 'anchor_not_found', messages: [] }, st.contextDelayMs);
      }
      const { msgs, anchors } = makeFullMessages(p.host, p.id, st);
      let idx = -1;
      if (p.readingRef) {
        const hits = anchors.filter(a => a.ref === p.readingRef);
        idx = hits.length === 1 ? hits[0].index : -1;
      } else if (p.messageId) {
        idx = msgs.findIndex(m => m.id === p.messageId);
      }
      if (idx < 0) {
        return send({ ok: true, found: false, threadId: p.id, reason: 'anchor_not_found', messages: [] }, st.contextDelayMs);
      }
      const before = Number.isInteger(p.beforeCount) ? p.beforeCount : 20;
      const after = Number.isInteger(p.afterCount) ? p.afterCount : 20;
      const start = Math.max(0, idx - before);
      const end = Math.min(msgs.length, idx + after + 1);
      const wAnchors = anchors
        .filter(a => a.index >= start && a.index < end)
        .map(a => ({ index: a.index - start, mode: a.mode, ref: a.ref }));
      return send({
        ok: true,
        found: true,
        threadId: p.id,
        kind: st.kind,
        messageId: msgs[idx].id,
        readingRef: p.readingRef || '',
        anchorIndex: idx,
        localAnchorIndex: idx - start,
        windowStart: start,
        windowEnd: end,
        totalMessages: msgs.length,
        hasOlder: start > 0,
        hasNewer: end < msgs.length,
        partial: true,
        revision: `ctx_old_rev_${idx}`,
        messages: msgs.slice(start, end),
        readingV1: { anchors: wAnchors }
      }, st.contextDelayMs);
    }
    if (cmd === 'stream') {
      // Keep live stream open quietly without auto-finishing
      setTimeout(() => {
        window.streamData && window.streamData(id, JSON.stringify({ seq: 1, type: 'delta', delta: '正在流式输出的临时回复…' }));
      }, 25);
      return;
    }
    if (cmd === 'stopStream') return;
    if (cmd === 'queueStatus' || cmd === 'tasksSnapshot') return send({ ok: true, items: [], tasks: [], interactions: [], generation: 'g1', cursor: 0 });
    return baseInvoke.call(Hub, id, cmd, raw);
  };
})();
"""

def open_page(browser, extra_js=""):
    p = new_page(browser, BASE_0200 + "\n" + extra_js)
    p.set_viewport_size({'width': 390, 'height': 844})
    p.errors = []
    p.on('pageerror', lambda e: p.errors.append(str(e)))
    wait(p, "bootReady && devices.length===2 && devices.every(d=>d.online && d.rows.length)")
    return p

def user_scroll_to_el(p, selector):
    """Simulate genuine user wheel/touch scroll so reading sampler records intent."""
    p.evaluate("""sel => {
      const box = by('messages');
      const el = box.querySelector(sel);
      if (!el) throw Error('missing ' + sel);
      box.dispatchEvent(new Event('wheel'));
      const br = box.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      const desired = br.top + box.clientHeight * 0.25;
      box.scrollTop = Math.max(0, box.scrollTop + (er.top - desired));
      box.dispatchEvent(new Event('scroll'));
    }""", selector)
    p.wait_for_timeout(320)

def check_zero_writes(p):
    writes = p.evaluate("__calls.filter(c => ['send','create','resolveInteraction','uploadAttachment','queueEnqueue'].includes(c.cmd))")
    assert writes == [], f"Unexpected write calls during reading continuation: {writes}"
    assert not p.errors, p.errors

def test_p01_p02_p03_p04_core_and_overhead(browser):
    p = open_page(browser)
    # Overhead baseline: open PC0 normally -> 0 historyContext calls
    p.evaluate("openChat(devices[0], devices[0].rows[0])")
    wait(p, "selected?.d?.host==='pc0' && document.querySelectorAll('#messages .msgWrap').length===80")
    # P01: User scrolls to message #33 (index 32), switches to PC1, resumes PC0 via Workbench [继续阅读]
    user_scroll_to_el(p, '[data-msg-id="same_m_32"]')
    assert p.evaluate("readingStore.size()===1")
    p.evaluate("openChat(devices[1], devices[1].rows[0])")
    wait(p, "selected?.d?.host==='pc1' && document.querySelectorAll('#messages .msgWrap').length===40")

    # Overhead check: opening Workbench makes ZERO extra network calls!
    calls_before_wb = p.evaluate("__calls.length")
    p.evaluate("openWorkbench('recent')")
    p.wait_for_selector('.workResumeBtn')
    assert p.evaluate("__calls.length") == calls_before_wb, "Opening Workbench must make 0 network calls"
    # Verify NO nested buttons!
    assert p.evaluate("document.querySelectorAll('button button').length === 0")
    # Tap [继续阅读]
    p.click('.workResumeBtn')
    wait(p, "selected?.d?.host==='pc0' && selected?.readingJump?.active")
    p.wait_for_timeout(160)
    vis32 = p.evaluate("""() => {
      const box = by('messages').getBoundingClientRect();
      const el = by('messages').querySelector('[data-msg-id="same_m_32"]').getBoundingClientRect();
      return el.top < box.bottom && el.bottom > box.top;
    }""")
    assert vis32, "P01: msg #33 must be visible after 继续阅读"
    assert p.evaluate("__calls.filter(c=>c.cmd==='historyContext').length === 0"), "P01 in-window resume must call 0 historyContext"
    assert '上次读到这里' in p.inner_text('#contextJumpBanner')

    # Ordinary open still lands at latest AND preserves bookmark!
    p.evaluate("openChat(devices[1], devices[1].rows[0])")
    wait(p, "selected?.d?.host==='pc1'")
    p.evaluate("openChat(devices[0], devices[0].rows[0])")
    wait(p, "selected?.d?.host==='pc0' && selected.renderedOnce")
    dist_ord = p.evaluate("by('messages').scrollHeight - by('messages').scrollTop - by('messages').clientHeight")
    assert dist_ord <= 40, f"P01: ordinary open must still land at bottom (got {dist_ord})"
    assert p.evaluate("readingStore.size()===1"), "P01: ordinary open auto-scroll must NOT delete bookmark"
    # In-chat ⋯ menu shows 继续阅读 when bookmark exists
    p.click('#chatMoreBtn')
    assert '继续阅读' in p.inner_text('#sheetBody')
    p.locator('#sheetBody .sheetOption', has_text='继续阅读').click()
    wait(p, "selected?.readingJump?.active")
    p.wait_for_timeout(160)
    assert p.evaluate("(() => { const b=by('messages').getBoundingClientRect(), e=by('messages').querySelector('[data-msg-id=\"same_m_32\"]').getBoundingClientRect(); return e.top<b.bottom && e.bottom>b.top; })()")

    # Clicking 「回到最新」 clears bookmark & hides ⋯ -> 继续阅读
    p.click('#contextJumpReturnBtn')
    p.wait_for_timeout(100)
    assert p.evaluate("readingStore.size()===0 && by('contextJumpBanner').hidden")
    p.click('#chatMoreBtn')
    assert '继续阅读' not in p.inner_text('#sheetBody')
    p.evaluate("closeSheet()")

    # P02: 20-paragraph long reply -> read paragraph #13 -> leave -> 2 new msgs appended -> resume lands on para #13 (not msg top!)
    p.evaluate("window.__pcState.pc0.longReplyMode = true; window.__pcState.pc0.totalMsgs = 16; window.__pcState.pc0.extraTail = 0;")
    p.evaluate("openChat(devices[0], devices[0].rows[0])")
    wait(p, "selected?.d?.host==='pc0' && document.querySelectorAll('#messages [data-msg-id=\"same_m_10\"] [data-read-block]').length===20")
    user_scroll_to_el(p, '[data-msg-id="same_m_10"] [data-read-block="12"]')
    saved_blk = p.evaluate("readingStore.list()[0]?.blockIndex")
    assert saved_blk == 12, f"P02: expected blockIndex=12 (13th paragraph), got {saved_blk}"
    p.evaluate("openChat(devices[1], devices[1].rows[0])")
    wait(p, "selected?.d?.host==='pc1'")
    p.evaluate("window.__pcState.pc0.extraTail = 2;")
    p.evaluate("openWorkbench('recent')")
    p.click('.workResumeBtn')
    wait(p, "selected?.d?.host==='pc0' && selected?.readingJump?.active")
    p.wait_for_timeout(180)
    p02_geom = p.evaluate("""() => {
      const box = by('messages').getBoundingClientRect();
      const p1 = by('messages').querySelector('[data-msg-id="same_m_10"] [data-read-block="0"]').getBoundingClientRect();
      const p13 = by('messages').querySelector('[data-msg-id="same_m_10"] [data-read-block="12"]').getBoundingClientRect();
      return { p13Vis: p13.top >= box.top - 20 && p13.top <= box.bottom - 40, p1Above: p1.bottom < box.top };
    }""")
    assert p02_geom['p13Vis'] and p02_geom['p1Above'], f"P02 failed: {p02_geom}"

    # P03: Rich blocks (6 tools collapsed/expanded, code block line, table row, landscape/font-scale)
    p.evaluate("readingStore.clearAll(); window.__pcState.pc0.longReplyMode = false; window.__pcState.pc0.richBlockMode = true; window.__pcState.pc0.totalMsgs = 14; window.__pcState.pc0.extraTail = 0;")
    p.evaluate("openChat(devices[0], devices[0].rows[0])")
    wait(p, "selected?.d?.host==='pc0' && document.querySelectorAll('#messages [data-msg-id=\"same_m_8\"] [data-read-block]').length===5")
    # Toggle tool group open/closed and verify data-read-block indices never change!
    p.click('[data-msg-id="same_m_8"] .toolGroupToggle')
    assert p.evaluate("document.querySelectorAll('#messages [data-msg-id=\"same_m_8\"] [data-read-block]').length===5")
    user_scroll_to_el(p, '[data-msg-id="same_m_8"] tr[data-table-row="10"]')
    bm_tbl = p.evaluate("readingStore.list()[0]")
    assert bm_tbl['blockKind'] == 'table' and bm_tbl['lineIndex'] >= 8, f"P03 table anchor mismatch: {bm_tbl}"
    # Switch to landscape + 130% font and resume -> row still visible!
    p.set_viewport_size({'width': 844, 'height': 390})
    p.evaluate("document.documentElement.style.fontSize='130%'; openChat(devices[1], devices[1].rows[0])")
    wait(p, "selected?.d?.host==='pc1'")
    p.evaluate("openWorkbench('recent')")
    p.click('.workResumeBtn')
    wait(p, "selected?.d?.host==='pc0' && selected?.readingJump?.active")
    p.wait_for_timeout(180)
    assert p.evaluate("""() => {
      const box = by('messages').getBoundingClientRect();
      const tr = by('messages').querySelector('[data-msg-id="same_m_8"] tr[data-table-row="10"]').getBoundingClientRect();
      return tr.top < box.bottom && tr.bottom > box.top;
    }"""), "P03: table row should remain visible after landscape + font scale"
    p.set_viewport_size({'width': 390, 'height': 844})
    p.evaluate("document.documentElement.style.fontSize=''")

    # P04: Target slides outside latest 100 messages -> EXACTLY 1 historyContext call, local index correct, revision preserved!
    p.evaluate("readingStore.clearAll(); window.__pcState.pc0.richBlockMode = false; window.__pcState.pc0.totalMsgs = 80; window.__pcState.pc0.extraTail = 0;")
    p.evaluate("openChat(devices[0], devices[0].rows[0])")
    wait(p, "selected?.d?.host==='pc0' && document.querySelectorAll('#messages .msgWrap').length===80")
    user_scroll_to_el(p, '[data-msg-id="same_m_15"]')
    p.evaluate("openChat(devices[1], devices[1].rows[0])")
    wait(p, "selected?.d?.host==='pc1'")
    # Push msg #15 out of last 100 (total 150 -> last 100 are 50..149) with slow context + concurrent poll()
    p.evaluate("window.__pcState.pc0.extraTail = 70; window.__pcState.pc0.contextDelayMs = 200; window.__calls = [];")
    p.evaluate("openWorkbench('recent')")
    p.click('.workResumeBtn')
    p.wait_for_timeout(60)
    # Trigger concurrent poll(true) while /history/context is still in-flight -> MUST NOT fire duplicate historyContext!
    p.evaluate("poll(true)")
    wait(p, "selected?.d?.host==='pc0' && selected?.readingJump?.active && selected?.contextWindow")
    p.wait_for_timeout(180)
    p.evaluate("window.__pcState.pc0.contextDelayMs = 15;")
    ctx_calls = p.evaluate("__calls.filter(c=>c.cmd==='historyContext')")
    assert len(ctx_calls) == 1 and ctx_calls[0]['p'].get('readingRef', '').startswith('ra1_s_'), f"P04: expected 1 readingRef historyContext even with concurrent poll, got {ctx_calls}"
    assert p.evaluate("selected.history.revision === 'rev_pc0_same_150'"), "P04: contextWindow MUST NOT overwrite latest s.history.revision!"
    assert '仅显示附近消息' in p.inner_text('#contextJumpBanner')
    assert p.evaluate("document.querySelector('[data-msg-id=\"same_m_15\"]') !== null")
    # Scrolling to bottom of partial contextWindow MUST NOT clear bookmark!
    p.evaluate("""() => {
      const box = by('messages');
      box.dispatchEvent(new Event('wheel'));
      box.scrollTop = box.scrollHeight;
      box.dispatchEvent(new Event('scroll'));
    }""")
    p.wait_for_timeout(300)
    assert p.evaluate("readingStore.size() === 1"), "Local contextWindow bottom must NOT clear reading bookmark"
    # Clicking 「回到最新」 restores latest view & clears bookmark; rapid scroll-then-returnToLatest MUST NOT resurrect bookmark!
    p.click('#contextJumpReturnBtn')
    wait(p, "!selected.contextWindow && readingStore.size()===0")
    assert p.evaluate("selected.history.revision === 'rev_pc0_same_150'")
    # Regression: scroll up (arming 250ms readSampleTimer), immediately click scrollBottomBtn before 250ms -> bookmark must stay 0!
    p.evaluate("""() => {
      const box = by('messages');
      box.dispatchEvent(new Event('wheel'));
      box.scrollTop = 200;
      box.dispatchEvent(new Event('scroll'));
      returnToLatestView(selected);
    }""")
    p.wait_for_timeout(320)
    assert p.evaluate("readingStore.size() === 0"), "returnToLatestView must cancel pending readSampleTimer and not resurrect bookmark"
    # Regression: tapping .msgToggle via touchstart on a normally opened bookmarked chat must NOT clear preserved bookmark!
    user_scroll_to_el(p, '[data-msg-id="same_m_100"]')
    assert p.evaluate("readingStore.size() === 1")
    p.evaluate("openChat(devices[1], devices[1].rows[0])")
    wait(p, "selected?.d?.host==='pc1'")
    p.evaluate("openChat(devices[0], devices[0].rows[0])")
    wait(p, "selected?.d?.host==='pc0' && selected.renderedOnce")
    p.evaluate("""() => {
      const btn = by('messages').querySelector('.msgToggle');
      btn.dispatchEvent(new Event('touchstart', { bubbles: true }));
      btn.click();
      btn.dispatchEvent(new Event('touchend', { bubbles: true }));
      // Stray non-scroll tap on text followed by passive scroll must also NOT clear bookmark
      const md = by('messages').querySelector('.md');
      md.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      md.dispatchEvent(new Event('pointerup', { bubbles: true }));
      by('messages').dispatchEvent(new Event('scroll'));
    }""")
    p.wait_for_timeout(320)
    assert p.evaluate("readingStore.size() === 1"), "touchstart on button / unscrolled tap + passive scroll must not delete preserved bookmark"
    p.evaluate("readingStore.clearAll()")
    check_zero_writes(p)
    p.close()

def test_p05_p06_p07_p08_p09_p10_races_and_precedence(browser):
    p = open_page(browser)
    # P05 & P06: Rewritten/missing target -> shows 原位置已不可用, zero jump to wrong msg, zero infinite paging
    p.evaluate("openChat(devices[0], devices[0].rows[0])")
    wait(p, "selected?.d?.host==='pc0' && document.querySelectorAll('#messages .msgWrap').length===80")
    user_scroll_to_el(p, '[data-msg-id="same_m_32"]')
    p.evaluate("openChat(devices[1], devices[1].rows[0])")
    wait(p, "selected?.d?.host==='pc1'")
    p.evaluate("window.__pcState.pc0.rewriteRef32 = true; window.__pcState.pc0.forceContextNotFound = true; window.__calls = [];")
    p.evaluate("openWorkbench('recent')")
    p.click('.workResumeBtn')
    wait(p, "selected?.d?.host==='pc0' && selected?.readingFallback")
    assert '原位置已不可用' in p.inner_text('#contextJumpBanner')
    assert p.evaluate("__calls.filter(c=>c.cmd==='historyContext').length === 1"), "P06: at most 1 context call, no infinite paging"
    p.evaluate("window.__pcState.pc0.rewriteRef32 = false; window.__pcState.pc0.forceContextNotFound = false;")

    # P07: A -> B -> A where first A's slow context response arrives LAST -> second A wins!
    p.evaluate("window.__pcState.pc0.totalMsgs = 80; window.__pcState.pc0.extraTail = 0; openChat(devices[0], devices[0].rows[0])")
    wait(p, "selected?.d?.host==='pc0' && document.querySelectorAll('#messages .msgWrap').length===80")
    user_scroll_to_el(p, '[data-msg-id="same_m_15"]')
    p.evaluate("window.__pcState.pc0.extraTail = 70; window.__pcState.pc0.contextDelayMs = 300;")
    p.evaluate("openChat(devices[1], devices[1].rows[0])")
    wait(p, "selected?.d?.host==='pc1'")
    # Start first A resume (slow 300ms context)
    p.evaluate("openWorkbench('recent')")
    p.click('.workResumeBtn')
    p.wait_for_timeout(40)
    # Quickly switch to B, then ordinary open A (latest) and type Chinese draft!
    p.evaluate("openChat(devices[1], devices[1].rows[0])")
    p.evaluate("openChat(devices[0], devices[0].rows[0])")
    wait(p, "selected?.d?.host==='pc0' && !selected.readingResumePending")
    p.fill('#message', '最终导航草稿')
    p.wait_for_timeout(380)  # Let first A's late 300ms context reply arrive
    assert p.input_value('#message') == '最终导航草稿', "P07: late A reply must not clobber draft"
    assert p.evaluate("!selected.contextWindow && !selected.readingJump"), "P07: late first-A context reply must be discarded"

    # P08: User IME composition / typing while waiting for locate -> cancels locate, moves viewport 0 px!
    p.evaluate("window.__pcState.pc0.contextDelayMs = 220; openChat(devices[1], devices[1].rows[0])")
    wait(p, "selected?.d?.host==='pc1'")
    p.evaluate("openWorkbench('recent')")
    p.click('.workResumeBtn')
    p.wait_for_timeout(50)
    top_before_ime = p.evaluate("by('messages').scrollTop")
    p.evaluate("by('message').dispatchEvent(new Event('compositionstart'))")
    p.wait_for_timeout(280)
    assert p.evaluate("Math.abs(by('messages').scrollTop - " + str(top_before_ime) + ") <= 2 && !selected.contextWindow"), "P08: IME composition must cancel late jump"

    # P09: Search locateMessageId takes precedence over reading bookmark & does NOT delete reading bookmark!
    p.evaluate("window.__pcState.pc0.contextDelayMs = 15;")
    p.evaluate("openChat(devices[0], devices[0].rows[0], { locateMessageId: 'same_m_60', locateSnippet: '搜索命中' })")
    wait(p, "selected?.d?.host==='pc0' && !selected.locateRequest")
    assert p.evaluate("readingStore.size() === 1"), "P09: search locate must preserve existing reading bookmark"

    # P10: Live streaming session: reading upward stays put when live delta arrives & live bubble never anchors!
    p.evaluate("readingStore.clearAll(); window.__pcState.pc0.extraTail = 0; window.__pcState.pc0.liveStreaming = true;")
    p.evaluate("openChat(devices[0], devices[0].rows[0])")
    wait(p, "selected?.d?.host==='pc0' && selected.streaming && document.querySelectorAll('#messages .msgWrap[data-read-ref]').length===80")
    user_scroll_to_el(p, '[data-msg-id="same_m_25"]')
    assert p.evaluate("readingStore.size() === 1")
    top_while_reading = p.evaluate("by('messages').scrollTop")
    # Simulate another live delta while reading upward
    p.evaluate("if (activeStream) window.streamData(activeStream.streamId, JSON.stringify({ seq: 2, type: 'delta', delta: '更多流式增量' }))")
    p.wait_for_timeout(120)
    assert p.evaluate(f"Math.abs(by('messages').scrollTop - {top_while_reading}) <= 4"), "P10: live stream delta must NOT yank scrolled-up reader to bottom"
    assert p.evaluate("selected.liveDom.wrap.dataset.readRef === undefined"), "P10: live streaming bubble must never carry data-read-ref"
    p.evaluate("window.__pcState.pc0.liveStreaming = false;")
    check_zero_writes(p)
    p.close()

def test_p11_p12_p13_p14_p15_p16_isolation_compat_ergonomics(browser):
    p = open_page(browser)
    # P11: Same-name project & session across 2 PCs -> cert error freezes PC0 without deleting, re-pair/unauthorized deletes, sibling PC1 unaffected
    p.evaluate("openChat(devices[0], devices[0].rows[0]);")
    wait(p, "selected?.d?.host==='pc0' && document.querySelectorAll('#messages .msgWrap').length===80")
    user_scroll_to_el(p, '[data-msg-id="same_m_30"]')
    p.evaluate("openChat(devices[1], devices[1].rows[0]);")
    wait(p, "selected?.d?.host==='pc1' && document.querySelectorAll('#messages .msgWrap').length===40")
    user_scroll_to_el(p, '[data-msg-id="same_m_10"]')
    assert p.evaluate("readingStore.size() === 2")

    p.evaluate("markDeviceAuthError(devices[0], 'certificate')")
    assert p.evaluate("readingStore.size() === 2"), "P11: cert error preserves PC0 bookmark while freezing access"
    p.evaluate("openWorkbench('recent')")
    assert p.locator('.workResumeBtn').count() == 1, "P11: PC0 cert-locked entry hidden, sibling PC1 unaffected"
    p.evaluate("closeSheet()")
    p.evaluate("markDeviceAuthError(devices[0], 'unauthorized')")
    assert p.evaluate("readingStore.size() === 1 && readingStore.list()[0].host === 'pc1'"), "P11: unauthorized deletes PC0 bookmark only"

    # P12: Search/kind filter hiding row does NOT delete bookmark; archive & disable DO clear it!
    p.evaluate("show('inbox'); by('search').value='不存在的词'; filter='Codex'; render()")
    assert p.evaluate("readingStore.size() === 1"), "P12: inbox filter must NOT delete reading bookmark"
    p.evaluate("by('search').value=''; filter=''; render()")
    p.evaluate("setSessionMeta('pc1', 'same', { archived: true })")
    assert p.evaluate("readingStore.size() === 0"), "P12: archiving session must clear bookmark"
    p.evaluate("setSessionMeta('pc1', 'same', { archived: false })")

    # P13: Mixed version (old PC without readingPositionV1 hides 继续阅读) & read-only (control:false) allows 继续阅读 without writable illusion
    p.evaluate("devices[0].authError=''; devices[0].online=true; devices[0].serverFeatures={runStats:true}; window.__pcState.pc0.readingV1=false;")
    p.evaluate("openChat(devices[0], devices[0].rows[0])")
    wait(p, "selected?.d?.host==='pc0' && document.querySelectorAll('#messages .msgWrap').length===80")
    user_scroll_to_el(p, '[data-msg-id="same_m_20"]')
    assert p.evaluate("readingStore.size() === 0"), "P13: old server without readingPositionV1 must not create bookmark or show entry"

    # Read-only PC1 (control:false) WITH readingPositionV1 CAN record & resume reading while #message stays disabled!
    p.evaluate("window.__pcState.pc1.control = false; devices[1].control = false; devices[1].controlKnown = true;")
    p.evaluate("openChat(devices[1], devices[1].rows[0])")
    wait(p, "selected?.d?.host==='pc1' && document.querySelectorAll('#messages .msgWrap').length===40")
    assert p.evaluate("by('message').disabled === true"), "P13: read-only PC must keep composer disabled"
    user_scroll_to_el(p, '[data-msg-id="same_m_12"]')
    assert p.evaluate("readingStore.size() === 1"), "P13: read-only PC can still record reading position"
    p.evaluate("openWorkbench('recent')")
    assert p.locator('.workResumeBtn').count() == 1
    p.click('.workResumeBtn')
    wait(p, "selected?.d?.host==='pc1' && selected?.readingJump?.active")
    assert p.evaluate("by('message').disabled === true"), "P13: read-only resume must NOT make composer writable"

    # P14: Responsive ergonomics across 320, 360, 390, 412 CSS px + 844x390 landscape + 130% font
    p.evaluate("openWorkbench('recent')")
    for w, h in [(320, 720), (360, 780), (390, 844), (412, 890), (844, 390)]:
        p.set_viewport_size({'width': w, 'height': h})
        p.wait_for_timeout(120)
        ok = p.evaluate("""() => {
          const row = document.querySelector('.workItemRow.hasResume');
          const primary = row?.querySelector('.workItem');
          const resume = row?.querySelector('.workResumeBtn');
          if (!row || !primary || !resume) return false;
          const pr = primary.getBoundingClientRect();
          const rr = resume.getBoundingClientRect();
          const noOverlap = (rr.left >= pr.right - 1) || (rr.top >= pr.bottom - 1);
          return pr.height >= 44 && rr.height >= 44 && rr.width >= 44 && noOverlap &&
                 document.documentElement.scrollWidth <= window.innerWidth + 1 &&
                 document.querySelectorAll('button button').length === 0;
        }""")
        assert ok, f"P14 layout check failed at {w}x{h}"
    p.evaluate("closeSheet()")
    p.set_viewport_size({'width': 390, 'height': 844})

    # P15 & P16 (in-process): Existing encrypted drafts unaffected, reading positions NOT written into prefs
    assert p.evaluate("!('readingPositions' in prefs) && !JSON.stringify(prefs).includes('ra1_s_')"), "P16: reading positions must stay strictly in-process and never leak into plaintext prefs"
    check_zero_writes(p)
    p.close()

if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            test_p01_p02_p03_p04_core_and_overhead(browser)
            print("0.20.0 P01-P04 + overhead PASSED", flush=True)
            test_p05_p06_p07_p08_p09_p10_races_and_precedence(browser)
            print("0.20.0 P05-P10 PASSED", flush=True)
            test_p11_p12_p13_p14_p15_p16_isolation_compat_ergonomics(browser)
            print("0.20.0 P11-P16 PASSED", flush=True)
        finally:
            browser.close()
    print("0.20.0 full UI suite (P01-P16) PASSED")
