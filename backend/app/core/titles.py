import re
from collections.abc import Iterable

# " (2)" at the end of a title is a copy number; a longer number, like a year, is part of the title.
COPY_NUMBER = re.compile(r"\s\(\d{1,3}\)$")


def copy_title(title: str, taken: Iterable[str], limit: int = 80) -> str:
    """The title of a copy: the first title, then the first free " (n)" among the titles in use.
    A copy of a copy counts on from the first title. The title is shortened, never the number, to
    stay within the limit."""
    base = COPY_NUMBER.sub("", title).rstrip() or title
    used = {name.casefold() for name in taken}
    number = 1
    while True:
        suffix = f" ({number})"
        candidate = base[: limit - len(suffix)].rstrip() + suffix
        if candidate.casefold() not in used:
            return candidate
        number += 1
