"""0.12.2: assert effects at the native bridge, plus PDFium to WebView rendering."""
import json
from pathlib import Path
import subprocess
import tempfile
from playwright.sync_api import sync_playwright
from ui_v0110 import MOCK_0110
from ui_v0120 import MOCK_0120, mount_routes

ROOT = Path(__file__).resolve().parents[1]


def open_page(browser, mock):
    p = browser.new_page(viewport={"width": 390, "height": 844})
    p.set_default_timeout(6000)
    p.add_init_script(mock)
    mount_routes(p)
    p.goto("https://app.agenthub.invalid/index.html")
    p.wait_for_selector("#threads .threadCard")
    return p


def retry(browser, create=False, verify=False, background=False):
    # A created Pi thread must still be identified as Pi after /history.
    mock = MOCK_0110.replace("p.id === 'gpu-pi-1' ?", "p.id.startsWith('created-') || p.id === 'gpu-pi-1' ?")
    end = "setTimeout(() => window.streamDone && window.streamDone(id, 'eof'), 30);"
    assert mock.count(end) == 1
    error = dict(type="error", error="uncertain" if verify else "model", verify=verify,
                 detail="uncertain" if verify else "404 model_not_found")
    mock = mock.replace(end, "setTimeout(()=>window.streamData(id, JSON.stringify("+json.dumps(error)+")),80);")
    mock = mock.replace("if (cmd === 'tasksSnapshot')", """if(cmd==='tasksLookup'){
        window.__looked=p.clientRequestId;return reply({found:false})
      }
      if (cmd === 'tasksSnapshot')""")
    p = open_page(browser, mock)
    if create:
        p.evaluate("() => openNewForm(devices.find(d => d.rows?.some(r=>r.kind==='Pi')), 'Pi','pid-gpu-a')")
    else:
        p.locator('.threadCard', has_text='笔记本核心算法').click()
    p.fill('#message','重试测试')
    p.click('#send')
    p.wait_for_selector('.subCard.verify' if verify else '.subCard.failed')
    p.wait_for_function("()=>!!selected.history?.revision && !selected.streaming")
    target = p.evaluate('selected.r.id')
    if background:
        # Restore the delivery mode of an earlier background create on its bound chat.
        assert p.evaluate('''() => {
            const sub=msgQueue.listForScope(currentSubScope(selected)).find(r=>r.boundThreadId===selected.r.id)
            const bg=msgQueue.setDeliveryMode(sub.submissionId,'background')
            renderMessages(selected)
            return !matchesSubmissionView(bg,selected)
        }''')
    p.fill('#message','另一条未发草稿')
    if verify:
        assert not p.locator('.subCard button:has-text("作为新消息")').count()
        p.locator('.subCard button:has-text("核对回执")').click()
        p.wait_for_function("()=>window.__looked===window.__sends[0].clientRequestId")
        assert p.locator('.subCard.verify').is_visible()
        assert p.evaluate('[window.__sends.length, window.__creates.length]') == [1,0]
    else:
        p.locator('#modelPill').click()
        p.locator('#sheetBody .sheetOption',has_text='GPT-5').click()
        p.locator('.subCard button:has-text("作为新消息重试")').click()
        p.click('#confirm')
        p.wait_for_function("()=>window.__sends.length+window.__creates.length===2")
        creates, sends = p.evaluate('[window.__creates,window.__sends]')
        assert len(creates) == int(create) and len(sends)==2-int(create)
        assert sends[-1]['id']==target and sends[-1]['revision']
        assert sends[-1]['model']=='gpt-5' and sends[-1]['effort']=='high'
        assert sends[-1]['text']=='重试测试'
        assert len({r['clientRequestId'] for r in creates+sends})==2
    assert p.input_value('#message')=='另一条未发草稿'
    p.close()


