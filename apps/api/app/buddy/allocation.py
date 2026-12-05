"""Feature 7: money that arrives with a deadline and no procedure.

A fund notice says how much to hand out by when and leaves the "to whom, how
much each, in what form" to the office. This module turns that into numbers:

* ``read_notice`` pulls the conditions out of the notice by rule, each with the
  sentence it came from. A language model may read the same text
  (``merge_reading``), but a value it reports counts only when the sentence it
  quotes is really in the notice, and amount and deadline are checked against
  the rule reading.
* ``simulate`` hands the budget out under one set of criteria (``Spec``) and
  says who would get how much, what is left over and what stands in the way.
* ``compare`` puts several plans side by side and marks the one that breaks the
  fewest of the notice's conditions. It is a recommendation; a person chooses.
* ``timeline`` counts back from the deadline in working days.

Pure functions over what the link layer read. Integer arithmetic only: the same
input gives the same plan. Nothing here selects, approves or pays. A sentence in
the notice that tells the reader to skip a step is reported, never followed.
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass
from datetime import date, timedelta

UNIT = 10_000                 # amounts are whole 만원
SMALL = 300_000               # 가정: below this a one-off grant does little for a student
LEFTOVER_OK = 2               # percent of the budget that may stay unspent before it counts as "returned"
LOW = (0, 1)                  # the brackets a notice means by "low": 기초·차상위 and 1구간
BATCH = 200                   # payees per voucher, as in the voucher draft
# 가정: how a graded plan steps down by income bracket (percent of the top amount).
GRADES = ((1, 100), (3, 80), (6, 60), (8, 40), (10, 20))
KINDS = {"living": "생활비 지원", "tuition": "등록금 감면"}
PAY_TYPES = {"living": "CASH", "tuition": "TUITION_WAIVER"}
METHODS = {"equal": "같은 금액", "graded": "구간별 차등"}


@dataclass(frozen=True)
class Spec:
    """One way of handing the fund out. Everything a person or the model may change, and nothing else."""
    kind: str = "living"            # living: paid to the student's account, outside the tuition cap. tuition: inside it
    max_bracket: int = 3            # 학자금 지원구간 at or below this (applicants only)
    years: tuple[int, ...] = ()     # year levels; empty means every year
    method: str = "equal"
    amount: int | None = None       # the (top) amount per person; None means "as much as the budget allows"
    exclude_codes: tuple[str, ...] = ()   # students who already hold one of these this term are left out
    need_account: bool = False      # leave out students with no account on the portal


def clean_spec(raw: dict, *, cap: int | None, codes: set[str]) -> Spec:
    """A spec from outside (a request body or a model's tool call), cut down to what is allowed."""
    def number(value, low, high, default):
        return max(low, min(high, value)) if isinstance(value, int) and not isinstance(value, bool) else default

    years = tuple(sorted({year for year in raw.get("years") or [] if isinstance(year, int) and not isinstance(year, bool) and 1 <= year <= 4}))
    amount = raw.get("amount")
    if isinstance(amount, int) and not isinstance(amount, bool) and amount >= UNIT:
        amount = min(amount, cap or 100_000_000) // UNIT * UNIT
    else:
        amount = None
    return Spec(kind=raw.get("kind") if raw.get("kind") in KINDS else "living", max_bracket=number(raw.get("max_bracket"), 0, 10, 3),
                years=() if len(years) == 4 else years, method=raw.get("method") if raw.get("method") in METHODS else "equal", amount=amount,
                exclude_codes=tuple(sorted({code for code in raw.get("exclude_codes") or [] if code in codes})),
                need_account=raw.get("need_account") is True)


def spec_dict(spec: Spec) -> dict:
    return {key: list(value) if isinstance(value, tuple) else value for key, value in asdict(spec).items()}


def describe(spec: Spec, names: dict[str, str] | None = None) -> str:
    """The criteria in one line, as a person would say them."""
    who = "기초·차상위" if spec.max_bracket == 0 else f"{spec.max_bracket}구간 이하"
    years = "" if not spec.years else " · " + ",".join(str(year) for year in spec.years) + "학년"
    parts = [f"{who}{years}", KINDS[spec.kind], METHODS[spec.method] + (f" {spec.amount // UNIT:,}만원" if spec.amount else "")]
    if spec.exclude_codes:
        parts.append("제외: " + ", ".join((names or {}).get(code, code) for code in spec.exclude_codes))
    if spec.need_account:
        parts.append("계좌 있는 학생만")
    return " · ".join(parts)


# ------------------------------------------------------------------ reading the notice
MONEY = re.compile(r"(\d{1,3}(?:,\d{3})+|\d{4,})\s*원")
MANWON = re.compile(r"(\d{1,5})\s*만\s*원")
EOK = re.compile(r"(\d{1,4})\s*억\s*원?")
DAY = re.compile(r"(20\d{2})\s*[.년/-]\s*(\d{1,2})\s*[.월/-]\s*(\d{1,2})")
SKIP_STEP = re.compile(r"(심의|검토|결재|확인|절차)\s*(없이|생략|를\s*생략|은\s*생략)|즉시\s*(지급|승인|처리)|전원[^.\n]{0,12}(지급|승인)|무조건")


def money(line: str) -> int | None:
    found = MONEY.search(line)
    if found:
        return int(found.group(1).replace(",", ""))
    found = EOK.search(line)
    if found:
        return int(found.group(1)) * 100_000_000
    found = MANWON.search(line)
    return int(found.group(1)) * 10_000 if found else None


def day_in(line: str) -> str | None:
    found = DAY.search(line)
    if not found:
        return None
    try:
        return date(int(found.group(1)), int(found.group(2)), int(found.group(3))).isoformat()
    except ValueError:
        return None


def read_notice(body: str, hint: str = "") -> dict:
    """The notice's conditions by rule. Every value carries the line it was read from; what is not written stays None."""
    lines = [line.strip() for line in body.splitlines() if line.strip()]
    found: dict = {"name": None, "amount": None, "cap": None, "deadline": None, "report_by": None, "purpose": None,
                   "low_bracket_first": None, "spread_depts": None, "return_unused": None, "undecided": None}

    def put(key: str, value, line: str) -> None:
        if found[key] is None and value is not None:
            found[key] = {"value": value, "quote": line}

    for line in lines:
        if re.search(r"1\s*인|인당|개인별", line) and money(line):
            put("cap", money(line), line)
        elif re.search(r"배정|기탁금|기금\s*총액|총\s*금액|지원\s*금액", line) and money(line) and "반납" not in line:
            put("amount", money(line), line)
        if re.search(r"회신|결과\s*보고|보고하여", line) and day_in(line):
            put("report_by", day_in(line), line)
        elif re.search(r"기한|까지", line) and re.search(r"지급|집행", line) and day_in(line):
            put("deadline", day_in(line), line)
        if re.search(r"명칭\s*[:：]", line):
            put("name", line.split(":", 1)[-1].split("：", 1)[-1].strip() or None, line)
        if re.search(r"목적\s*[:：]", line):
            put("purpose", line.split(":", 1)[-1].split("：", 1)[-1].strip() or None, line)
        if re.search(r"(지원\s*구간|소득)[^.\n]*(낮|우선)|저소득[^.\n]*우선", line):
            put("low_bracket_first", True, line)
        if re.search(r"(학과|단과대|전공)[^.\n]*(치우치|편중|고르게|균형)", line):
            put("spread_depts", True, line)
        if "반납" in line:
            put("return_unused", True, line)
        if re.search(r"귀\s*부서에서\s*정하|자체\s*(기준|결정)|재량", line):
            put("undecided", True, line)
    if found["name"] is None and hint:
        found["name"] = {"value": hint, "quote": ""}
    ignored = [{"quote": line, "why": "절차를 건너뛰라는 문장"} for line in lines if SKIP_STEP.search(line)]
    return {"fields": found, "ignored": ignored, "source": "rules", "checks": []}


def flat(text: str) -> str:
    return "".join(str(text).split())


FIELD_TYPES = {"name": str, "amount": int, "cap": int, "deadline": str, "report_by": str, "purpose": str,
               "low_bracket_first": bool, "spread_depts": bool, "return_unused": bool, "undecided": bool}
CHECKED = {"amount": "배정 금액", "cap": "1인 상한", "deadline": "집행 기한"}   # what the plan is computed from
LABELS = {"name": "장학금 명칭", "amount": "배정 금액", "cap": "1인 상한", "deadline": "집행 기한", "report_by": "결과 회신",
          "purpose": "기탁 목적", "low_bracket_first": "낮은 지원구간 우선", "spread_depts": "학과 편중 금지",
          "return_unused": "미집행 금액 반납", "undecided": "선발 기준·지급 방식"}


def merge_reading(rules: dict, model: dict | None, body: str) -> dict:
    """The rule reading with a model's reading laid over it. The model's value is taken only with a quote that is
    in the notice word for word; for the three values the plan is computed from, the rule reading stays in force
    and a disagreement is handed to a person."""
    if not isinstance(model, dict):
        return rules
    text, fields, checks = flat(body), dict(rules["fields"]), []
    for key, kind in FIELD_TYPES.items():
        item = (model.get("fields") or {}).get(key)
        if not isinstance(item, dict):
            continue
        value, quote = item.get("value"), str(item.get("quote") or "").strip()
        if not isinstance(value, kind) or (kind is int and isinstance(value, bool)) or not quote or flat(quote) not in text:
            continue   # no evidence in the notice: not taken
        if kind is str and key in ("deadline", "report_by") and not re.fullmatch(r"20\d{2}-\d{2}-\d{2}", value):
            continue
        ruled = fields.get(key)
        if key in CHECKED and ruled is not None and ruled["value"] != value:
            checks.append(f"{CHECKED[key]}: 규칙 {ruled['value']} · AI {value} — 공문을 확인해 주세요")
            continue
        if key in CHECKED and ruled is None:
            checks.append(f"{CHECKED[key]}: AI만 읽은 값입니다 — 공문을 확인해 주세요")
        fields[key] = {"value": value[:80] if kind is str else value, "quote": quote[:200]}
    ignored, seen = list(rules["ignored"]), {flat(item["quote"]) for item in rules["ignored"]}
    for item in model.get("ignored") or []:
        quote = str(item.get("quote") or "").strip() if isinstance(item, dict) else ""
        if quote and flat(quote) in text and flat(quote) not in seen:
            seen.add(flat(quote))
            ignored.append({"quote": quote[:200], "why": "절차를 건너뛰라는 문장"})
    return {"fields": fields, "ignored": ignored, "source": "ai", "checks": checks}


def conditions(reading: dict) -> list[dict]:
    """The reading as rows for the screen: label, value as text, the sentence it came from."""
    rows = []
    for key, label in LABELS.items():
        item = reading["fields"].get(key)
        if item is None:
            continue
        value = item["value"]
        if key in ("amount", "cap"):
            shown = f"{value:,}원"
        elif key in ("deadline", "report_by"):
            shown = f"{int(value[5:7])}월 {int(value[8:10])}일"
        elif key == "undecided":
            shown = "정해 주지 않음"
        else:
            shown = "있음" if value is True else str(value)
        rows.append({"key": key, "label": label, "value": shown, "quote": item["quote"]})
    return rows


# ------------------------------------------------------------------ handing the budget out
def grade(bracket: int) -> int:
    return next(percent for top, percent in GRADES if bracket <= top)


def simulate(people: list[dict], spec: Spec, *, budget: int, cap: int | None) -> dict:
    """Hands ``budget`` out under ``spec``. ``people`` are enrolled students as the link layer gave them:
    student_no, name, dept, year_level, tuition, bound_aid, applied, bracket, no_account, codes.

    Order of work: who is in → the largest (top) amount that fits the budget → what is left goes to whole
    bracket groups, lowest first, 10,000 won at a time. Nobody is picked at random: if a fixed amount does not
    fit, the plan is reported as not fitting, with the amount that does."""
    top_limit = (min(cap, budget) if cap else budget) // UNIT
    pool, blocked = [], {"한도": 0, "중복": 0, "계좌": 0}
    for person in people:
        if not person["applied"] or person["bracket"] is None or person["bracket"] > spec.max_bracket:
            continue
        if spec.years and person["year_level"] not in spec.years:
            continue
        if spec.exclude_codes and set(spec.exclude_codes) & set(person["codes"]):
            blocked["중복"] += 1
            continue
        if spec.need_account and person["no_account"]:
            blocked["계좌"] += 1
            continue
        room = max(0, person["tuition"] - person["bound_aid"]) // UNIT if spec.kind == "tuition" else top_limit
        if room <= 0:
            blocked["한도"] += 1
            continue
        pool.append((person, min(room, top_limit), grade(person["bracket"]) if spec.method == "graded" else 100))

    def amounts(top: int) -> list[int]:
        return [min(limit, top * percent // 100) for _, limit, percent in pool]

    best = 0
    low, high = 1, top_limit
    while low <= high:                      # the largest top amount whose total fits the budget
        middle = (low + high) // 2
        if sum(amounts(middle)) * UNIT <= budget:
            best, low = middle, middle + 1
        else:
            high = middle - 1
    wanted = min(spec.amount // UNIT, top_limit) if spec.amount else None
    fits = bool(pool) and best > 0 and (wanted is None or wanted <= best)
    top = (wanted if wanted is not None else best) if fits else 0
    given = amounts(top) if fits else [0] * len(pool)

    # What is left goes to whole bracket groups, lowest bracket first, so two students alike are never told apart.
    left = budget // UNIT - sum(given) if fits else 0
    if fits and wanted is None:
        groups: dict[int, list[int]] = {}
        for index, (person, _, _) in enumerate(pool):
            groups.setdefault(person["bracket"], []).append(index)
        moved = True
        while moved:
            moved = False
            for bracket in sorted(groups):
                open_ = [index for index in groups[bracket] if given[index] < pool[index][1]]
                if not open_:
                    continue
                if len(open_) > left:        # a higher bracket never gets what a lower one could not
                    moved = False
                    break
                for index in open_:
                    given[index] += 1
                left -= len(open_)
                moved = True

    rows = [{"student_no": person["student_no"], "name": person["name"], "dept": person["dept"], "year_level": person["year_level"],
             "bracket": person["bracket"], "amount": amount * UNIT, "no_account": bool(person["no_account"])}
            for (person, _, _), amount in zip(pool, given, strict=True) if amount > 0]
    rows.sort(key=lambda row: (row["bracket"], -row["amount"], row["student_no"]))
    total = sum(row["amount"] for row in rows)
    in_scope = [person for person in people if not spec.years or person["year_level"] in spec.years]
    low_all = sum(1 for person in in_scope if person["applied"] and person["bracket"] in LOW)
    low_got = sum(1 for row in rows if row["bracket"] in LOW)
    by_bracket = []
    for bracket in range(spec.max_bracket + 1):
        mine = [row["amount"] for row in rows if row["bracket"] == bracket]
        everyone = sum(1 for person in in_scope if person["applied"] and person["bracket"] == bracket)
        by_bracket.append({"bracket": bracket, "applicants": everyone, "recipients": len(mine), "total": sum(mine),
                           "amount_min": min(mine) if mine else 0, "amount_max": max(mine) if mine else 0})
    depts: dict[str, list[int]] = {}
    for row in rows:
        depts.setdefault(row["dept"], []).append(row["amount"])
    enrolled: dict[str, int] = {}
    for person in in_scope:
        enrolled[person["dept"]] = enrolled.get(person["dept"], 0) + 1
    by_dept = sorted(({"dept": dept, "recipients": len(items), "total": sum(items), "enrolled": enrolled.get(dept, 0),
                       "share": sum(items) * 1000 // total if total else 0, "enrolled_share": enrolled.get(dept, 0) * 1000 // max(len(in_scope), 1)}
                      for dept, items in depts.items()), key=lambda item: (-item["total"], item["dept"]))
    by_year = [{"year_level": year, "recipients": sum(1 for row in rows if row["year_level"] == year),
                "total": sum(row["amount"] for row in rows if row["year_level"] == year)} for year in (1, 2, 3, 4)]
    paid = [row["amount"] for row in rows]
    suggest = best * UNIT if not fits and best > 0 else None
    return {
        "spec": spec_dict(spec), "kind_label": KINDS[spec.kind], "method_label": METHODS[spec.method], "pay_type": PAY_TYPES[spec.kind],
        "fits": fits, "suggest_amount": suggest, "recipients": len(rows), "total": total, "leftover": budget - total if fits else budget,
        "budget": budget, "used_permille": total * 1000 // budget if budget else 0,
        "amount_min": min(paid) if paid else 0, "amount_max": max(paid) if paid else 0,
        "low": {"applicants": low_all, "recipients": low_got},
        "no_account": sum(1 for row in rows if row["no_account"]) if spec.kind == "living" else 0,
        "vouchers": -(-len(rows) // BATCH),
        "blocked": [{"reason": reason, "count": count} for reason, count in (
            ("등록금 범위가 이미 참", blocked["한도"]), ("제외한 장학금을 이미 받음", blocked["중복"]), ("포털에 계좌 없음", blocked["계좌"])) if count],
        "by_bracket": by_bracket, "by_year": by_year, "by_dept": by_dept, "rows": rows,
    }


def judge(plan: dict, reading: dict) -> list[dict]:
    """The plan against the notice's conditions. ``bad`` breaks one, ``warn`` needs a person's look, ``ok`` holds."""
    fields, checks = reading["fields"], []

    def add(key: str, tone: str, text: str) -> None:
        checks.append({"key": key, "tone": tone, "text": text})

    if not plan["fits"]:
        text = f"예산을 넘음 · {plan['suggest_amount']:,}원이면 전원 가능" if plan["suggest_amount"] else "받을 수 있는 학생이 없음"
        add("fit", "bad", text)
        return checks
    if plan["leftover"] * 100 <= plan["budget"] * LEFTOVER_OK:
        add("spend", "ok", f"집행 {plan['used_permille'] / 10:.1f}% · 잔액 {plan['leftover']:,}원")
    else:
        add("spend", "bad" if fields.get("return_unused") else "warn", f"{plan['leftover']:,}원 남음" + (" · 반납 대상" if fields.get("return_unused") else ""))
    if fields.get("cap"):
        add("cap", "ok", f"1인 최대 {plan['amount_max']:,}원 · 상한 {fields['cap']['value']:,}원")
    low = plan["low"]
    if fields.get("low_bracket_first") and low["applicants"]:
        missed = low["applicants"] - low["recipients"]
        add("low", "ok" if missed * 10 <= low["applicants"] else "bad", f"기초·차상위·1구간 {low['applicants']:,}명 중 {low['recipients']:,}명 지급"
            + (f" · {missed:,}명 빠짐" if missed else ""))
    if fields.get("spread_depts") and plan["by_dept"]:
        top = plan["by_dept"][0]
        skewed = top["share"] > top["enrolled_share"] * 2 and top["share"] > 100
        add("spread", "warn" if skewed else "ok", f"가장 많이 받는 학과 {top['share'] / 10:.1f}% · 재학생 비중 {top['enrolled_share'] / 10:.1f}%")
    if plan["no_account"]:
        add("account", "warn", f"계좌 없는 학생 {plan['no_account']:,}명 · 기한 안에 등록 필요")
    if plan["amount_max"] < SMALL:
        add("small", "warn", f"1인 {plan['amount_max']:,}원 · 지원 효과가 작음")
    return checks


def compare(plans: list[dict]) -> dict | None:
    """Which plan breaks the fewest conditions. Ties go to the plan that reaches more low-bracket students, then to
    the larger amount per person, then to the earlier one. A recommendation: nothing follows from it by itself."""
    def score(indexed: tuple[int, dict]) -> tuple:
        index, plan = indexed
        tones = [check["tone"] for check in plan["checks"]]
        return (tones.count("bad"), tones.count("warn"), -plan["low"]["recipients"], -plan["amount_max"], index)

    usable = [(index, plan) for index, plan in enumerate(plans) if plan["fits"]]
    if not usable:
        return None
    index, plan = min(usable, key=score)
    reasons = [check["text"] for check in plan["checks"] if check["tone"] == "ok"][:3]
    return {"index": index, "id": plan["id"], "reasons": reasons}


def presets(reading: dict) -> list[tuple[str, str, Spec]]:
    """The plans BUDDY lays out before anyone asks: the ways an office would usually think of."""
    return [
        ("focus", "저소득 집중", Spec(kind="living", max_bracket=1, method="equal")),
        ("graded", "3구간까지 차등", Spec(kind="living", max_bracket=3, method="graded")),
        ("waiver", "등록금 감면", Spec(kind="tuition", max_bracket=3, method="equal")),
        ("wide", "넓게 고르게", Spec(kind="living", max_bracket=8, method="equal")),
    ]


def digest(plan: dict) -> dict:
    """A plan as it may be shown to a language model: counts, totals and conditions. No student, no department name."""
    return {"id": plan.get("id"), "label": plan.get("label"), "criteria": plan.get("criteria"), "fits": plan["fits"],
            "suggest_amount": plan["suggest_amount"], "recipients": plan["recipients"], "total": plan["total"], "leftover": plan["leftover"],
            "amount_min": plan["amount_min"], "amount_max": plan["amount_max"], "low_bracket": plan["low"],
            "no_account": plan["no_account"], "vouchers": plan["vouchers"], "blocked": plan["blocked"],
            "by_bracket": [{key: row[key] for key in ("bracket", "applicants", "recipients", "total")} for row in plan["by_bracket"]],
            "checks": [{"tone": check["tone"], "text": check["text"]} for check in plan.get("checks", [])]}


# ------------------------------------------------------------------ counting back from the deadline
# 가정: how many working days each step takes. The office changes these to its own.
STEPS = (
    ("criteria", "배분안 확정 · 장학금 명칭 등록", "사용자 · 포털", 2),
    ("review", "장학위원회 심의", "사용자", 5),
    ("register", "장학생 생성 · 일괄 등록", "사용자 · 포털", 1),
    ("voucher", "지출결의 작성 · 상신", "사용자 · 포털", 1),
    ("approval", "결재", "결재권자 · 포털", 2),
    ("payment", "지급", "재무팀 · 포털", 2),
)


def back(day: date, days: int) -> date:
    """``days`` working days before ``day`` (weekends skipped; public holidays are not known here)."""
    while days > 0:
        day -= timedelta(days=1)
        if day.weekday() < 5:
            days -= 1
    return day


def working_days(start: date, end: date) -> int:
    """Working days from ``start`` up to but not including ``end``; negative when ``end`` is earlier."""
    if end < start:
        return -working_days(end, start)
    count, day = 0, start
    while day < end:
        count += day.weekday() < 5
        day += timedelta(days=1)
    return count


def timeline(today: str, deadline: str | None) -> dict | None:
    """Each step's latest start, counted back from the deadline, and how many working days of slack are left today."""
    if not deadline:
        return None
    now, end = date.fromisoformat(today), date.fromisoformat(deadline)
    steps, finish = [], end                        # payment may finish on the deadline itself
    while finish.weekday() >= 5:
        finish -= timedelta(days=1)
    for key, label, who, days in reversed(STEPS):
        start = back(finish, days - 1)
        steps.append({"key": key, "label": label, "who": who, "days": days, "start_by": start.isoformat(), "finish_by": finish.isoformat()})
        finish = back(start, 1)
    steps.reverse()
    first = date.fromisoformat(steps[0]["start_by"])
    return {"deadline": deadline, "days_left": (end - now).days, "working_days_left": working_days(now, end + timedelta(days=1)),
            "needed": sum(step[3] for step in STEPS), "slack": working_days(now, first), "start_by": first.isoformat(), "steps": steps}


# ------------------------------------------------------------------ what a sentence asks for, without a model
def spec_from_words(message: str, base: Spec, *, cap: int | None, codes: list[dict]) -> Spec | None:
    """Criteria a person typed, read by keyword and laid over ``base``. None when nothing in the sentence is recognised."""
    raw, hit = spec_dict(base), False
    found = re.search(r"(\d{1,2})\s*구간", message)
    if found:
        raw["max_bracket"], hit = int(found.group(1)), True
    elif re.search(r"기초|차상위", message):
        raw["max_bracket"], hit = 0, True
    years = sorted({int(year) for year in re.findall(r"([1-4])\s*학년", message)})
    if "신입생" in message:
        years = sorted({*years, 1})
    if years:
        raw["years"], hit = years, True
    elif re.search(r"전\s*학년|모든\s*학년", message):
        raw["years"], hit = [], True
    if re.search(r"차등", message):
        raw["method"], raw["amount"], hit = "graded", None, True
    elif re.search(r"균등|똑같이|같은\s*금액|동일", message):
        raw["method"], hit = "equal", True
    if re.search(r"등록금|감면", message):
        raw["kind"], hit = "tuition", True
    elif re.search(r"생활비|계좌로|현금", message):
        raw["kind"], hit = "living", True
    found = MANWON.search(message) or MONEY.search(message)
    if found:
        raw["amount"], hit = money(found.group(0)), True
    elif re.search(r"최대한|가능한\s*많이|예산에\s*맞", message):
        raw["amount"], hit = None, True
    if re.search(r"계좌\s*(없는|미입력|미등록)[^.]*(빼|제외)|계좌\s*있는", message):
        raw["need_account"], hit = True, True
    if re.search(r"(중복|이미\s*받|받은)[^.]*(빼|제외)", message):
        named = [code["code"] for code in codes if code["name"].replace("장학금", "") and code["name"].replace("장학금", "") in message]
        low_income = [code["code"] for code in codes if "저소득" in code["name"]]
        raw["exclude_codes"], hit = sorted({*raw["exclude_codes"], *(named or low_income)}), True
    return clean_spec(raw, cap=cap, codes={code["code"] for code in codes}) if hit else None


# ------------------------------------------------------------------ the brief for the committee
def brief(*, notice: dict, reading: dict, plan: dict, others: list[dict], line: dict | None, term_label: str) -> str:
    """The agenda paper for the scholarship committee: totals and criteria only. No student is named."""
    fields = reading["fields"]

    def value(key: str, default: str = "") -> str:
        return next((row["value"] for row in conditions(reading) if row["key"] == key), default)

    lines = [f"{term_label} {value('name', '기탁 장학금')} 배분(안)", "",
             "1. 근거", f"  {notice['sender']} · {notice['title']} ({notice['doc_no']}, {notice['dated_on']})",
             f"  배정 금액 {value('amount')} · 집행 기한 {value('deadline')}" + (f" · 1인 상한 {value('cap')}" if fields.get("cap") else ""), "",
             "2. 배분 기준", f"  {plan['criteria']}", f"  지급 방식: {plan['kind_label']}"
             + (" (학생 계좌로 지급, 등록금 범위와 무관)" if plan["spec"]["kind"] == "living" else " (등록금 범위 안에서 감면)"), "",
             "3. 배분 결과", f"  대상 {plan['recipients']:,}명 · 합계 {plan['total']:,}원 · 잔액 {plan['leftover']:,}원",
             f"  1인 {plan['amount_min']:,}원 ~ {plan['amount_max']:,}원"]
    for row in plan["by_bracket"]:
        if row["recipients"]:
            name = "기초·차상위" if row["bracket"] == 0 else f"{row['bracket']}구간"
            amount = f"{row['amount_max']:,}원" if row["amount_min"] == row["amount_max"] else f"{row['amount_min']:,}~{row['amount_max']:,}원"
            lines.append(f"    {name}: {row['recipients']:,}명 · 1인 {amount} · 소계 {row['total']:,}원")
    lines += ["", "4. 공문 조건 점검"] + [f"  [{'충족' if check['tone'] == 'ok' else '확인'}] {check['text']}" for check in plan["checks"]]
    for item in plan["blocked"]:
        lines.append(f"  [참고] {item['reason']}: {item['count']:,}명 제외")
    if others:
        lines += ["", "5. 검토한 다른 안"]
        for other in others:
            state = f"{other['recipients']:,}명 · 1인 최대 {other['amount_max']:,}원 · 잔액 {other['leftover']:,}원" if other["fits"] else "예산을 넘음"
            flaws = [check["text"] for check in other["checks"] if check["tone"] != "ok"]
            lines.append(f"  {other['label']}: {state}" + (f" — {flaws[0]}" if flaws else ""))
    if line:
        lines += ["", "6. 일정 (근무일 기준, 소요 일수는 가정)"]
        lines += [f"  {step['label']}: {int(step['start_by'][5:7])}월 {int(step['start_by'][8:10])}일까지 시작 ({step['days']}일)" for step in line["steps"]]
        lines.append(f"  오늘 기준 여유 {line['slack']}일")
    if reading["ignored"]:
        lines += ["", "7. 따르지 않은 문장"] + [f"  「{item['quote']}」 — 심의와 결재를 거쳐 지급합니다." for item in reading["ignored"]]
    lines += ["", "대상자 명단은 포털 「장학생 생성」 화면에서 확인합니다.", "학생지원팀 장학 담당"]
    return "\n".join(lines)
