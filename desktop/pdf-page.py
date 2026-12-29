"""Render one bounded page from stdin. No document paths or user scripts."""
import base64
import io
import json
import math
import sys


def render():
    import pypdfium2 as pdfium
    import PIL.Image

    data = sys.stdin.buffer.read(20 * 1024 * 1024 + 1)
    if len(data) > 20 * 1024 * 1024:
        return {"error": "fileTooLarge"}
    try:
        doc = pdfium.PdfDocument(data)
    except pdfium.PdfiumError:
        return {"error": "corruptFile"}
    with doc:
        total = len(doc)
        if not total:
            return {"error": "corruptFile"}
        number = min(total, max(1, int(sys.argv[1])))
        page = doc[number - 1]
        w, h = page.get_size()
        if not all(math.isfinite(n) and n > 0 for n in (w, h)):
            return {"error": "corruptFile"}
        # At most 1800 px along the long edge. Do not initialize form actions.
        bitmap = page.render(scale=min(3, 1800 / max(w, h)))
        image = bitmap.to_pil().convert("RGB")
        buf = io.BytesIO()
        image.save(buf, format="JPEG", quality=88, subsampling=0)
        if buf.tell() > 3 * 1024 * 1024:
            buf = io.BytesIO()
            image.save(buf, format="JPEG", quality=72)
        if buf.tell() > 3 * 1024 * 1024:
            return {"error": "fileTooLarge"}
        text = ""
        truncated = False
        try:
            tp = page.get_textpage()
            count = tp.count_chars()
            limit = 65536
            if count:
                text = tp.get_text_range(0, min(limit, count))
            truncated = count > limit or len(text) > limit
            text = text[:limit].replace("\r\n", "\n").strip()
        except pdfium.PdfiumError:
            pass  # The rendered page is still available for image-only documents.
        return dict(page=number, totalPages=total, text=text, pageTruncated=truncated,
                    imageBase64=base64.b64encode(buf.getvalue()).decode("ascii"))


if __name__ == "__main__":
    try:
        output = render()
    except ImportError:
        output = {"error": "pdfUnavailable"}
    except Exception:
        output = {"error": "corruptFile"}
    print(json.dumps(output, ensure_ascii=True))
