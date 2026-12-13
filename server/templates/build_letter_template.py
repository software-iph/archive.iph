# Builds the IPH letter template: keeps the original header, watermark and footer, redesigns the body
# and puts {{tags}} where the archive form fills in the values.
import re, shutil, sys, zipfile, os
src_dir, out = sys.argv[1], sys.argv[2]

BURGUNDY, GOLD, MUTED, RULE, INK = '541C2C', 'B38E5D', '6F6259', 'E3D7C3', '2B2320'
W = 10772                      # text width (A4 minus 1 cm margins)
LBL, VAL = 1750, (W - 2 * 1750) // 2

def rpr(ar=False, size=18, bold=False, color=INK, font='Montserrat'):
    return ('<w:rPr><w:rFonts w:ascii="%s" w:hAnsi="%s" w:cs="Readex Pro"/>%s<w:color w:val="%s"/>'
            '<w:sz w:val="%d"/><w:szCs w:val="%d"/>%s<w:lang w:val="en-GB" w:bidi="ar-LY"/></w:rPr>') % (
        font, font, '<w:b/><w:bCs/>' if bold else '', color, size, size + 2, '<w:rtl/>' if ar else '')

def para(text, ar=False, jc=None, size=18, bold=False, color=INK, before=0, after=0, spacing=None, font='Montserrat'):
    ppr = '<w:pPr>%s<w:spacing w:before="%d" w:after="%d" w:line="%d" w:lineRule="auto"/>%s</w:pPr>' % (
        '<w:bidi/>' if ar else '', before, after, spacing or 264, '<w:jc w:val="%s"/>' % jc if jc else '')
    run = '<w:r>%s<w:t xml:space="preserve">%s</w:t></w:r>' % (rpr(ar, size, bold, color, font), text) if text else ''
    return '<w:p>%s%s</w:p>' % (ppr, run)

def borders(top=None, bottom=None, left=None, right=None):
    out = ''
    for side, b in (('top', top), ('left', left), ('bottom', bottom), ('right', right)):
        if b: out += '<w:%s w:val="single" w:sz="%d" w:space="0" w:color="%s"/>' % (side, b[0], b[1])
        else: out += '<w:%s w:val="nil"/>' % side
    return '<w:tcBorders>%s</w:tcBorders>' % out

def cell(width, content, span=1, b='', shade=None, valign='center', mar=None):
    # Element order inside tcPr matters to Word: tcW, gridSpan, tcBorders, shd, tcMar, vAlign
    return ('<w:tc><w:tcPr><w:tcW w:w="%d" w:type="dxa"/>%s%s%s%s<w:vAlign w:val="%s"/></w:tcPr>%s</w:tc>') % (
        width, '<w:gridSpan w:val="%d"/>' % span if span > 1 else '', b,
        '<w:shd w:val="clear" w:color="auto" w:fill="%s"/>' % shade if shade else '',
        ('<w:tcMar><w:top w:w="%d" w:type="dxa"/><w:bottom w:w="%d" w:type="dxa"/></w:tcMar>' % (mar, mar)) if mar else '',
        valign, content)

def table(grid, rows):
    return ('<w:tbl><w:tblPr><w:tblW w:w="%d" w:type="dxa"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/>'
            '<w:tblCellMar><w:left w:w="120" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar>'
            '<w:tblLook w:val="0000"/></w:tblPr><w:tblGrid>%s</w:tblGrid>%s</w:tbl>') % (
        sum(grid), ''.join('<w:gridCol w:w="%d"/>' % g for g in grid), ''.join(rows))

def row(cells, height=480):
    return '<w:tr><w:trPr><w:trHeight w:val="%d"/><w:cantSplit/></w:trPr>%s</w:tr>' % (height, ''.join(cells))

line = (1, RULE)
def info_row(en, ar, tag_en, tag_ar=None, first=False, strong=False, center=False):
    top = (12, BURGUNDY) if first else None
    b = borders(top=top, bottom=line)
    lab_en = cell(LBL, para(en, size=15, bold=True, color=BURGUNDY), b=b)
    lab_ar = cell(LBL, para(ar, ar=True, size=15, bold=True, color=BURGUNDY), b=b)
    if tag_ar is None:   # one value across both value columns
        val = cell(VAL * 2, para('{{%s}}' % tag_en, jc='center', size=20 if strong else 18, bold=strong,
                                 color=BURGUNDY if strong else INK), span=2, b=b)
        return row([lab_en, val, lab_ar])
    v_en = cell(VAL, para('{{%s}}' % tag_en, size=18, bold=strong), b=borders(top=top, bottom=line, right=(4, RULE)))
    v_ar = cell(VAL, para('{{%s}}' % tag_ar, ar=True, size=18, bold=strong), b=b)
    return row([lab_en, v_en, v_ar, lab_ar])

