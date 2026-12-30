#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Shared deterministic text sanitizer for NAsvetlo Wave-3 & NHIF pipelines.
"""
from __future__ import annotations

import re

# Trailing mandate / date suffixes attached with hyphens in KPK XML
_KPK_PERSON_SUFFIX_RE = re.compile(
    r"\s*[-–—]?\s*\b(?:до|от|считано)\b(?:\s+\d|\s*$).*",
    re.I,
)

# Repeated legal form at both start and end: e.g. Сдружение "Български Червен кръст" Сдружение
_DUP_LEGAL_FORM_RE = re.compile(
    r"^(Сдружение|Фондация|Кооперация)\s+(.+?)\s+\1$",
    re.I,
)

# Legal form suffix at end of string for balancing single opening quote
_TRAILING_LEGAL_FORM_RE = re.compile(
    r"\s+(ЕАД|АД|ЕООД|ООД|ДП|ОП|СД|КД|КДА|ЕТ|АДСИЦ|ДЗЗД)$",
    re.I,
)

# Latin-to-Cyrillic homoglyph normalization for Bulgarian hospital names
_LATIN_HOMOGLYPH_MAP = str.maketrans({
    "A": "А", "B": "В", "C": "С", "E": "Е", "H": "Н", "K": "К",
    "M": "М", "O": "О", "P": "Р", "T": "Т", "X": "Х",
    "a": "а", "c": "с", "e": "е", "o": "о", "p": "р", "x": "х",
})


def clean_person_raw_for_3name(raw: str) -> str:
    """Strip trailing mandate/date suffixes attached with hyphens in KPK XML."""
    s = re.sub(r"\s+", " ", str(raw or "").strip())
    if not s:
        return ""
    s = _KPK_PERSON_SUFFIX_RE.sub("", s).strip(" -–—.,;:")
    return s


def fix_hyphenated_title_3name(norm_key: str) -> str:
    """Title-case 3-part Cyrillic names, preserving capitalization after hyphens."""
    return " ".join(
        "-".join(p.capitalize() for p in w.split("-") if p)
        for w in str(norm_key or "").split()
    )


def normalize_cyrillic_homoglyphs(s: str) -> str:
    """Replace Latin homoglyphs (e.g. EООД -> ЕООД) inside Cyrillic tokens."""
    if not s or not re.search(r"[А-Яа-яЁё]", s):
        return s

    def _fix_tok(m: re.Match[str]) -> str:
        tok = m.group(0)
        if re.search(r"[А-Яа-яЁё]", tok) and re.search(r"[A-Za-z]", tok):
            return tok.translate(_LATIN_HOMOGLYPH_MAP)
        return tok

    return re.sub(r"[А-Яа-яЁёA-Za-z]+", _fix_tok, s)


def clean_bg_text_typos(s: str) -> str:
    """Fix known official register typos and mid-phrase truncations."""
    if not s:
        return ""
    out = str(s)
    out = re.sub(r"\bдетка\s+кухня\b", "детска кухня", out, flags=re.I)
    out = re.sub(
        r"Членовете на управителните органи на икономически обособените лица и структурни$",
        "Членовете на управителните органи на икономически обособените лица и структурни единици",
        out,
    )
    out = re.sub(r"\bФинсово\s+управление\b", "Финансово управление", out)
    out = re.sub(r"\bфинсово\s+управление\b", "финансово управление", out)
    out = re.sub(r"\bПредседател\s+ма\s+УС\b", "Председател на УС", out)
    out = re.sub(r"\bГлавен\s+апхитект\b", "Главен архитект", out)
    out = re.sub(r"\bглавен\s+апхитект\b", "главен архитект", out)
    out = re.sub(
        r"\bСевероцентрално\s+държавно\s+предприятие\b",
        "Северноцентрално държавно предприятие",
        out,
    )
    out = out.replace("ЛЛЕЧЕНИЕНИЕ", "ЛЕЧЕНИЕ")
    out = out.replace("АДМИТИСТРАЦИЯ", "АДМИНИСТРАЦИЯ")
    out = out.replace("Адмитистрация", "Администрация")
    out = out.replace("адмитистрация", "администрация")
    # Fix lowercase second part of hyphenated Cyrillic double surnames (e.g. Минчева-базотева -> Минчева-Базотева)
    out = re.sub(r"([А-ЯЁ][а-яё]{2,})-([а-яё])", lambda m: f"{m.group(1)}-{m.group(2).upper()}", out)
    return out


def _balance_quotes(s: str) -> str:
    """Normalize smart quotes, doubled single quotes, collapse doubled quotes, trim inner spaces, and ensure even quote count."""
    out = s
    out = out.replace("''", '"')
    for q in ("„", "“", "”", "«", "»"):
        out = out.replace(q, '"')
    while '""' in out:
        out = out.replace('""', '"')

    cnt = out.count('"')
    if cnt % 2 == 1:
        if cnt == 3:
            # e.g. МБАЛ "Св.Анна" - София" АД -> МБАЛ "Св.Анна - София" АД
            first = out.find('"')
            second = out.find('"', first + 1)
            if second != -1:
                out = out[:second] + out[second + 1:]
        elif cnt == 1:
            idx = out.find('"')
            # Handle mismatched closing single quote like "ВЕДАР' ООД -> "ВЕДАР" ООД
            m_sq = re.search(r"'(\s+(?:ЕАД|АД|ЕООД|ООД|ДП|ОП|СД|КД|КДА|ЕТ|АДСИЦ|ДЗЗД)\b|$)", out[idx + 1:], re.I)
            if m_sq:
                pos = idx + 1 + m_sq.start()
                out = out[:pos] + '"' + out[pos + 1:]
            else:
                # If opening quote precedes a trailing legal form, close it before the legal form
                m_lf = _TRAILING_LEGAL_FORM_RE.search(out)
                if m_lf and idx < m_lf.start() - 1 and (idx == 0 or out[idx - 1].isspace()):
                    out = out[:m_lf.start()] + '"' + out[m_lf.start():]
                else:
                    # Stray unmatched quote (e.g. УМБАЛ - проф. д-р Ст. Киркович" АД)
                    out = out[:idx] + out[idx + 1:]
        else:
            # Fallback for 5+ odd quotes: strip the last stray quote
            last = out.rfind('"')
            if last != -1:
                out = out[:last] + out[last + 1:]

    if out.count('"') % 2 == 0 and '"' in out:
        out = re.sub(r'"\s*([^"]+?)\s*"', r'"\1"', out)
    return re.sub(r"\s+", " ", out).strip()


def clean_entity_or_principal(s: str, is_principal: bool = False) -> str:
    """Clean entity or principal name: typos, trailing punctuation, dangling parens, quotes, duplicate legal forms."""
    if not s:
        return ""
    out = re.sub(r"\s+", " ", str(s).strip())
    out = normalize_cyrillic_homoglyphs(out)
    out = clean_bg_text_typos(out)
    # Strip trailing commas/semicolons
    out = re.sub(r"[,;]+\s*$", "", out).strip()
    # Strip dangling unclosed "(" or "[" at end
    out = re.sub(r"\s*[\(\[]\s*$", "", out).strip()
    # Balance quotes cleanly
    out = _balance_quotes(out)
    # Strip trailing commas/semicolons again if exposed after quote/paren cleanup
    out = re.sub(r"[,;]+\s*$", "", out).strip()
    # Deduplicate repeated legal form
    out = _DUP_LEGAL_FORM_RE.sub(r"\1 \2", out)
    if is_principal:
        out = out.strip(" ,;:-–—")
    return out
