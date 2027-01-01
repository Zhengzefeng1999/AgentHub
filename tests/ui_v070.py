from pathlib import Path
from playwright.sync_api import sync_playwright
import time

ROOT = Path(__file__).resolve().parent.parent
HTML = (ROOT / "android/assets/index.html").as_uri()
NOW = int(time.time() * 1000)


def run_v070_checks():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for width in (320, 390, 900):
            ctx = browser.new_context(viewport={"width": width, "height": 844}, device_scale_factor=2)
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

            page.add_init_script(
                f"""
                window.__calls = [];
                window.Hub = {{
                  invoke(id, cmd, raw) {{
                    const p = raw ? JSON.parse(raw) : {{}};
                    window.__calls.push({{ cmd, p, t: Date.now() }});
                    const reply = (obj, delayMs = 0) => setTimeout(() => window.reply(id, JSON.stringify(obj)), delayMs);
                    if (cmd === 'appInfo') return reply({{ versionName: '0.7.0', versionCode: 21 }});
                    if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}} }});
                    if (cmd === 'setPrefs' || cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'copy') return reply({{ ok: true }});
                    if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
                    if (cmd === 'getPendingOps') return reply({{ items: [] }});
                    if (cmd === 'quota') return reply({{ source: 'agentctl-cached', pools: [] }});
                    if (cmd === 'devices') return reply({{
                      devices: [
                        {{ host: 'cf:laptop.test', name: '笔记本', ip: 'laptop.test', mode: 'tunnel' }},
                        {{ host: 'cf:office.test', name: '办公机068', ip: 'office.test', mode: 'tunnel' }}
                      ]
                    }});
                    if (cmd === 'list') {{
                      if (p.host === 'cf:office.test') {{
                        // Legacy 0.6.8 server without 0.7.0 collab/artifacts/diagnostics features
                        return reply({{
                          version: '0.6.8', apiVersion: 2, pairId: 'pair-off',
                          control: true, approve: false, upload: false, compose: true, streaming: true,
                          features: {{ tasks: true, interactions: true, uploads: true, snapshotPaging: true }},
                          capabilities: ['Codex'],
                          harnesses: [{{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: {{ abort: 'verified' }} }}],
                          rows: [{{ id: 'off-r1', kind: 'Codex', title: '办公旧会话', time: {NOW}, direct: true, workspace: 'ws' }}],
                          remaining: 0, before: null
                        }});
                      }}
                      return reply({{
                        version: '0.7.0', apiVersion: 2, pairId: 'pair-lap',
                        control: true, approve: true, upload: true, collab: true, artifacts: true, compose: true, streaming: true,
                        features: {{ tasks: true, interactions: true, uploads: true, snapshotPaging: true, collab: true, artifacts: true, diagnostics: true }},
                        capabilities: ['Codex', 'Pi'],
                        harnesses: [
                          {{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: {{ images: 'verified', files: 'verified', abort: 'verified' }} }},
                          {{ id: 'Pi', name: 'Pi', short: 'Pi', color: '#047857', bg: '#ECFDF5', supportsModels: true, supportsEffort: true, features: {{ abort: 'verified' }} }}
                        ],
                        rows: [{{ id: 'lap-codex-1', kind: 'Codex', title: '0.7.0 审查原会话', time: {NOW}, direct: true, workspace: 'AgentHub' }}],
                        remaining: 0, before: null
                      }});
                    }}
                    if (cmd === 'tasksSnapshot') {{
                      return reply({{
                        generation: 'gen-' + p.host, pairId: p.host === 'cf:laptop.test' ? 'pair-lap' : 'pair-off',
                        cursor: 5, tasks: [], interactions: [], externalBusy: [],
                        permissions: {{ control: true, approve: true, upload: true, collab: p.host === 'cf:laptop.test', artifacts: p.host === 'cf:laptop.test' }}
                      }});
                    }}
                    if (cmd === 'collabList') {{
                      if (p.host !== 'cf:laptop.test') return reply({{ error: 'missing' }});
                      return reply({{
                        state: 'ok', source: 'synthetic-test', complete: true, artifactsAllowed: true, fetchedAt: {NOW},
                        items: [
                          {{
                            collabId: 'col-main', ref: 'ref-main', title: '代码审查协作任务',
                            kind: 'review', workflow: 'software', originDevice: '笔记本', executorDevice: '笔记本',
                            originHarness: 'Codex', executorHarness: 'Codex', parentId: '', resolvedParentId: '',
                            project: 'AgentHub', threadId: 'lap-codex-1', threadKind: 'Codex',
                            executionStatus: 'returned', waitReason: '', fileStatus: 'verified', acceptanceStatus: 'unassessed',
                            authorizedArtifactCount: 1, updatedAt: {NOW}, anomalies: []
                          }},
                          {{
                            collabId: 'col-gpu', ref: 'ref-gpu', title: 'GPU-box 复核步骤', step: '独立复核',
                            kind: 'review', originDevice: '笔记本', executorDevice: 'GPU-box',
                            executorHarness: 'Pi', parentId: 'col-main', resolvedParentId: 'col-main',
                            project: 'AgentHub', threadId: '', executionStatus: 'waiting_resource',
                            waitReason: '显存占用中，排队等待', fileStatus: 'not_collected', acceptanceStatus: 'unassessed',
                            authorizedArtifactCount: 0, updatedAt: {NOW} - 1000, anomalies: []
                          }},
                          {{
                            collabId: 'col-unlinked', ref: 'ref-unlinked', title: '无原会话协作记录',
                            kind: 'review', originDevice: '笔记本', executorDevice: '笔记本',
                            parentId: 'missing-p', resolvedParentId: '', threadId: '',
                            executionStatus: 'returned', fileStatus: 'verified', acceptanceStatus: 'unassessed',
                            authorizedArtifactCount: 0, updatedAt: {NOW} - 2000, anomalies: ['missing_parent']
                          }}
                        ]
                      }});
                    }}
                    if (cmd === 'collabDetail') {{
                      if (p.collabId === 'col-unlinked') {{
                        return reply({{
                          item: {{ collabId: 'col-unlinked', title: '无原会话协作记录', originDevice: '笔记本', executorDevice: '笔记本', executionStatus: 'returned', fileStatus: 'verified', acceptanceStatus: 'unassessed', threadId: '', anomalies: ['missing_parent'] }},
                          children: [], artifacts: [], artifactsAllowed: true
                        }});
                      }}
                      return reply({{
                        item: {{
                          collabId: 'col-main', ref: 'ref-main', title: '代码审查协作任务',
                          originDevice: '笔记本', executorDevice: '笔记本', executorHarness: 'Codex',
                          project: 'AgentHub', threadId: 'lap-codex-1', threadKind: 'Codex',
                          executionStatus: 'returned', fileStatus: 'verified', acceptanceStatus: 'unassessed', anomalies: []
                        }},
                        children: [{{ collabId: 'col-gpu', step: '独立复核', title: 'GPU-box 复核步骤', executorDevice: 'GPU-box', executionStatus: 'waiting_resource', fileStatus: 'not_collected', acceptanceStatus: 'unassessed' }}],
                        artifactsAllowed: true,
                        artifacts: [{{
                          artifactId: 'a1b2c3d4e5f6a1b2c3d4e5f6', collabId: 'col-main', source: 'orchestration',
                          displayName: '审查报告.md', mimeType: 'text/markdown', kind: 'text', previewable: true, saveOnly: false,
                          size: 310000, sha256: 'a'.repeat(64), version: 1, fileVerification: 'verified', acceptanceStatus: 'unassessed'
                        }}]
                      }});
                    }}
                    if (cmd === 'artifactPreview') {{
                      return reply({{
                        artifactId: 'a1b2c3d4e5f6a1b2c3d4e5f6', displayName: '审查报告.md', mimeType: 'text/markdown', kind: 'text',
                        size: 310000, sha256: 'a'.repeat(64), version: 1, fileVerification: 'verified', acceptanceStatus: 'unassessed',
                        text: '# 审查结论\\n\\n全部检查项已列出，等待本人最终验收。', truncated: true, previewBytes: 262144
                      }});
                    }}
                    if (cmd === 'downloadArtifact') {{
                      return reply({{ ok: true, artifactId: p.artifactId, version: 1, sha256: 'a'.repeat(64), size: 310000 }});
                    }}
                    if (cmd === 'saveArtifact') {{
                      return reply({{ ok: true }});
                    }}
                    if (cmd === 'diagnostics') {{
                      return reply({{
                        version: '0.7.0', apiVersion: 2, transport: 'tunnel',
                        permissions: {{ control: true, approve: true, upload: true, collab: true, artifacts: true }},
                        workspaces: {{ recentCount: 3 }},
                        orchestration: {{ state: 'unsupported_export', note: '此设备尚未接入协作任务导出接口' }},
                        harnesses: [
                          {{ id: 'Codex', name: 'Codex', available: true, modelStatus: 'empty', modelCount: 0, modelNote: '客户端返回空模型列表' }},
                          {{ id: 'Pi', name: 'Pi', available: false, modelStatus: 'error', modelCount: 0, modelNote: '客户端服务不可达或未启动' }}
                        ]
                      }});
                    }}
                    if (cmd === 'history') {{
                      return reply({{ kind: 'Codex', title: '0.7.0 审查原会话', revision: 'rev-1', control: true, approve: true, upload: true, direct: true, busy: false, workspace: 'AgentHub', messages: [{{ role: 'user', text: '旧消息' }}] }});
                    }}
                    if (cmd === 'options') return reply({{ models: [], projects: [{{ id: 'p1', name: 'AgentHub' }}] }});
                    if (cmd === 'taskStream' || cmd === 'stopStream') return;
                    return reply({{ ok: true }});
                  }}
                }};
                """
            )

            page.goto(HTML)
            page.wait_for_selector("#threads .threadCard")

            # Check A09: no horizontal overflow at width 320/390/900
            page.click("#tasksBtn")
            page.click('#boardToggle')
            page.locator("#taskScopeBar button", has_text="协作").click()
            page.wait_for_function("() => document.getElementById('taskList').innerText.includes('代码审查协作任务')", timeout=4000)

            overflow = page.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 2")
            assert not overflow, f"A09: horizontal overflow on tasks tab at width {width}"

            task_txt = page.locator("#taskList").inner_text()
            assert "结果已返回" in task_txt and "文件校验通过" in task_txt and "待验收" in task_txt
            assert "缺少父任务" in task_txt
            # External collab cards MUST NOT expose approve/abort buttons!
            assert "仅本次允许" not in task_txt and "中止任务" not in task_txt

            if width == 390:
                # 1. Open collab detail -> inspect separated verification vs acceptance -> preview Markdown -> save artifact
                page.locator("#taskList button", has_text="详情与交付物").first.click()
                page.wait_for_function("() => document.getElementById('sheetBody').innerText.includes('审查报告.md')", timeout=4000)
                det_txt = page.locator("#sheetBody").inner_text()
                assert "文件未损坏 (SHA-256)" in det_txt and "结论待验收" in det_txt
                assert "不会自动切换服务" not in det_txt or "等待资源" in det_txt

                # Preview Markdown (truncated banner must appear)
                page.locator("#sheetBody button", has_text="安全预览").click()
                page.wait_for_function("() => document.getElementById('sheetBody').innerText.includes('审查结论')", timeout=4000)
                pv_txt = page.locator("#sheetBody").inner_text()
                assert "仅安全预览前 256 KB" in pv_txt
                assert "文件未损坏不代表已验收" in pv_txt

                # Download & save -> confirmation modal explains local copy cannot be recalled by unpairing!
                page.locator("#sheetBody button", has_text="校验下载并另存为").click()
                page.wait_for_selector("#veil:not([hidden])")
                assert "无法通过撤销配对自动收回" in page.locator("#detail").inner_text()
                page.click("#confirm")
                page.wait_for_function("() => window.__calls.some(c => c.cmd === 'saveArtifact')", timeout=4000)
                cmds = page.evaluate("() => window.__calls.map(c => c.cmd)")
                assert "downloadArtifact" in cmds and "saveArtifact" in cmds

                # Close preview and jump back to original Codex thread (A06)
                page.evaluate("() => document.getElementById('sheetVeil').click()")
                page.locator("#taskList button", has_text="回原会话").first.click()
                page.wait_for_function("() => document.getElementById('title').innerText.includes('0.7.0 审查原会话')", timeout=4000)
                assert not any(c["cmd"] == "create" for c in page.evaluate("() => window.__calls")), "A06: MUST NOT auto-create session"

                # Unlinked collab item -> offers manual pick, NEVER auto-creates!
                page.click("#chat .back")
                page.click("#tasksBtn")
                page.locator("#taskList .taskCard", has_text="无原会话协作记录").locator("button", has_text="查看详情").click()
                page.wait_for_function("() => document.getElementById('sheetBody').innerText.includes('手动选择核对')", timeout=4000)
                page.locator("#sheetBody button", has_text="手动选择核对").click()
                page.wait_for_selector("#inbox:not([hidden])")
                assert not any(c["cmd"] == "create" for c in page.evaluate("() => window.__calls")), "A06: unlinked collab MUST NOT auto-create"

                # A10 + P1 + 0.16.0 A1/A3 Diagnostics: both devices can open offline-capable diagnostics; on-demand 深度诊断 loads harness probes & copies anonymized summary!
                page.click("#devicesBtn")
                page.wait_for_selector("#machines .deviceCard")
                lap_card = page.locator("#machines .deviceCard", has_text="笔记本")
                off_card = page.locator("#machines .deviceCard", has_text="办公机068")
                assert lap_card.locator("button", has_text="诊断").count() == 1
                assert off_card.locator("button", has_text="诊断").count() == 1
                lap_card.locator("button", has_text="诊断").click()
                page.wait_for_selector("#sheetBody .diagActionBar")
                page.locator("#sheetBody .diagActionBar button", has_text="深度诊断").click()
                page.wait_for_function("() => document.getElementById('sheetBody').innerText.includes('空模型列表')", timeout=4000)
                diag_txt = page.locator("#sheetBody").inner_text()
                assert "空模型列表" in diag_txt and "服务不可达" in diag_txt
                page.locator("#sheetBody button", has_text="复制脱敏摘要").click()
                page.wait_for_timeout(150)
                assert any(c["cmd"] == "copy" for c in page.evaluate("() => window.__calls"))

            assert not errors, f"JS page errors at width {width}: {errors}"
            ctx.close()
        browser.close()
        print("UI v0.7.0 full E2E checks PASSED (Collab / Artifacts preview+save / A02 / A06 / A09 320-900px / A10 / Diagnostics)")


if __name__ == "__main__":
    run_v070_checks()