info = table([LBL, VAL, VAL, LBL], [
    info_row('Date', 'التاريخ', 'date', first=True, center=True),
    info_row('Reference No.', 'الرقم الإشاري', 'code', strong=True),
    info_row('To', 'إلى', 'to_en', 'to_ar'),
    info_row('Subject', 'الموضوع', 'subject_en', 'subject_ar', strong=True),
    info_row('CC', 'نسخة إلى', 'cc_en', 'cc_ar'),
])

half = W // 2
body = table([half, half], [row([
    # Open and close tags in their own paragraphs: the middle paragraph repeats once per line of the message.
    cell(half, para('{{#body_en}}', size=19) + para('{{.}}', jc='both', size=19, spacing=300, after=140) + para('{{/body_en}}', size=19),
         b=borders(right=(6, GOLD)), valign='top', mar=160),
    cell(half, para('{{#body_ar}}', ar=True, size=20) + para('{{.}}', ar=True, jc='both', size=20, spacing=320, after=140) + para('{{/body_ar}}', ar=True, size=20),
         b=borders(), valign='top', mar=160),
], height=4300)])

title = (para('{{type_name}}', jc='center', size=22, bold=True, color=BURGUNDY, before=60, after=40) +
         '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="%s"/></w:pBdr>'
         '<w:spacing w:before="0" w:after="260"/><w:ind w:left="4600" w:right="4600"/></w:pPr></w:p>' % GOLD)

new_body = title + info + para('', after=200) + body + para('', after=0)

doc_path = os.path.join(src_dir, 'word', 'document.xml')
s = open(doc_path, encoding='utf8').read()
start = s.index('<w:body>') + len('<w:body>')
sect = s.index('<w:sectPr', start)
s = s[:start] + new_body + s[sect:]

# Footer: signature placeholders -> tags
f_path = os.path.join(src_dir, 'word', 'footer1.xml')
f = open(f_path, encoding='utf8').read()
def retag(xml, words, tag):
    def fix(m):
        p = m.group(0)
        texts = re.findall(r'<w:t[^>]*>([^<]*)</w:t>', p)
        if ''.join(texts) != words: return p
        first = [True]
        def put(t):
            if first[0]:
                first[0] = False
                return '<w:t xml:space="preserve">{{%s}}</w:t>' % tag
            return '<w:t></w:t>'
        p = re.sub(r'<w:t[^>]*>[^<]*</w:t>', lambda _m: put(_m), p)
        # Same size for the Arabic and English signature lines
        p = re.sub(r'<w:sz w:val="\d+"/>', '<w:sz w:val="18"/>', p)
        return re.sub(r'<w:szCs w:val="\d+"/>', '<w:szCs w:val="20"/>', p)
    return re.sub(r'<w:p[ >].*?</w:p>', fix, xml, flags=re.S)
for words, tag in (('[Name]', 'name_en'), ('[الاسم]', 'name_ar'), ('[job title]', 'title_en'), ('[الصفة الوظيفية]', 'title_ar')):
    f2 = retag(f, words, tag)
    assert f2 != f, words
    f = f2

tmp = out + '.dir'
shutil.rmtree(tmp, ignore_errors=True)
shutil.copytree(src_dir, tmp)
open(os.path.join(tmp, 'word', 'document.xml'), 'w', encoding='utf8').write(s)
open(os.path.join(tmp, 'word', 'footer1.xml'), 'w', encoding='utf8').write(f)
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    # [Content_Types].xml first, like Word does
    names = []
    for root, _, files in os.walk(tmp):
        for n in files:
            full = os.path.join(root, n); names.append((os.path.relpath(full, tmp).replace(os.sep, '/'), full))
    names.sort(key=lambda x: (x[0] != '[Content_Types].xml', x[0]))
    for arc, full in names: z.write(full, arc)
shutil.rmtree(tmp)
print('written', out)
