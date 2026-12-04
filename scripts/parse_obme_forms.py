from __future__ import annotations

import json
import re
from pathlib import Path

SOURCES = {
    1: Path("/home/ubuntu/page_texts/docs.google.com_forms_d_e_1FAIpQLSfkk2D74Ys9JmRRQh6iRN9PGd2UfiCbYIEM8xXmqOJO93hKhg_viewform.md"),
    2: Path("/home/ubuntu/page_texts/docs.google.com_forms_d_e_1FAIpQLSfb0EJbXF1tmoeGo2EqMtsqZuOCiakM9ZsLvaKWFAxVk1v_IA_viewform.md"),
    3: Path("/home/ubuntu/page_texts/docs.google.com_forms_d_e_1FAIpQLSc0L_i5UvQlbL_MED-xvm5j9OjIsaM7JXxydcvumQa_sTuUPQ_viewform.md"),
}


def parse(path: Path, level: int) -> dict:
    text = path.read_text(encoding="utf-8")
    title_match = re.search(r"^# (.+)$", text, re.M)
    title = title_match.group(1).strip() if title_match else f"Nível {level}"
    matches = list(re.finditer(r"(?m)^Questão\s+(\d+)\s*:", text))
    questions = []
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        block = text[match.start():end]
        block = re.split(r"(?m)^- Anexe um arquivo", block, maxsplit=1)[0]
        req = re.search(r"(?m)^\*\s*$", block)
        if not req:
            continue
        local_match_end = match.end() - match.start()
        prompt = re.sub(r"\s+", " ", block[local_match_end:req.start()]).strip()
        rest = block[req.end():]
        options = []
        for line in rest.splitlines():
            item = line.strip()
            if not item or item in {"1 ponto", "*"}:
                continue
            options.append(item)
        # Public Forms provide no answer-key markers. Preserve all choices exactly as displayed.
        if prompt and options:
            questions.append({"number": int(match.group(1)), "prompt": prompt, "options": options})
    return {"level": level, "title": title, "questions": questions}


result = {"levels": [parse(source, level) for level, source in SOURCES.items()]}
for level in result["levels"]:
    if len(level["questions"]) != 20:
        raise SystemExit(f"Nível {level['level']}: esperava 20 questões; extraídas {len(level['questions'])}")
    if any(len(question["options"]) != 5 for question in level["questions"]):
        bad = [question["number"] for question in level["questions"] if len(question["options"]) != 5]
        raise SystemExit(f"Nível {level['level']}: alternativas incompletas nas questões {bad}")

out = Path("shared/obmeExams.json")
out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"Salvo {out}: " + ", ".join(f"Nível {level['level']} = {len(level['questions'])}" for level in result["levels"]))
