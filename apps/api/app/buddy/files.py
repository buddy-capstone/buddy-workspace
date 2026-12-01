"""Reads the spreadsheets an officer already has (file mode): CSV or .xlsx.

Only the standard library is used. Cell text is data: nothing in a file is
treated as an instruction, and unknown columns are ignored.
"""
from __future__ import annotations

import csv
import io
import re
import zipfile
from xml.etree import ElementTree

MAX_BYTES = 12 * 1024 * 1024
MAX_ROWS = 200_000
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
METRO_REGIONS = ("서울", "경기", "인천")

GRADE_COLUMNS = {
    "student_no": ("학번", "수험번호", "학생번호"), "name": ("성명", "이름"), "dept": ("학과", "모집단위", "학부"),
    "school_code": ("고교코드", "학교코드", "출신고교코드", "출신학교코드"), "school_name": ("고교명", "학교명", "출신고교", "출신학교"),
    "region": ("소재지", "지역", "시도", "학교소재지"), "hs_year": ("학년",), "hs_semester": ("학기",),
    "subject": ("과목", "과목명", "교과목"), "rank": ("등급", "석차등급"), "achievement": ("성취도",),
}
INFO_COLUMNS = {
    "student_no": ("학번",), "tuition": ("등록금", "등록금액"), "bound_aid": ("등록금성수혜", "기수혜", "등록금성수혜액"),
    "applied": ("국가장학금신청", "신청", "신청여부"), "bracket": ("소득구간", "지원구간", "학자금지원구간"),
}


class FileError(ValueError):
    pass


def clean(text: object) -> str:
    return re.sub(r"\s+", "", str(text or ""))


def read_table(name: str, data: bytes) -> list[list[str]]:
    if len(data) > MAX_BYTES:
        raise FileError("파일이 너무 큽니다. 12MB 이하로 나눠 올려 주세요.")
    if name.lower().endswith(".xlsx") or data[:2] == b"PK":
        rows = read_xlsx(data)
    else:
        text = None
        for encoding in ("utf-8-sig", "cp949"):
            try:
                text = data.decode(encoding)
                break
            except UnicodeDecodeError:
                continue
        if text is None:
            raise FileError("파일의 글자를 읽지 못했습니다. CSV(UTF-8) 또는 엑셀(.xlsx)로 저장해 주세요.")
        rows = [[cell.strip() for cell in row] for row in csv.reader(io.StringIO(text))]
    rows = [row for row in rows if any(row)]
    if len(rows) > MAX_ROWS:
        raise FileError(f"행이 너무 많습니다. {MAX_ROWS:,}행 이하로 나눠 올려 주세요.")
    return rows


