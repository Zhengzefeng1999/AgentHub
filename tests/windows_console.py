"""Windows native Tk regression gate. No production device, network, Run key or service."""
import os
import sys
import subprocess
import types
import json
import random
import runpy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch, MagicMock
import tkinter as tk

DESKTOP = Path(__file__).resolve().parents[1] / 'desktop'
sys.path.insert(0, str(DESKTOP))


def walk(w):
    yield w
    for child in w.winfo_children():
        yield from walk(child)


def button(top, text, index=0):
    return [w for w in walk(top) if getattr(w, '_label', None) == text][index]


def click(w):
    w.update()
    assert w.winfo_viewable(), f'{w} hidden'
    w.event_generate('<ButtonPress-1>', x=4, y=4)
    w.event_generate('<ButtonRelease-1>', x=4, y=4)
    w.tk.call('update')


class WindowsRuntime(unittest.TestCase):
    def test_argument_roundtrip(self):
        import windows_runtime as rt
        rng = random.Random(151)
        for _ in range(1500):
            args = [''.join(rng.choices('a  中文\\"\t\\e-=', k=rng.randrange(48)))
                    for _ in range(rng.randrange(8))]
            self.assertEqual(rt.split_args(subprocess.list2cmdline(args)),args)

    def test_process_lifetime(self):
        import windows_runtime as rt
        with tempfile.TemporaryDirectory() as home:
            # Exit without explicit CloseHandle, as in a crashed panel.
            script = ('import windows_runtime as rt,sys; from pathlib import Path; '
                      'h=rt.claim_panel(Path(sys.argv[1])); print(int(bool(h)),flush=True); '
                      'sys.stdin.readline()')
            with subprocess.Popen([sys.executable,'-B','-c',script,home],cwd=DESKTOP,
                                  stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,
                                  creationflags=subprocess.CREATE_NO_WINDOW) as child:
                try:
                    self.assertEqual(child.stdout.readline().strip(),'1')
                    self.assertIsNone(rt.claim_panel(Path(home)))
                finally:
                    child.communicate('\n',timeout=5)
            h = rt.claim_panel(Path(home))
            self.assertTrue(h)
            rt.kernel.CloseHandle(h)


