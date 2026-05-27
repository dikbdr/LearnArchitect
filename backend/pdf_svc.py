"""Generate styled PDFs for mock interview / exam questions."""
import io
from datetime import datetime, timezone
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.colors import HexColor, black
from reportlab.lib.units import inch
from reportlab.lib.enums import TA_LEFT
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    PageBreak, KeepTogether, HRFlowable,
)

INK = HexColor("#1A1A1A")
BUTTER = HexColor("#FFD859")
MINT = HexColor("#A8E6CF")
LAVENDER = HexColor("#DCD3FF")
PEACH = HexColor("#FFD3B6")
PAPER = HexColor("#F6F5F2")


def _diff_color(d):
    return {"Easy": MINT, "Medium": BUTTER, "Hard": PEACH}.get(d, LAVENDER)


def _esc(s):
    if s is None:
        return ""
    return (str(s)
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;"))


def render_questions_pdf(topic: str, level: str, qtype: str, questions: list) -> bytes:
    """Render an attractive PDF and return bytes."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=LETTER,
        leftMargin=0.7 * inch, rightMargin=0.7 * inch,
        topMargin=0.6 * inch, bottomMargin=0.6 * inch,
        title=f"{topic} — {qtype.title()} Mock", author="LearnArchitect by DikSoft",
    )

    styles = getSampleStyleSheet()
    overline = ParagraphStyle("overline", parent=styles["Normal"],
                              fontName="Helvetica-Bold", fontSize=8,
                              textColor=INK, leading=11, spaceAfter=2)
    h1 = ParagraphStyle("h1", parent=styles["Heading1"],
                        fontName="Helvetica-Bold", fontSize=26, leading=30,
                        textColor=INK, spaceAfter=4)
    h_q = ParagraphStyle("h_q", parent=styles["Heading3"],
                         fontName="Helvetica-Bold", fontSize=13, leading=17,
                         textColor=INK, spaceAfter=6)
    body = ParagraphStyle("body", parent=styles["BodyText"],
                          fontName="Helvetica", fontSize=10.5, leading=15,
                          textColor=INK, alignment=TA_LEFT, spaceAfter=4)
    label = ParagraphStyle("label", parent=styles["Normal"],
                           fontName="Helvetica-Bold", fontSize=8,
                           textColor=INK, spaceAfter=2)
    small = ParagraphStyle("small", parent=styles["Normal"],
                           fontName="Helvetica", fontSize=8.5,
                           textColor=HexColor("#444444"), leading=12)

    story = []

    # ---- Cover ----
    story.append(Paragraph("DIKSOFT · LEARNARCHITECT", overline))
    story.append(Spacer(1, 4))
    story.append(Paragraph(f"{_esc(topic)}", h1))
    story.append(Paragraph(
        f'<font color="#444444">{_esc(level)} level · {_esc(qtype.title())} mock</font>',
        ParagraphStyle("sub", parent=styles["Normal"], fontSize=12, leading=16,
                       textColor=HexColor("#444444"), spaceAfter=10),
    ))
    story.append(HRFlowable(width="100%", thickness=2, color=INK, spaceBefore=4, spaceAfter=18))

    summary_data = [
        ["Topic", _esc(topic)],
        ["Level", _esc(level)],
        ["Type",  _esc(qtype.title())],
        ["Total questions", str(len(questions))],
        ["Generated", datetime.now(timezone.utc).strftime("%b %d, %Y · %H:%M UTC")],
    ]
    t = Table(summary_data, colWidths=[1.6 * inch, 4.6 * inch])
    t.setStyle(TableStyle([
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (1, 0), (1, -1), "Helvetica"),
        ("FONTSIZE", (0, 0), (-1, -1), 9.5),
        ("TEXTCOLOR", (0, 0), (-1, -1), INK),
        ("BACKGROUND", (0, 0), (0, -1), PAPER),
        ("BOX", (0, 0), (-1, -1), 1.2, INK),
        ("INNERGRID", (0, 0), (-1, -1), 0.5, INK),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(t)
    story.append(Spacer(1, 18))
    story.append(Paragraph(
        "Practice these questions on your own first, then compare your responses to the model answers. "
        "Time recommended: 2 minutes per interview question, 3 minutes per exam question.",
        small,
    ))
    story.append(PageBreak())

    # ---- Questions ----
    for i, q in enumerate(questions):
        diff = q.get("difficulty", "Medium")
        category = q.get("category") or (f"{q.get('marks', '')} marks" if q.get("marks") is not None else "")

        # Q# + badges row
        badges = []
        badges.append((HexColor("#FFFFFF"), f"Q{i + 1}"))
        badges.append((_diff_color(diff), diff))
        if category:
            badges.append((LAVENDER, category))

        badge_para_style = ParagraphStyle(
            "badge", parent=styles["Normal"], fontSize=8, leading=10, textColor=INK,
        )
        badge_data = [[
            Paragraph(f'<b>{_esc(badge_label)}</b>', badge_para_style)
            for _, badge_label in badges
        ]]
        badge_table = Table(badge_data, colWidths=[0.7 * inch] * len(badges), hAlign="LEFT")
        bs = TableStyle([
            ("FONTNAME", (0, 0), (-1, -1), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 7.5),
            ("BOX", (0, 0), (-1, -1), 1, INK),
            ("INNERGRID", (0, 0), (-1, -1), 1, INK),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("ALIGN", (0, 0), (-1, -1), "CENTER"),
            ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ("RIGHTPADDING", (0, 0), (-1, -1), 4),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ])
        for col, (color_obj, _) in enumerate(badges):
            bs.add("BACKGROUND", (col, 0), (col, 0), color_obj)
        badge_table.setStyle(bs)

        block = [
            badge_table,
            Spacer(1, 8),
            Paragraph(_esc(q.get("q", "")), h_q),
            Spacer(1, 4),
            Paragraph("<b>MODEL ANSWER</b>", label),
            Paragraph(_esc(q.get("answer", "")), body),
        ]
        if q.get("tips"):
            block.append(Spacer(1, 4))
            block.append(Paragraph("<b>TIP</b>", label))
            block.append(Paragraph(_esc(q["tips"]), body))
        if q.get("rubric"):
            block.append(Spacer(1, 4))
            block.append(Paragraph("<b>RUBRIC</b>", label))
            block.append(Paragraph(_esc(q["rubric"]), body))
        block.append(Spacer(1, 4))
        block.append(HRFlowable(width="100%", thickness=0.6, color=HexColor("#999999"), spaceBefore=8, spaceAfter=14))

        story.append(KeepTogether(block))

    # ---- Footer page ----
    story.append(Spacer(1, 18))
    story.append(HRFlowable(width="100%", thickness=2, color=INK, spaceBefore=4, spaceAfter=10))
    story.append(Paragraph(
        "DikSoft™ · LearnArchitect v1.0.0 · Proprietary License · gomixings@gmail.com",
        small,
    ))

    doc.build(story)
    return buf.getvalue()


def render_full_path_pdf(path: dict) -> bytes:
    """Render the entire learning path (overview + modules + lessons + projects + solutions + mocks) as PDF."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=LETTER,
        leftMargin=0.7 * inch, rightMargin=0.7 * inch,
        topMargin=0.6 * inch, bottomMargin=0.6 * inch,
        title=f"{path.get('topic', 'Path')} — Full Learning Path",
        author="LearnArchitect by DikSoft",
    )
    styles = getSampleStyleSheet()
    overline = ParagraphStyle("ov", parent=styles["Normal"], fontName="Helvetica-Bold",
                              fontSize=8, textColor=INK, leading=11, spaceAfter=2)
    h1 = ParagraphStyle("h1", parent=styles["Heading1"], fontName="Helvetica-Bold",
                        fontSize=26, leading=30, textColor=INK, spaceAfter=4)
    h2 = ParagraphStyle("h2", parent=styles["Heading2"], fontName="Helvetica-Bold",
                        fontSize=18, leading=22, textColor=INK, spaceBefore=14, spaceAfter=8)
    h3 = ParagraphStyle("h3", parent=styles["Heading3"], fontName="Helvetica-Bold",
                        fontSize=13, leading=16, textColor=INK, spaceBefore=8, spaceAfter=4)
    body = ParagraphStyle("body", parent=styles["BodyText"], fontName="Helvetica",
                          fontSize=10.5, leading=15, textColor=INK, alignment=TA_LEFT, spaceAfter=4)
    label = ParagraphStyle("label", parent=styles["Normal"], fontName="Helvetica-Bold",
                           fontSize=8, textColor=INK, spaceAfter=2)
    small = ParagraphStyle("small", parent=styles["Normal"], fontName="Helvetica",
                           fontSize=8.5, textColor=HexColor("#444444"), leading=12)
    code_style = ParagraphStyle("code", parent=styles["Normal"], fontName="Courier",
                                fontSize=8.5, textColor=PAPER, backColor=INK,
                                leading=12, leftIndent=6, rightIndent=6, spaceBefore=4, spaceAfter=4)

    story = []
    content = path.get("content") or {}
    overview = content.get("overview") or {}
    modules = content.get("modules") or []
    projects = content.get("projects") or []
    resources = content.get("resources") or {}
    roadmap = content.get("roadmap") or []
    project_solutions = path.get("project_solutions") or {}
    interview_qs = path.get("interview_questions") or []
    exam_qs = path.get("exam_questions") or []

    # ---- Cover ----
    story.append(Paragraph("DIKSOFT · LEARNARCHITECT", overline))
    story.append(Spacer(1, 4))
    story.append(Paragraph(_esc(path.get("topic", "Learning Path")), h1))
    story.append(Paragraph(
        f'<font color="#444444">{_esc(path.get("level", ""))} level · Full path export</font>',
        ParagraphStyle("sub", parent=styles["Normal"], fontSize=12, leading=16,
                       textColor=HexColor("#444444"), spaceAfter=10),
    ))
    story.append(HRFlowable(width="100%", thickness=2, color=INK, spaceBefore=4, spaceAfter=18))

    if overview.get("what"):
        story.append(Paragraph("OVERVIEW", label))
        story.append(Paragraph(_esc(overview["what"]), body))
    if overview.get("why"):
        story.append(Paragraph("WHY IT MATTERS", label))
        story.append(Paragraph(_esc(overview["why"]), body))
    if overview.get("applications"):
        story.append(Paragraph("REAL-WORLD APPLICATIONS", label))
        for a in overview["applications"]:
            story.append(Paragraph(f"· {_esc(a)}", body))

    story.append(Spacer(1, 12))
    story.append(Paragraph(
        f"Generated {datetime.now(timezone.utc).strftime('%b %d, %Y · %H:%M UTC')}",
        small,
    ))
    story.append(PageBreak())

    # ---- Modules ----
    if modules:
        story.append(Paragraph("Learning Path", h1))
        story.append(HRFlowable(width="100%", thickness=1, color=INK, spaceBefore=4, spaceAfter=10))
        for mi, m in enumerate(modules):
            story.append(Paragraph(f"MODULE {mi + 1}", overline))
            story.append(Paragraph(_esc(m.get("title", "")), h2))
            if m.get("summary"):
                story.append(Paragraph(_esc(m["summary"]), body))
            for li, lsn in enumerate(m.get("lessons") or []):
                story.append(Paragraph(f"Lesson {li + 1}: {_esc(lsn.get('title', ''))}", h3))
                if lsn.get("explanation"):
                    story.append(Paragraph(_esc(lsn["explanation"]), body))
                if lsn.get("example"):
                    story.append(Paragraph(f"<i>Example:</i> {_esc(lsn['example'])}", body))
            if m.get("exercise"):
                story.append(Paragraph("EXERCISE", label))
                story.append(Paragraph(_esc(m["exercise"]), body))
            story.append(Spacer(1, 6))

    # ---- Projects + solutions ----
    if projects:
        story.append(PageBreak())
        story.append(Paragraph("Projects", h1))
        story.append(HRFlowable(width="100%", thickness=1, color=INK, spaceBefore=4, spaceAfter=10))
        for pi, proj in enumerate(projects):
            story.append(Paragraph(f"PROJECT {pi + 1}", overline))
            story.append(Paragraph(_esc(proj.get("title", "")), h2))
            if proj.get("description"):
                story.append(Paragraph(_esc(proj["description"]), body))
            if proj.get("features"):
                story.append(Paragraph("FEATURES", label))
                for f in proj["features"]:
                    story.append(Paragraph(f"· {_esc(f)}", body))
            if proj.get("tools"):
                story.append(Paragraph("TOOLS", label))
                story.append(Paragraph(", ".join(_esc(t) for t in proj["tools"]), body))
            if proj.get("steps"):
                story.append(Paragraph("BUILD STEPS", label))
                for si, s in enumerate(proj["steps"]):
                    story.append(Paragraph(f"{si + 1}. {_esc(s)}", body))

            # Cached solution
            sol = project_solutions.get(str(pi))
            if sol:
                story.append(Spacer(1, 6))
                story.append(Paragraph("SOLUTION GUIDE", label))
                if sol.get("overview"):
                    story.append(Paragraph(_esc(sol["overview"]), body))
                for ss_i, ss in enumerate(sol.get("steps") or []):
                    story.append(Paragraph(f"Step {ss_i + 1}: {_esc(ss.get('title', ''))}", h3))
                    if ss.get("explanation"):
                        story.append(Paragraph(_esc(ss["explanation"]), body))
                    if ss.get("code"):
                        story.append(Paragraph(_esc(ss["code"]).replace("\n", "<br/>"), code_style))
                    if ss.get("tip"):
                        story.append(Paragraph(f"<i>Tip: {_esc(ss['tip'])}</i>", body))
            story.append(Spacer(1, 10))

    # ---- Resources ----
    if any(resources.values() if isinstance(resources, dict) else []):
        story.append(PageBreak())
        story.append(Paragraph("Resources", h1))
        story.append(HRFlowable(width="100%", thickness=1, color=INK, spaceBefore=4, spaceAfter=10))
        sections = [
            ("Cheatsheet",          resources.get("cheatsheet")),
            ("Tools",               resources.get("tools")),
            ("Libraries",           resources.get("libraries")),
            ("Best practices",      resources.get("best_practices")),
            ("Mistakes to avoid",   resources.get("mistakes_to_avoid")),
        ]
        for title, items in sections:
            if not items:
                continue
            story.append(Paragraph(title.upper(), label))
            for it in items:
                story.append(Paragraph(f"· {_esc(it)}", body))
            story.append(Spacer(1, 4))

    # ---- Roadmap ----
    if roadmap:
        story.append(Spacer(1, 10))
        story.append(Paragraph("Roadmap to mastery", h2))
        for r in roadmap:
            story.append(Paragraph(_esc(r.get("stage", "")), h3))
            for g in r.get("goals") or []:
                story.append(Paragraph(f"· {_esc(g)}", body))

    # ---- Mocks ----
    def _mock_section(title, qs):
        story.append(PageBreak())
        story.append(Paragraph(title, h1))
        story.append(HRFlowable(width="100%", thickness=1, color=INK, spaceBefore=4, spaceAfter=10))
        for i, q in enumerate(qs):
            story.append(Paragraph(f"Q{i + 1}  ·  {_esc(q.get('difficulty', 'Medium'))}", overline))
            story.append(Paragraph(_esc(q.get("q", "")), h3))
            story.append(Paragraph("MODEL ANSWER", label))
            story.append(Paragraph(_esc(q.get("answer", "")), body))
            if q.get("tips"):
                story.append(Paragraph(f"<i>Tip: {_esc(q['tips'])}</i>", body))
            if q.get("rubric"):
                story.append(Paragraph(f"<i>Rubric: {_esc(q['rubric'])}</i>", body))
            story.append(Spacer(1, 6))

    if interview_qs:
        _mock_section("Interview Mock", interview_qs)
    if exam_qs:
        _mock_section("Exam Mock", exam_qs)

    # ---- Footer ----
    story.append(Spacer(1, 18))
    story.append(HRFlowable(width="100%", thickness=2, color=INK, spaceBefore=4, spaceAfter=10))
    story.append(Paragraph(
        "DikSoft™ · LearnArchitect v1.0.0 · Proprietary License · gomixings@gmail.com",
        small,
    ))

    doc.build(story)
    return buf.getvalue()