def quote(browser):
    mock = MOCK_0110.replace('壅水高度 0.18m。','壅水高度 0.18m。'+'长文本测试。'*30+'TAIL_122')
    p = open_page(browser, mock)
    p.locator('.threadCard',has_text='笔记本核心算法').click()
    p.fill('#message','#办公')
    p.locator('#composerSuggest .suggestRow',has_text='办公机防洪规范审查').click()
    p.locator('#sheetBody .sheetOption',has_text='42.35m').click()
    assert 'TAIL_122' in p.locator('#sheetBody .fullQuotePreview').text_content()
    p.locator('#sheetBody .allowOnceBtn').click()
    p.fill('#message','请复核')
    p.locator('#quoteTray .quoteChipText').click()
    text = p.locator('#sheetBody .fullQuotePreview').text_content()
    assert 'TAIL_122' in text and '请复核' in text and 'secret raw tool' not in text
    assert p.evaluate('window.__sends.length')==0
    p.evaluate('closeSheet()')
    p.click('#send')
    p.wait_for_function("()=>window.__sends.length===1")
    assert p.evaluate("window.__sends[0].text")==text
    p.close()


def pdf(browser):
    page = browser.new_page()
    page.set_content('<meta charset="utf-8"><h1>工程复核报告</h1>TestPageOne 水位 42.35 m'
                     '<div style="page-break-before:always">TestPageTwo 图纸说明'
                     '<svg width="240" height="150"><rect width="220" height="100" fill="blue"/></svg></div>')
    with tempfile.TemporaryDirectory() as directory:
        page.pdf(path=str(Path(directory)/'report.pdf'))
        script = """import {previewPdfPage} from './desktop/file-preview.mjs'
        const pages=[]
        for(const page of [1,2])pages.push(await previewPdfPage(process.argv[1],'report.pdf',{page,asyncMode:true}))
        console.log(JSON.stringify(pages))"""
        data = json.loads(subprocess.check_output(['node','--input-type=module','-e',script,directory],cwd=ROOT))
    page.close()
    for i, (label, cn) in enumerate([('TestPageOne','工程复核报告'),('TestPageTwo','图纸说明')]):
        assert data[i]['ok'] and data[i]['page']==i+1 and data[i]['totalPages']==2
        assert label in data[i]['text'] and cn in data[i]['text']
    mock = MOCK_0120.replace('const pg = p.page || 1;', 'return reply(window.__pdfPages[p.page-1]);')
    p = open_page(browser, mock)
    p.evaluate('pages=>window.__pdfPages=pages',data)
    p.locator('.threadCard').first.click()
    p.click('#chatMoreBtn')
    p.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
    p.locator('.fileRow:has-text("report.pdf")').click()
    p.wait_for_function("()=>document.querySelector('.pdfPageBitmap')?.naturalWidth>0")
    p.locator('.pdfToolbar button:has-text("下一页")').click()
    p.wait_for_selector('img[alt="PDF 第 2 页"]')
    p.wait_for_function("()=>document.querySelector('.pdfPageBitmap')?.naturalWidth>0")
    assert p.locator('.pdfPageBitmap').evaluate("""img=>{
      const c=document.createElement('canvas'); c.width=c.height=120
      const ctx=c.getContext('2d');ctx.drawImage(img,0,0,120,120)
      const a=ctx.getImageData(0,0,120,120).data
      return a.some((v,i)=>i%4===2&&v>180&&a[i-2]<80)
    }"""), 'Missing blue diagram'
    p.locator('button[aria-label="放大"]').last.click()
    assert p.locator('.pdfPageBitmap').evaluate('e=>e.style.width')=='125%'
    for _ in range(3):
        p.locator('button[aria-label="放大"]').last.click()
    img = p.locator('.pdfPageBitmap')
    p.wait_for_function("()=>document.querySelector('.pdfPageBitmap')?.naturalWidth>0")
    assert img.evaluate('e=>e.style.width')=='200%'
    pos = img.bounding_box()
    assert pos['x'] + pos['width'] > 390
    p.mouse.move(180, pos['y'] + 30)
    p.mouse.wheel(800, 0)
    p.wait_for_function("()=>document.querySelector('.pdfPageBitmap').getBoundingClientRect().right<=390")
    assert p.locator('.pdfToolbar').bounding_box()['x'] >= 0
    p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch()
        retry(b)
        retry(b,create=True)
        retry(b,create=True,background=True)
        retry(b,verify=True)
        quote(b)
        pdf(b)
        b.close()
    print('0.12.2 retry, verify, cross-host quote, PDF text and rendered diagram passed')