class Console(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        def mock(target, **opts):
            ctx = patch(target, **opts)
            self.addCleanup(ctx.stop)
            return ctx.start()
        env = patch.dict(os.environ, AGENTHUB_HOME=tmp.name)
        env.start()
        self.addCleanup(env.stop)
        mock('winreg.OpenKey', side_effect=FileNotFoundError)
        mock('winreg.CreateKey', return_value=MagicMock())
        mock('winreg.QueryValueEx', side_effect=FileNotFoundError)
        mock('winreg.SetValueEx', side_effect=AssertionError('Run write'))
        mock('winreg.DeleteValue', side_effect=AssertionError('Run delete'))
        mock('subprocess.Popen', side_effect=AssertionError('unexpected launcher'))
        mock('http.client.HTTPSConnection.request', side_effect=AssertionError('unexpected HTTP'))
        mock('tkinter.messagebox.showinfo')
        self.error = mock('tkinter.messagebox.showerror')
        self.confirm = mock('tkinter.messagebox.askyesno', return_value=False)
        self.cfg = dict(overrides={'Codex': {'name':'Demo', 'useProxy':True}, 'future':{'x':2}},
                        disabled=['future'], extra=True, custom=[
            dict(id=f'Demo{i}', name='模型测试', command='node', args=['--path', r'D:\two words\foo', '', 'a"b'],
                 models=['test'], modelsCmd=['list'], extra=12) for i in range(8)])
        for name, data in [('settings',dict(running=False)),('tunnel',dict(host='old.invalid')),
                           ('harnesses',self.cfg),('paired',dict(mode='tunnel',pairId='old'))]:
            (self.home / (name+'.json')).write_text(json.dumps(data), encoding='utf8')

    def panel(self, case, scale=1.5):
        def loop(win):
            g = sys._getframe(1).f_globals
            try:
                win.update()
                case(win, g)
            finally:
                for timer in win.tk.call('after','info'):
                    win.after_cancel(timer)
                g['_on_close']()
        def fail(win, exc, value, tb):
            raise value.with_traceback(tb)
        with patch.object(tk.Tk,'mainloop',loop), patch.object(tk.Tk,'report_callback_exception',fail), \
             patch.object(tk.Tk, 'winfo_fpixels',return_value=96*scale), \
             patch.object(tk.Tk, 'winfo_screenheight',return_value=1440), \
             patch.object(tk.Tk, 'winfo_screenwidth',return_value=2560):
            runpy.run_path(str(DESKTOP/'control.py'),run_name='__main__')

    def manager(self, win, g):
        g['show'](3)
        g['open_harness_manager']()
        win.update()
        dlg = next(w for w in win.winfo_children() if isinstance(w,tk.Toplevel))
        seg = next(w for w in walk(dlg) if type(w).__name__=='SegmentedControl')
        seg.event_generate('<Button-1>',x=seg.winfo_width()-8,y=5)
        win.update()
        return dlg

    def test_editor(self):
        def case(win, g):
            dlg = self.manager(win,g)
            click(button(dlg,'编辑'))
            ok = button(dlg,'确定保存')
            self.assertTrue(ok.winfo_viewable())
            self.assertGreaterEqual(ok.winfo_height(),g['px'](32))
            click(ok)
            click(button(dlg,'保存配置并立即生效'))
            self.error.assert_not_called()
            self.assertEqual(g['read']('harnesses.json'),self.cfg)
        self.panel(case)

    def test_override_path_only(self):
        def case(win,g):
            g['open_harness_manager']()
            win.update()
            dlg = next(w for w in win.winfo_children() if isinstance(w,tk.Toplevel))
            entry = next(w for w in walk(dlg) if isinstance(w,tk.Entry) and w.winfo_viewable())
            path = 'D:/demo path/中文.exe'
            entry.insert(0,path)
            click(button(dlg,'保存配置并立即生效'))
            self.cfg['overrides']['Codex']['command'] = path
            self.assertEqual(g['read']('harnesses.json'),self.cfg)
        self.panel(case)

    def test_no_edit(self):
        def case(win,g):
            dlg = self.manager(win,g)
            click(button(dlg,'保存配置并立即生效'))
            self.assertEqual(g['read']('harnesses.json'),self.cfg)
        self.panel(case,1)

    def test_cancel_tunnel(self):
        def case(win,g):
            g['live'] = lambda: {'state':'running'}
            g['probe'] = lambda: None
            g['tunnel_var'].set('new.invalid')
            g['offer'](True)
            self.assertEqual(g['read']('tunnel.json')['host'],'old.invalid')
            self.assertFalse(g['read']('invite.json'))
            g['allow'].set(True)
            self.confirm.side_effect = [True,False]
            g['offer'](True)
            self.assertFalse(g['read']('invite.json'))
            self.assertEqual(g['read']('tunnel.json')['host'],'old.invalid')
            self.confirm.side_effect = None
            self.confirm.return_value = True
            g['offer'](True)
            self.assertEqual(g['read']('invite.json')['tunnelHost'],'new.invalid')
            self.assertEqual(g['read']('tunnel.json')['host'],'old.invalid')
            self.assertEqual(g['read']('paired.json')['pairId'],'old')
            with patch.object(Path,'is_file',return_value=True):
                g['offer'](False)
                self.assertEqual(g['read']('tunnel.json')['host'],'old.invalid')
                g['update_phone']()
                self.assertTrue(g['box'].value.startswith('https://old.invalid/'))
        self.panel(case)


    def test_scroll_and_edit(self):
        def case(win,g):
            dlg = self.manager(win,g)
            dlg.geometry(f"{g['px'](550)}x{g['px'](420)}")
            win.update()
            end = button(dlg,'编辑',7)
            save = button(dlg,'保存配置并立即生效')
            fixed_y = save.winfo_rooty()
            for _ in range(24):
                end.event_generate('<MouseWheel>',delta=-120)
            win.update()
            self.assertLess(end.winfo_rooty()+end.winfo_height(),fixed_y)
            self.assertGreater(end.winfo_rooty(),dlg.winfo_rooty()+g['px'](100))
            self.assertEqual(save.winfo_rooty(),fixed_y)
            click(end)
            ok = button(dlg,'确定保存')
            ed = ok.winfo_toplevel()
            ed.geometry(f"{g['px'](520)}x{g['px'](420)}")
            win.update()
            entries = [w for w in walk(ed) if isinstance(w,tk.Entry)]
            self.assertTrue(all(w.winfo_width()>20 for w in entries))
            self.assertTrue(ok.winfo_viewable())
            for name in ('Codex','Demo1','bad id'):
                entries[0].delete(0,'end')
                entries[0].insert(0,name)
                click(ok)
                self.assertTrue(ok.winfo_exists())
            self.assertEqual(self.error.call_count,3)
            entries[0].delete(0,'end')
            entries[0].insert(0,'Demo7')
            entries[1].insert('end','更新')
            args = ['--root', 'D:\\有 空格\\', '', 'a"b', 'end']
            entries[6].delete(0,'end')
            entries[6].insert(0,subprocess.list2cmdline(args))
            click(ok)
            click(save)
            self.cfg['custom'][7].update(args=args,name='模型测试更新')
            self.assertEqual(g['read']('harnesses.json'),self.cfg)
        self.panel(case,1.25)

    def test_conflicting_save(self):
        def case(win,g):
            dlg = self.manager(win,g)
            g['write']('harnesses.json',{'extra':'external'})
            click(button(dlg,'保存配置并立即生效'))
            self.error.assert_called_once()
            self.assertEqual(g['read']('harnesses.json'),{'extra':'external'})
        self.panel(case)

    def test_tray_burst_and_panel_lock(self):
        import windows_runtime as rt
        import tray
        target = types.SimpleNamespace(wm_taskbar_created=0,last_open=0)
        with patch.object(tray,'open_console') as launch:
            for event in [tray.WM_LBUTTONUP,tray.WM_LBUTTONDBLCLK,tray.WM_LBUTTONUP]:
                tray.TrayHost._wndproc(target,1,tray.WM_TRAYICON,0,event)
            launch.assert_called_once()
        def case(win,g):
            self.assertIsNone(rt.claim_panel(self.home))
            self.assertTrue(rt.focus_panel(self.home))
            (self.home/'panel.hwnd').write_text('1 999999')
            self.assertFalse(rt.focus_panel(self.home))
        self.panel(case)
        h = rt.claim_panel(self.home)
        self.assertTrue(h)
        rt.kernel.CloseHandle(h)

    def test_legacy_launch_and_watch(self):
        import window
        with patch.object(window, 'ensure_tray') as tray, patch.object(window.runtime,'login_state',return_value='on') as state, patch('subprocess.call', return_value=0) as call:
            with patch.object(sys, 'argv', ['window.py', '--legacy-login']):
                self.assertEqual(window.main(),0)
                state.assert_called_once_with(migrate=True)
                tray.assert_called_once()
                call.assert_not_called()
            with patch.object(sys, 'argv', ['window.py', '--watch']):
                self.assertEqual(window.main(),0)
                cmd = call.call_args.args[0]
                self.assertEqual(cmd[-2:], [str(DESKTOP/'autostart.ps1'), '-FromWindow'])
                self.assertTrue(call.call_args.kwargs['creationflags'] & subprocess.CREATE_NO_WINDOW)

    def test_login_migration(self):
        import windows_runtime as rt
        registry = {}
        def set_value(key,name,reserved,kind,data):
            registry[rt.RUN] = data
        with patch.object(rt,'read_value',side_effect=registry.get), patch('winreg.SetValueEx',side_effect=set_value) as setter:
            self.assertEqual(rt.login_state(migrate=True),'off')
            registry[rt.RUN] = 'pwsh.exe -NoProfile -WindowStyle Hidden -File "unrelated.ps1"'
            self.assertEqual(rt.login_state(migrate=True),'invalid')
            setter.assert_not_called()
            registry[rt.RUN] = f'pwsh.exe -NoProfile -WindowStyle Hidden -File "{DESKTOP / "autostart.ps1"}"'
            self.assertEqual(rt.login_state(migrate=True),'on')
            self.assertEqual(rt.split_args(registry[rt.RUN]),rt.login_command())
            self.assertEqual(rt.login_state(migrate=True),'on')
            setter.assert_called_once()
            registry[rt.APPROVED] = bytes([3,0,0,0])
            self.assertEqual(rt.login_state(),'disabled')
            registry[rt.APPROVED] = bytes([2,0,0,0])
            self.assertEqual(rt.login_state(),'on')
            registry[rt.RUN] = registry[rt.RUN].replace('--watch','--broken')
            self.assertEqual(rt.login_state(),'invalid')

    def test_a06_local_evidence_and_repair_login(self):
        """A06 + X03: Verify login states (on/off/disabled/invalid), manual stop reason, unrecorded fallback, one-click repair, and DPI visibility."""
        import windows_runtime as rt
        for scale in (1.0, 1.25, 1.5):
            (self.home / 'runtime-event.json').unlink(missing_ok=True)
            state_box = {'val': 'invalid'}
            wrote_login = []
            def fake_state(migrate=False):
                return state_box['val']
            def fake_set_login(en):
                wrote_login.append(bool(en))
                state_box['val'] = 'on' if en else 'off'
            def case(win, g):
                g['update']()
                win.update()
                # 1. No runtime-event.json -> reason MUST say 未记录 (never fabricated!)
                self.assertIn('未记录', g['event_reason_line'].cget('text'))
                self.assertIn('路径已失效', g['evidence_line'].cget('text'))
                # 2. Repair button is visible & clickable when invalid, preserves settings.running=False (manual stop!)
                rbtn = g['repair_btn']
                self.assertTrue(rbtn.winfo_viewable())
                click(rbtn)
                win.update()
                self.assertEqual(wrote_login[-1], True)
                self.assertEqual(g['read']('settings.json').get('running'), False)
                self.assertIn('已开启', g['evidence_line'].cget('text'))
                self.assertFalse(rbtn.winfo_manager())
                # 3. Disabled state shows Windows disabled evidence
                state_box['val'] = 'disabled'
                g['update']()
                win.update()
                self.assertIn('已被系统禁用', g['evidence_line'].cget('text'))
                # 4. Manual stop writes confirmed reason 'manual_stop' -> displayed as 手动停止
                g['stop']()
                g['update']()
                win.update()
                self.assertEqual(g['read']('runtime-event.json').get('reason'), 'manual_stop')
                self.assertIn('手动停止', g['event_reason_line'].cget('text'))
                # 5. Primary start/stop button stays visible & unclipped at 100/125/150% DPI
                self.assertTrue(g['action'].winfo_viewable())
            with patch.object(rt, 'login_state', side_effect=fake_state), patch.object(rt, 'set_login', side_effect=fake_set_login):
                self.panel(case, scale=scale)


if __name__ == '__main__':
    unittest.main(verbosity=2)
