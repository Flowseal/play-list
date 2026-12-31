from __future__ import annotations

from collections.abc import Callable
from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


Provider = Literal["curseforge", "modrinth", "ftb"]
Token = Annotated[str, Field(min_length=1, max_length=100)]
Count = Annotated[int, Field(ge=0, le=10**12)]
Percent = Annotated[int, Field(ge=0, le=100)]
Price = Annotated[float, Field(ge=0, le=10**9, allow_inf_nan=False)]


class Option(BaseModel):
    kind: Literal["mod", "category", "tag", "version", "genre"]
    value: str = Field(min_length=1, max_length=300)
    label: str = Field(min_length=1, max_length=300)
    hint: str = ""


class Term(Option):
    kind: Literal["mod", "category", "tag"]
    negated: bool = False


class Group(BaseModel):
    op: Literal["and", "or"]
    negated: bool = False
    children: list[Group | Term] = Field(min_length=1, max_length=100)


def terms(group: Group | None) -> list[Term]:
    result = []
    if group:
        for child in group.children:
            if isinstance(child, Term):
                result.append(child)
            else:
                result.extend(terms(child))
    return result


Predicate = Callable[[Term], bool | None]


def evaluate(node: Group | Term | None, predicate: Predicate) -> bool | None:
    if node is None:
        return True
    if isinstance(node, Term):
        result = predicate(node)
    else:
        decisive = node.op == "or"
        result = not decisive
        for child in node.children:
            value = evaluate(child, predicate)
            if value is decisive:
                result = decisive
                break
            if value is None:
                result = None
    return not result if result is not None and node.negated else result


def matches(group: Group | None, predicate: Predicate) -> bool:
    return evaluate(group, predicate) is True


class SearchQuery(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    catalog: Literal["modpack", "steam"]
    q: str = Field(default="", max_length=160)
    sort: Literal["popular", "updated", "downloads", "relevance", "online"] = "popular"
    expression: Group | None = None
    released_from: date | None = None
    released_to: date | None = None

    providers: list[Provider] = Field(default_factory=list, max_length=3)
    author: str = Field(default="", max_length=100)
    versions: list[Token] = Field(default_factory=list, max_length=60)
    loaders: list[Literal["forge", "neoforge", "fabric", "quilt"]] = Field(default_factory=list, max_length=4)
    mods_min: Count | None = None
    mods_max: Count | None = None
    downloads_min: Count | None = None
    downloads_max: Count | None = None
    updated_from: date | None = None
    updated_to: date | None = None

    genres: list[Token] = Field(default_factory=list, max_length=30)
    modes: list[Literal["single", "coop", "multi"]] = Field(default_factory=list, max_length=3)
    platforms: list[Literal["windows", "mac", "linux"]] = Field(default_factory=list, max_length=3)
    languages: list[Token] = Field(default_factory=list, max_length=40)
    free: bool = False
    currency: Literal["RUB", "KZT"] = "RUB"
    price_min: Price | None = None
    price_max: Price | None = None
    discount_min: Percent | None = None
    discount_max: Percent | None = None
    rating_min: Percent | None = None
    rating_max: Percent | None = None
    reviews_min: Count | None = None
    reviews_max: Count | None = None

    @model_validator(mode="after")
    def check_filters(self):
        steam = self.catalog == "steam"
        allowed = {"popular", "online", "relevance"} if steam else {"popular", "updated", "downloads"}
        if self.sort not in allowed:
            raise ValueError("Эта сортировка недоступна для выбранного каталога")
        filters = terms(self.expression)
        if len(filters) > 100 or any((term.kind == "tag") != steam for term in filters):
            raise ValueError("Проверьте условия поиска")
        for low, high in [
            (self.mods_min, self.mods_max),
            (self.downloads_min, self.downloads_max),
            (self.price_min, self.price_max),
            (self.discount_min, self.discount_max),
            (self.rating_min, self.rating_max),
            (self.reviews_min, self.reviews_max),
            (self.released_from, self.released_to),
            (self.updated_from, self.updated_to),
        ]:
            if low is not None and high is not None and low > high:
                raise ValueError("Начало диапазона больше конца")
        return self


class Card(BaseModel):
    url: str
    provider: Literal["steam", "curseforge", "modrinth", "ftb"]
    name: str
    description: str = ""
    tags: list[str] = Field(default_factory=list)
    images: list[str] = Field(default_factory=list)
    background_img: str | None = None
    released: str | None = None
    updated: str | None = None
    steam_reviews_percent: int | None = None
    reviews_count: int | None = None
    price: str | None = None
    region: Literal["RU", "KZ"] | None = None
    discount: int | None = None
    players: int | None = None
    modpack_downloads: int | None = None
    modpack_minecraft_version: str | None = None
    loader: str | None = None
    author: str | None = None
    mod_count: int | None = None
    version: str | None = None


class Batch(BaseModel):
    items: list[Card]
    next_offset: int | str | None
    boundary: int | str | None = None
    warnings: list[str] = Field(default_factory=list)
