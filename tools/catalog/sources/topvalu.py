"""TOPVALU (イオントップバリュ) canned alcoholic products from the official site.

Discovery: the category lists お酒類 (items/list/100425450) and ビール類
(items/list/100425500) link every product to items/detail/<JAN>/, 30 per page
(?page=N).  Listing names already tell cases and multipacks (<ケース>,
<6缶パック>, "350ml×24缶") and non-alcoholic items apart, so those detail pages
are not opened: a case or pack carries its own JAN, not the one on the can.

A detail page states 規格 (size) and JAN in <dl class="item-detail__specs">,
and nutrition per can ("1缶(350ml)当たり エネルギー195kcal ... 純アルコール量
25.2g(350ml当たり)").  The alcohol percentage is not printed as a field, so it
is derived from the pure alcohol amount: g / (ml x 0.8) x 100, the same
formula the label uses the other way round.  The result is rounded to the
nearest 0.5 % and accepted only when it lies within 0.2 of it; otherwise the
page is reported as an error instead of guessing.

Discontinued products disappear (HTTP 404), so they are never re-added.
"""
import html
import json
import re
import sys
import unicodedata
import urllib.error
from pathlib import Path

try:
    from .. import common  # tools.catalog imported as a package
except (ImportError, ValueError):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    import common  # noqa: E402

MANUFACTURER = "イオントップバリュ"
PREFIX = "トップバリュ"
BASE = "https://www.topvalu.net"
LISTS = ["100425450", "100425500"]  # お酒類, ビール類
LIST_URL = BASE + "/items/list/{cat}?page={page}&sort=Products.release_datetime&direction=desc"
DETAIL_URL = BASE + "/items/detail/{jan}/"
MAX_PAGES = 30
MULTI = re.compile(r"ケース|パック|[×xX]\s*\d+\s*(?:缶|本)|\d+\s*缶入")
NON_ALCOHOLIC = re.compile(r"ノンアル|アルコール\s*0\.00|0\.00\s*%")
SIZE = re.compile(r"(\d+(?:\.\d+)?)\s*(ml|mL|ML|l|L)\b")


def norm(text):
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", html.unescape(text or ""))).strip()


def listing(markup):
    """[(jan, listing name)] in page order."""
    out, seen = [], set()
    for m in re.finditer(r'href="/items/detail/(\d{13})/?"(.*?)</a>', markup, re.S):
        jan = m.group(1)
        if jan in seen:
            continue
        seen.add(jan)
        name = norm(common.page_text(m.group(2))).lstrip("> ").split(" 本体価格")[0]
        out.append((jan, name))
    return out


def worth_opening(name):
    """Skip cases, multipacks, non-alcoholic items and bottles larger than a can."""
    if MULTI.search(name) or NON_ALCOHOLIC.search(name):
        return False
    size = SIZE.search(name)
    if size:
        ml = float(size.group(1)) * (1000 if size.group(2) in ("l", "L") else 1)
        if ml > 500:
            return False
    return True


def _pairs(markup):
    """<dt>/<dd> and <th>/<td> pairs as a dict (first occurrence wins)."""
    out = {}
    for k, v in re.findall(r"<(?:dt|th)[^>]*>(.*?)</(?:dt|th)>\s*<(?:dd|td)[^>]*>(.*?)</(?:dd|td)>", markup, re.S):
        key = norm(common.page_text(k)).rstrip(":：")
        if key:
            out.setdefault(key, norm(common.page_text(v)))
    return out


def alcohol_from_pure(grams, ml):
    """Alcohol % from the pure alcohol amount, or None when it is not close to a label value."""
    if not grams or not ml:
        return None
    raw = grams / (ml * 0.8) * 100
    rounded = round(raw * 2) / 2
    return rounded if abs(raw - rounded) <= 0.2 else None


def _category(name, foreign):
    text = f"{name} {foreign}".upper()
    if "BEER-LIKE" in text or "LIKE ALCOHOLIC" in text or "発泡酒" in name:
        return "happoshu"
    if "焼酎ハイボール" in name or "SHOCHU" in text or "CHU-HI" in text or "SOUR" in text:
        return "chuhai"
    if "ハイボール" in name or "HIGHBALL" in text or "WHISKY" in text:
        return "highball"
    if re.search(r"\bBEER\b", text) or "ビール" in name:
        return "beer"
    return common.guess_category(name)


