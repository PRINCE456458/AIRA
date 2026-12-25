"""Bounded office imports and answer exports for AIRA Chat."""
import io
import re
import csv
import zipfile

def read_workbook(raw):
    from openpyxl import load_workbook
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            if len(z.infolist()) > 1500 or sum(f.file_size for f in z.infolist()) > 24000000:
                raise ValueError
        book = load_workbook(io.BytesIO(raw), read_only=True, data_only=True, keep_links=False)
        lines = []
        remaining = 65000
        try:
            for sheet in book.worksheets[:8]:
                lines.append("Sheet: " + sheet.title)
                for row in sheet.iter_rows(max_row=1000, max_col=40, values_only=True):
                    line = "\t".join("" if v is None else str(v)[:1000] for v in row).rstrip()
                    if line:
                        lines.append(line)
                        remaining -= len(line)
                    if remaining < 0:
                        break
                if remaining < 0:
                    break
            if len(lines) <= min(8,len(book.worksheets)):
                raise ValueError
            return "\n".join(lines), min(8,len(book.worksheets))
        finally:
            book.close()
    except Exception as problem:
        raise ValueError("Use an unencrypted XLSX with values and under 24 MB uncompressed.") from problem


def table_rows(text):
    lines = [s.strip() for s in text.splitlines() if s.strip()]
    table = [s for s in lines if s.startswith("|") and s.count("|")>=2]
    if table:
        return [[v.strip() for v in s.strip("|").split("|")][:64] for s in table if not re.fullmatch(r"[\s|:\-]+",s)]
    return list(csv.reader(lines, delimiter="\t" if "\t" in text else ","))


def workbook(text):
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill
    from openpyxl.utils import get_column_letter
    book = Workbook()
    sheet = book.active
    sheet.title = "AIRA"
    widths = {}
    for i, row in enumerate(table_rows(text)[:2000],1):
        for j, value in enumerate(row[:64],1):
            value = re.sub(r"[\x00-\x08\x0b-\x1f]", "", value)[:32000]
            cell = sheet.cell(i,j)
            if i>1 and re.fullmatch(r"-?(?:0|[1-9]\d{0,12})(?:\.\d+)?",value):
                cell.value = float(value)
            else:
                cell.value = value
                cell.data_type = "s"
            if i==1:
                cell.font = Font(color="FFFFFF",bold=True)
                cell.fill = PatternFill("solid",fgColor="2059A7")
            widths[j] = max(widths.get(j,12), min(56,len(value)+3))
    for j,w in widths.items():
        sheet.column_dimensions[get_column_letter(j)].width=w
    sheet.freeze_panes="A2"
    sheet.auto_filter.ref=sheet.dimensions
    out=io.BytesIO()
    book.save(out)
    return out.getvalue()


def deck(title, text):
    from pptx import Presentation
    from pptx.util import Inches, Pt
    from pptx.dml.color import RGBColor
    from textwrap import wrap
    prs=Presentation()
    prs.slide_width=Inches(13.33)
    prs.slide_height=Inches(7.5)
    sections=[]
    header=title or "AIRA"
    lines=[]
    for line in text.replace("**","").splitlines():
        if line.startswith("#"):
            if lines:
                sections.append((header,lines))
            header=line.lstrip("# ").strip() or "AIRA"
            lines=[]
        elif line.strip():
            lines.extend(wrap(line,72))
    if lines or not sections:
        sections.append((header,lines))
    for name,points in sections:
        for i in range(0,max(1,len(points)),8):
            if len(prs.slides)>=80:
                raise ValueError("Split this reply into shorter sections before exporting.")
            slide=prs.slides.add_slide(prs.slide_layouts[6])
            fill=slide.background.fill
            fill.solid()
            fill.fore_color.rgb=RGBColor.from_string("102135")
            for value,y,size,color,height in [
                ("AIRA     /     %02d"%len(prs.slides),.45,14,"6DE5CD",.42),
                (name[:76],1.05,31,"FFFFFF",1.42),
                ("\n".join(points[i:i+8]),2.62,19,"E2EDF7",4.55)]:
                frame=slide.shapes.add_textbox(Inches(.8), Inches(y), Inches(11.75), Inches(height)).text_frame
                frame.word_wrap=True
                frame.text=value
                for p in frame.paragraphs:
                    p.font.name="Calibri"
                    p.font.size=Pt(size)
                    p.font.color.rgb=RGBColor.from_string(color)
                    p.space_after=Pt(4)
    out=io.BytesIO()
    prs.save(out)
    return out.getvalue()
