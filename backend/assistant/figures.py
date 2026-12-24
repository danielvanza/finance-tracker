"""Small wording helpers for the chats: how a chart writes its dates. Spotting query text in the live log is botkit's."""

MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def date_ticks(labels: list[str]) -> list[str]:
    """How a row of 'YYYY-MM' months or 'YYYY-MM-DD' days is written: "Sep" or "12 Sep".

    The year is on a second line under the first one and wherever it changes. Anything else stays as it is.
    """
    written, last_year = [], ""
    for label in labels:
        year, *rest = label.split("-")
        if not rest or not 1 <= int(rest[0]) <= len(MONTHS):
            written.append(label)
            continue
        words = " ".join([*(str(int(day)) for day in rest[1:]), MONTHS[int(rest[0]) - 1]])
        written.append(words if year == last_year else f"{words}\n{year}")
        last_year = year
    return written