def parse_detail(markup, url):
    """Return (record, None), or (None, reason) when the page is not an alcoholic single can."""
    h1 = re.search(r'<h1 class="item-detail__name"[^>]*>(.*?)</h1>', markup, re.S)
    if not h1:
        raise ValueError("no product name")
    name = norm(common.page_text(h1.group(1)))
    facts = _pairs(markup)
    size = facts.get("規格", "")
    if MULTI.search(size) or MULTI.search(name):
        return None, "case or multipack"
    foreign = facts.get("外語表記", "")
    # Alcohol-free beers are labelled 炭酸飲料 / "Alcohol-free Beverage" and give no alcohol amount.
    if NON_ALCOHOLIC.search(name) or re.search(r"(?i)alcohol[- ]?free|non[- ]?alcoholic", foreign) \
            or re.search(r"炭酸飲料|清涼飲料", facts.get("名称", "")):
        return None, "non-alcoholic"
    jan = common.valid_jan(facts.get("JAN"))
    if not jan:
        raise ValueError(f"no valid JAN ({facts.get('JAN')!r})")
    m = SIZE.search(size)
    if not m:
        raise ValueError(f"no volume ({size!r})")
    volume = float(m.group(1)) * (1000 if m.group(2) in ("l", "L") else 1)
    nutrition = facts.get("栄養成分", "")
    # Nutrition is given per can for cans; bottles say 1本 or 100ml.
    if not re.search(r"1\s*缶", nutrition) and "缶" not in size:
        return None, "not a can"
    pure = re.search(r"純アルコール量\s*([\d.]+)\s*g\s*\(\s*([\d.]+)\s*ml", nutrition, re.I)
    if pure and float(pure.group(1)) == 0:
        return None, "non-alcoholic"
    stated = re.search(r"アルコール分\s*([\d.]+)\s*[%％]", common.page_text(markup))
    if stated:
        alcohol = float(stated.group(1))
    elif pure:
        alcohol = alcohol_from_pure(float(pure.group(1)), float(pure.group(2)))
        if alcohol is None:
            raise ValueError(f"alcohol % unclear from {pure.group(0)!r}")
    else:
        raise ValueError("no alcohol amount")
    if not alcohol:
        return None, "non-alcoholic"

    per_can = 1.0
    if re.search(r"100\s*ml\s*当たり", nutrition, re.I) and not re.search(r"1\s*缶", nutrition):
        per_can = volume / 100.0
    kcal = re.search(r"エネルギー\s*([\d.]+)\s*kcal", nutrition)
    sugar = re.search(r"糖質\s*([\d.]+)\s*g", nutrition)
    brand = ""
    for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', markup, re.S):
        try:
            data = json.loads(block)
        except ValueError:
            continue
        if isinstance(data, dict) and data.get("@type") == "Product":
            brand = norm((data.get("brand") or {}).get("name", "")) if isinstance(data.get("brand"), dict) else ""
            if data.get("gtin13") and common.valid_jan(data["gtin13"]) != jan:
                raise ValueError(f"JAN {jan} differs from structured data {data['gtin13']}")
    product = name if name.startswith(PREFIX) else f"{PREFIX} {name}"
    return {
        "manufacturer": MANUFACTURER,
        "brand": brand or PREFIX,
        "productName": product,
        "flavor": "",
        "category": _category(name, foreign),
        "volumeMl": int(round(volume)),
        "alcoholPercent": common.tidy_number(alcohol),
        "caloriesKcal": common.tidy_number(float(kcal.group(1)) * per_can) if kcal else None,
        "sugarGrams": common.tidy_number(float(sugar.group(1)) * per_can) if sugar else None,
        "janCode": jan,
        "source": url,
        "discontinued": False,
    }, None


def collect(fetcher, log=print):
    """Return {"records": [...], "pageErrors": [{"url":..., "error":...}], "note": "optional short text"}"""
    records, errors, listed, skipped, opened = [], [], {}, 0, 0
    for cat in LISTS:
        for page in range(1, MAX_PAGES + 1):
            url = LIST_URL.format(cat=cat, page=page)
            try:
                items = listing(fetcher.get_text(url))
            except common.Blocked:
                raise
            except urllib.error.HTTPError as e:
                if e.code == 404 and page > 1:  # past the last page
                    break
                errors.append({"url": url, "error": str(e)})
                break
            except Exception as e:
                errors.append({"url": url, "error": str(e)})
                break
            new = [(j, n) for j, n in items if j not in listed]
            if not new:
                break
            listed.update(new)
        log(f"[topvalu] list {cat}: {len(listed)} products so far")
    if not listed:
        raise ValueError("no products found in " + ", ".join(LISTS))
    for jan, name in listed.items():
        if not worth_opening(name):
            skipped += 1
            continue
        url = DETAIL_URL.format(jan=jan)
        opened += 1
        try:
            record, why = parse_detail(fetcher.get_text(url), url)
        except common.Blocked:
            raise
        except Exception as e:
            errors.append({"url": url, "error": str(e)})
            continue
        if not record:
            skipped += 1
            continue
        records.append(record)
    log(f"[topvalu] {len(records)} cans")
    note = f"{len(listed)} listed, {opened} detail pages opened, {skipped} cases/packs/bottles/non-alcoholic skipped"
    return {"records": records, "pageErrors": errors, "note": note}


if __name__ == "__main__":
    cache = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] else None
    result = collect(common.Fetcher(cache_dir=cache), log=lambda m: print(m, file=sys.stderr))
    print(len(result["records"]), "records;", len(result["pageErrors"]), "page errors;", result["note"])
    print(json.dumps(result["records"][:5], ensure_ascii=False, indent=2))
    if result["pageErrors"]:
        print(json.dumps(result["pageErrors"][:10], ensure_ascii=False, indent=2))