def read_xlsx(data: bytes) -> list[list[str]]:
    """First worksheet of an .xlsx workbook as text cells."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as book:
            names = book.namelist()
            shared: list[str] = []
            if "xl/sharedStrings.xml" in names:
                for item in ElementTree.fromstring(book.read("xl/sharedStrings.xml")).findall("m:si", NS):
                    shared.append("".join(node.text or "" for node in item.iter(f"{{{NS['m']}}}t")))
            sheet = next((name for name in sorted(names) if name.startswith("xl/worksheets/sheet")), None)
            if sheet is None:
                raise FileError("엑셀 파일에 시트가 없습니다.")
            if book.getinfo(sheet).file_size > 80 * 1024 * 1024:
                raise FileError("시트가 너무 큽니다.")
            rows: list[list[str]] = []
            for row in ElementTree.fromstring(book.read(sheet)).iter(f"{{{NS['m']}}}row"):
                cells: list[str] = []
                for cell in row.findall("m:c", NS):
                    letters = re.match(r"[A-Z]+", cell.get("r", ""))
                    index = len(cells)
                    if letters:
                        index = 0
                        for letter in letters.group():
                            index = index * 26 + ord(letter) - 64
                        index -= 1
                    value = cell.find("m:v", NS)
                    inline = cell.find("m:is", NS)
                    text = ""
                    if cell.get("t") == "s" and value is not None and value.text is not None:
                        text = shared[int(value.text)]
                    elif inline is not None:
                        text = "".join(node.text or "" for node in inline.iter(f"{{{NS['m']}}}t"))
                    elif value is not None and value.text is not None:
                        text = value.text[:-2] if re.fullmatch(r"-?\d+\.0", value.text) else value.text
                    cells += [""] * (index - len(cells) + 1)
                    cells[index] = text.strip()
                rows.append(cells)
            return rows
    except (zipfile.BadZipFile, ElementTree.ParseError, KeyError, IndexError, ValueError) as exc:
        raise FileError("엑셀 파일을 읽지 못했습니다. .xlsx 형식인지 확인해 주세요.") from exc


def locate(rows: list[list[str]], aliases: dict[str, tuple[str, ...]]) -> tuple[int, dict[str, int], list[str]]:
    """Finds the header row (it may sit under a title line) and maps known column names."""
    for index, row in enumerate(rows[:15]):
        names = [clean(cell) for cell in row]
        if any(alias in names for alias in aliases["student_no"]):
            mapping = {key: names.index(alias) for key, options in aliases.items() for alias in options if alias in names}
            return index, mapping, row
    raise FileError("첫 줄에서 '학번' 열을 찾지 못했습니다. 열 이름을 확인해 주세요.")


def parse_grades(name: str, data: bytes, exclude_codes: set[str]) -> dict:
    """Grade records: one row per subject, or one row per student with a column per subject."""
    rows = read_table(name, data)
    header_at, columns, header = locate(rows, GRADE_COLUMNS)
    body = rows[header_at + 1:]
    cell = lambda row, key: row[columns[key]].strip() if key in columns and columns[key] < len(row) else ""
    students: dict[str, dict] = {}
    grades: list[tuple[str, int | None]] = []
    wide = "rank" not in columns
    subject_columns = [index for index in range(len(header)) if index not in columns.values() and clean(header[index])] if wide else []
    if wide and len(subject_columns) < 3:
        raise FileError("'등급' 열이 없고 과목별 열도 찾지 못했습니다. 과목당 한 행 또는 학생당 한 행 형식이어야 합니다.")
    for row in body:
        number = clean(cell(row, "student_no"))
        if not number:
            continue
        region, code = cell(row, "region"), cell(row, "school_code")
        if number not in students:
            metro = None
            if region:
                metro = region.startswith(METRO_REGIONS)
            if code and code in exclude_codes:
                metro = True
            elif code and exclude_codes and metro is None:
                metro = False
            students[number] = {"student_no": number, "name": cell(row, "name"), "dept": cell(row, "dept"), "school_code": code,
                                "school_name": cell(row, "school_name"), "region": region, "is_metro": metro}
        values = [row[index].strip() if index < len(row) else "" for index in subject_columns] if wide else [cell(row, "rank")]
        for value in values:
            if wide and not value:
                continue
            grades.append((number, int(value) if re.fullmatch(r"[1-9]", value) else None))
    if not students:
        raise FileError("학번이 있는 행을 찾지 못했습니다.")
    labels = {"student_no": "학번", "name": "성명", "dept": "학과", "school_code": "고교코드", "school_name": "고교명",
              "region": "소재지", "hs_year": "학년", "hs_semester": "학기", "subject": "과목", "rank": "등급", "achievement": "성취도"}
    return {"students": list(students.values()), "grades": grades, "layout": "학생당 한 행" if wide else "과목당 한 행",
            "columns": [{"field": labels[key], "header": header[index]} for key, index in sorted(columns.items(), key=lambda item: item[1])],
            "rows": len(body)}


def parse_info(name: str, data: bytes) -> dict[str, dict]:
    """Tuition, tuition-type aid, national aid application and income bracket per student."""
    rows = read_table(name, data)
    header_at, columns, _ = locate(rows, INFO_COLUMNS)
    cell = lambda row, key: row[columns[key]].strip() if key in columns and columns[key] < len(row) else ""
    money = lambda text: int(re.sub(r"[,원\s]", "", text)) if re.fullmatch(r"[\d,]+원?", text.replace(" ", "")) else None
    result: dict[str, dict] = {}
    for row in rows[header_at + 1:]:
        number = clean(cell(row, "student_no"))
        if not number:
            continue
        applied_text, bracket_text = clean(cell(row, "applied")), clean(cell(row, "bracket"))
        applied = None if "applied" not in columns else int(applied_text in ("Y", "y", "1", "신청", "O", "o", "예"))
        digits = re.search(r"\d+", bracket_text)
        bracket = 0 if bracket_text.startswith(("기초", "차상위")) else int(digits.group()) if digits else None
        if applied is None and bracket is not None:
            applied = 1
        result[number] = {"tuition": money(cell(row, "tuition")), "bound_aid": money(cell(row, "bound_aid")) or 0,
                          "applied": applied, "bracket": bracket if applied else None}
    return result
