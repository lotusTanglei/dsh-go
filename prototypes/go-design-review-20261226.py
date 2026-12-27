from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

OUT = Path('docs')
FONT = '/System/Library/Fonts/Hiragino Sans GB.ttc'
MED = '/System/Library/Fonts/STHeiti Medium.ttc'

def f(size, bold=False):
    return ImageFont.truetype(MED if bold else FONT, size)

def wrap(draw, value, face, width):
    rows, row = [], ''
    for ch in value:
        candidate = row + ch
        if not row or draw.textbbox((0, 0), candidate, font=face)[2] <= width:
            row = candidate
        else:
            rows.append(row); row = ch
    if row: rows.append(row)
    return rows

def tx(draw, xy, value, size=18, color='#243044', width=None, bold=False, spacing=7):
    face = f(size, bold)
    shown = value
    if width: shown = '\n'.join(wrap(draw, value, face, width))
    draw.multiline_text(xy, shown, font=face, fill=color, spacing=spacing)

def box(draw, xy, fill='#ffffff', outline=None, radius=16, width=1):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)

def tag(draw, x, y, value, fill='#7c3aed', color='#ffffff', size=13):
    face = f(size, True); bb = draw.textbbox((0, 0), value, font=face)
    w, h = bb[2] - bb[0] + 26, bb[3] - bb[1] + 15
    box(draw, (x, y, x + w, y + h), fill=fill, radius=h // 2)
    draw.text((x + 13, y + 7), value, font=face, fill=color)
    return w, h

def top(draw, width, title, subtitle):
    draw.rectangle((0, 0, width, 92), fill='#0f172a')
    draw.ellipse((32, 26, 68, 62), fill='#7c3aed')
    draw.text((43, 31), 'G', font=f(23, True), fill='#ffffff')
    tx(draw, (86, 22), title, 23, '#ffffff', bold=True)
    tx(draw, (86, 56), subtitle, 13, '#aeb8c8')

def make_desktop():
    width, height = 1600, 1000
    image = Image.new('RGB', (width, height), '#f5f7fb'); draw = ImageDraw.Draw(image)
    top(draw, width, 'Go · 对话工作台', '纸鸢营销站 / 研发会话 · 当前工作：移动端标题检查')
    draw.rectangle((0, 92, 300, height), fill='#111827'); draw.line((300, 92, 300, height), fill='#293548')
    tx(draw, (26, 118), '上下文', 14, '#93a4bb', bold=True)
    box(draw, (18, 150, 282, 204), fill='#2d1f58', radius=14); tx(draw, (36, 164), '⌂  Go', 18, '#ffffff', bold=True); tx(draw, (36, 190), '主对话', 12, '#c4b5fd')
    tx(draw, (26, 236), '项目与会话', 14, '#93a4bb', bold=True)
    box(draw, (18, 264, 282, 334), fill='#1f2937', radius=14); tx(draw, (36, 278), '纸鸢营销站', 18, '#ffffff', bold=True); tx(draw, (36, 307), '3 个工作 · 1 个待决定', 12, '#a5b4fc')
    tx(draw, (42, 354), '● 设计改版 · 当前', 15, '#e5e7eb', bold=True); tx(draw, (42, 386), '○ 登录回归检查', 14, '#94a3b8'); tx(draw, (42, 418), '○ 发布前清单', 14, '#94a3b8')
    tx(draw, (26, 470), '快捷入口', 14, '#93a4bb', bold=True)
    tx(draw, (38, 506), '▦  工作', 15, '#d1d5db'); tx(draw, (38, 552), '▤  项目', 15, '#d1d5db'); tx(draw, (38, 598), '⚙  设置', 15, '#d1d5db')
    box(draw, (18, 760, 282, 902), fill='#172033', radius=14); tx(draw, (34, 782), '当前范围', 13, '#94a3b8', bold=True); tx(draw, (34, 814), '本机 DSH · 纸鸢营销站', 15, '#e5e7eb'); tx(draw, (34, 846), '2 个会话已纳入', 13, '#94a3b8'); tag(draw, 34, 872, '范围正常', '#14532d', '#bbf7d0', 12)
    draw.rectangle((300, 92, 1080, height), fill='#ffffff'); draw.line((300, 92, 1080, 92), fill='#e5e7eb')
    tx(draw, (336, 112), 'Go 助理', 20, '#111827', bold=True); tx(draw, (336, 142), '正在跟进：标题改短并检查手机端', 13, '#64748b')
    box(draw, (818, 108, 1054, 149), fill='#f4f0ff', outline='#d8b4fe', radius=19); tx(draw, (836, 120), '模型 · deepseek-chat  ▾', 14, '#5b21b6', bold=True)
    box(draw, (690, 166, 1058, 294), fill='#ffffff', outline='#ddd6fe', radius=16, width=2); tx(draw, (714, 184), '模型选择（宿主回读）', 14, '#111827', bold=True); tx(draw, (714, 214), 'Go 助理模型', 12, '#7c3aed', bold=True); tx(draw, (714, 240), '● deepseek-chat', 15, '#111827'); tx(draw, (714, 268), '任务阶段：规划 · 继承 Go 助理模型', 12, '#64748b')
    box(draw, (356, 206, 850, 294), fill='#f1f5f9', radius=18); tx(draw, (380, 226), '我想把纸鸢营销站的标题改得更紧凑，\n并检查手机端是否溢出。', 17, '#1f2937', spacing=8)
    box(draw, (422, 332, 1028, 460), fill='#f4f0ff', radius=18); tx(draw, (448, 352), 'Go 助理 · 已找到 1 个相关工作', 14, '#6d28d9', bold=True); tx(draw, (448, 384), '我会先生成计划：', 17, '#1f2937', bold=True); tx(draw, (448, 416), '1. 检查标题组件与现有样式\n2. 缩短标题并保留桌面断点\n3. 在 390px 视口验证不溢出', 16, '#334155', spacing=7)
    box(draw, (356, 492, 1028, 614), fill='#fff7ed', outline='#fed7aa', radius=18); tx(draw, (382, 514), '需要你确认', 14, '#c2410c', bold=True); tx(draw, (382, 546), '确认后会在纸鸢营销站工作副本中修改 1 个组件，\n运行 2 个检查；不会发送到外部会话。', 16, '#334155', spacing=8); tag(draw, 382, 590, '查看计划', '#7c3aed', size=13); tag(draw, 500, 590, '先不执行', '#e2e8f0', '#334155', 13)
    box(draw, (350, 790, 1030, 932), fill='#ffffff', outline='#cbd5e1', radius=20); tx(draw, (378, 812), '继续补充要求…', 16, '#94a3b8'); tx(draw, (378, 858), '纸鸢营销站  ·  当前会话', 13, '#64748b'); tag(draw, 870, 850, '发送', '#7c3aed', size=14); tx(draw, (378, 896), 'Enter 发送 · Shift+Enter 换行 · 草稿会保留', 12, '#94a3b8')
    draw.rectangle((1080, 92, width, height), fill='#f8fafc'); draw.line((1080, 92, 1080, height), fill='#e2e8f0')
    tx(draw, (1110, 118), '当前工作', 20, '#111827', bold=True); tx(draw, (1110, 148), '标题改短并检查手机端', 15, '#475569')
    tx(draw, (1110, 204), '工作详情', 14, '#7c3aed', bold=True); tx(draw, (1250, 204), '执行记录', 14, '#64748b'); tx(draw, (1370, 204), '产物', 14, '#64748b'); draw.line((1110, 232, 1560, 232), fill='#e2e8f0')
    box(draw, (1110, 252, 1560, 388), fill='#ffffff', outline='#e2e8f0', radius=16); tag(draw, 1134, 272, '待确认', '#fff7ed', '#c2410c', 12); tx(draw, (1134, 312), '纸鸢营销站 · 工作项 W-1042', 14, '#111827', bold=True); tx(draw, (1134, 342), '下一步：确认计划后开始检查', 14, '#475569'); tx(draw, (1134, 370), '来源：当前对话 · 事实版本已锁定', 12, '#64748b')
    tx(draw, (1110, 422), '待我决定', 14, '#111827', bold=True); box(draw, (1110, 450, 1560, 550), fill='#fff7ed', outline='#fed7aa', radius=14); tx(draw, (1134, 468), '是否保留旧 CTA 文案？', 15, '#9a3412', bold=True); tx(draw, (1134, 498), '影响：验收标准中的首页转化率对比', 12, '#7c2d12'); tag(draw, 1134, 520, '保留', '#ea580c', size=12); tag(draw, 1210, 520, '改短', '#ffffff', '#9a3412', 12)
    tx(draw, (1110, 590), '最近产物', 14, '#111827', bold=True); box(draw, (1110, 620, 1560, 770), fill='#ffffff', outline='#e2e8f0', radius=14); tx(draw, (1134, 640), 'mobile-check.png', 15, '#111827', bold=True); tx(draw, (1134, 670), '390px 视口截图 · 来源 W-1042', 12, '#64748b'); tag(draw, 1134, 714, '预览', '#ede9fe', '#6d28d9', 12); tx(draw, (1250, 720), '打开任务详情 ↗', 13, '#7c3aed', bold=True)
    box(draw, (1110, 814, 1560, 918), fill='#eef2ff', outline='#c7d2fe', radius=14); tx(draw, (1134, 834), '执行环境', 13, '#3730a3', bold=True); tx(draw, (1134, 862), '本机 DSH · 写入范围：纸鸢营销站', 13, '#334155'); tx(draw, (1134, 890), '权限：待确认 · 不会自动发送', 12, '#64748b')
    image.save(OUT / 'go-design-review-20261226-desktop.png')

def make_narrow():
    width, height = 800, 1200
    image = Image.new('RGB', (width, height), '#f5f7fb'); draw = ImageDraw.Draw(image)
    top(draw, width, 'Go · 对话', '纸鸢营销站 · 当前工作')
    draw.rectangle((0, 92, width, height), fill='#ffffff'); tx(draw, (32, 120), '纸鸢营销站', 22, '#111827', bold=True); tx(draw, (32, 154), '设计改版 · 进行中', 13, '#64748b'); tag(draw, 560, 120, '打开工作详情', '#ede9fe', '#6d28d9', 12)
    box(draw, (32, 198, 768, 252), fill='#f4f0ff', outline='#ddd6fe', radius=16); tx(draw, (54, 214), 'Go 助理模型 · deepseek-chat  ▾', 15, '#5b21b6', bold=True)
    box(draw, (32, 286, 646, 374), fill='#f1f5f9', radius=18); tx(draw, (56, 306), '我想把纸鸢营销站的标题改得更紧凑，\n并检查手机端是否溢出。', 16, '#1f2937', spacing=8)
    box(draw, (120, 412, 768, 568), fill='#f4f0ff', radius=18); tx(draw, (148, 434), 'Go 助理 · 已找到 1 个相关工作', 14, '#6d28d9', bold=True); tx(draw, (148, 466), '计划：检查组件 → 修改样式 → 390px 验证', 16, '#334155', bold=True); tx(draw, (148, 504), '需要你确认后才会开始。', 15, '#475569'); tag(draw, 148, 528, '查看计划', '#7c3aed', size=13)
    box(draw, (32, 612, 768, 756), fill='#fff7ed', outline='#fed7aa', radius=18); tx(draw, (56, 634), '待你决定 · 是否保留旧 CTA 文案？', 15, '#9a3412', bold=True); tx(draw, (56, 672), '影响：验收标准中的首页转化率对比', 13, '#7c2d12'); tag(draw, 56, 708, '保留', '#ea580c', size=12); tag(draw, 132, 708, '改短', '#ffffff', '#9a3412', 12)
    box(draw, (32, 798, 768, 938), fill='#ffffff', outline='#e2e8f0', radius=18); tx(draw, (56, 820), '最近产物', 14, '#111827', bold=True); tx(draw, (56, 854), 'mobile-check.png · 390px 视口截图', 15, '#334155'); tx(draw, (56, 884), '来源：工作项 W-1042', 12, '#64748b'); tag(draw, 560, 858, '预览', '#ede9fe', '#6d28d9', 12)
    box(draw, (32, 978, 768, 1080), fill='#eef2ff', outline='#c7d2fe', radius=18); tx(draw, (56, 998), '当前草稿会保留', 14, '#3730a3', bold=True); tx(draw, (56, 1030), '切到项目、任务或工作详情后，返回仍在这里。', 13, '#334155')
    box(draw, (32, 1100, 768, 1170), fill='#ffffff', outline='#cbd5e1', radius=18); tx(draw, (56, 1122), '继续补充要求…', 15, '#94a3b8'); tag(draw, 650, 1115, '↑', '#7c3aed', size=13)
    image.save(OUT / 'go-design-review-20261226-narrow.png')

def make_map():
    width, height = 1600, 1000
    image = Image.new('RGB', (width, height), '#f8fafc'); draw = ImageDraw.Draw(image)
    top(draw, width, 'Go · 页面关系图', '对话是唯一自然语言入口；详情、待决定、产物都回到同一工作项')
    box(draw, (54, 148, 430, 882), fill='#111827', radius=24); tx(draw, (90, 180), '左侧：上下文与入口', 22, '#ffffff', bold=True); tx(draw, (90, 224), '只切换上下文，不承载状态机', 14, '#aeb8c8')
    items = [('Go 对话', '默认入口 / 继续上次对话'), ('项目', '上下文、会话、归属'), ('工作', '任务、待决定、产物索引'), ('设置', '模型、范围、环境、权限')]
    for y, (label, desc) in zip([294, 420, 546, 672], items):
        box(draw, (84, y, 400, y + 88), fill='#2d1f58' if label == 'Go 对话' else '#1f2937', radius=16); tx(draw, (108, y + 18), label, 18, '#ffffff', bold=True); tx(draw, (108, y + 52), desc, 13, '#cbd5e1')
    box(draw, (478, 148, 1120, 882), fill='#ffffff', outline='#e2e8f0', radius=24, width=2); tx(draw, (518, 180), '中间：Go 助理对话（唯一自然语言入口）', 22, '#111827', bold=True); tx(draw, (518, 224), '消息、计划、追问、回执、草稿始终连续', 14, '#64748b')
    box(draw, (520, 282, 1078, 382), fill='#f4f0ff', radius=16); tx(draw, (548, 306), '选模型 → 提需求 → 看计划 → 确认', 18, '#5b21b6', bold=True); tx(draw, (548, 344), '宿主回读成功才更新模型；失败保留原选择并解释原因', 13, '#6d28d9')
    box(draw, (520, 430, 1078, 560), fill='#eef2ff', radius=16); tx(draw, (548, 454), '当前工作项：W-1042', 16, '#3730a3', bold=True); tx(draw, (548, 488), '目标、验收标准、风险、执行来源和回执都挂在这里', 15, '#334155'); tx(draw, (548, 526), '计划确认不是执行完成；每一步都有事实状态', 13, '#475569')
    box(draw, (520, 612, 1078, 772), fill='#fff7ed', outline='#fed7aa', radius=16); tx(draw, (548, 636), '需要你决定', 16, '#9a3412', bold=True); tx(draw, (548, 670), '确认计划 / 回答问题 / 处理风险 / 验收结果', 15, '#7c2d12'); tx(draw, (548, 710), '审批不是独立页面：它是工作项里的一个决策节点', 13, '#9a3412')
    box(draw, (1168, 148, 1546, 882), fill='#eef2f7', outline='#dbe3ed', radius=24, width=2); tx(draw, (1206, 180), '右侧：当前工作详情', 22, '#111827', bold=True); tx(draw, (1206, 224), '不离开对话，按需展开', 14, '#64748b')
    detail = [('工作详情', '目标 / 计划 / 当前步骤'), ('待我决定', '决策类型 + 后果 + 操作'), ('执行记录', '时间线 / 证据 / 阻断原因'), ('产物', '文件 / 图片 / 测试结果 / 来源')]
    for y, (label, desc) in zip([292, 434, 576, 718], detail):
        box(draw, (1200, y, 1514, y + 92), fill='#ffffff', outline='#dbe3ed', radius=16); tx(draw, (1224, y + 18), label, 17, '#111827', bold=True); tx(draw, (1224, y + 52), desc, 13, '#475569')
    draw.line((430, 430, 478, 430), fill='#7c3aed', width=4); draw.polygon([(478, 430), (462, 420), (462, 440)], fill='#7c3aed')
    draw.line((1120, 430, 1168, 430), fill='#7c3aed', width=4); draw.polygon([(1168, 430), (1152, 420), (1152, 440)], fill='#7c3aed')
    tx(draw, (520, 830), '返回路径：右侧详情 / 工作 / 项目 → 回到原对话；保留草稿、来源、筛选和选中项', 14, '#475569', bold=True)
    image.save(OUT / 'go-design-review-20261226-map.png')

make_desktop(); make_narrow(); make_map(); print('generated')