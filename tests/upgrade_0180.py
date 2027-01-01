"""Run the 0.17.0 -> 0.18.0 APK migration with a simulated native vault."""
from zipfile import ZipFile
import sys
from playwright.sync_api import sync_playwright
import ui_v0160
import ui_v0170 as ui
from upgrade_0170 import exercise, mount_from

if __name__=='__main__':
    with ZipFile(sys.argv[1]) as previous, ZipFile(sys.argv[2]) as current, sync_playwright() as pw:
        for apk, version, code in [(previous,'0.17.0',52),(current,'0.18.0',53)]:
            assert f"versionName:'{version}',versionCode:{code}" in apk.read('assets/hub.js').decode()
        b=pw.chromium.launch()
        try:
            exercise(b,previous,current)
            for compact in (False,True):
                ui_v0160.mount_routes=mount_from(previous)
                old=ui.page(b)
                if old.evaluate('prefs.compactRail')!=compact:
                    old.click('#compactExpandBtn' if not compact else '#railModeBtn')
                prefs=old.evaluate('JSON.stringify(prefs)')
                ui.finish(old)
                ui_v0160.mount_routes=mount_from(current)
                p=ui.new_page(b,ui.FIXTURE+';__cfg.prefs='+prefs+';')
                p.errors=[]
                p.on('pageerror',lambda e:p.errors.append(str(e)))
                ui.wait(p,"bootReady && devices.every(d=>d.online && d.rows.length)")
                assert p.is_visible('#compactBar')==compact
                assert p.is_visible('#workOpen')
                ui.finish(p)
            print('0.17.0 -> 0.18.0 both saved layout preferences preserved')
        finally:
            b.close()
