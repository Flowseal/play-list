import json
import unittest
from unittest.mock import patch

import httpx

from modules.search import steam, steam_catalog
from modules.search.models import SearchQuery


def query(**kwargs):
    return SearchQuery(catalog="steam", **kwargs)


def game(appid, **extra):
    return {
        "appid": appid,
        "name": f"Game {appid}",
        "success": 1,
        "visible": True,
        "tagids": [19, 1667],
        "categories": {"supported_player_categoryids": [1, 9]},
        "supported_languages": [{"elanguage": 8, "supported": True}, {"elanguage": 0, "supported": False}],
        "platforms": {"windows": True, "steamos_linux": True},
        "release": {"steam_release_date": 1704067200},
        "reviews": {"summary_filtered": {"review_count": 123, "percent_positive": 88}},
        "best_purchase_option": {
            "final_price_in_cents": "19999",
            "formatted_final_price": "199,99 руб",
            "discount_pct": 50,
        },
        "assets": {"library_capsule": "cover.jpg", "raw_page_background": "bg.jpg"},
        "screenshots": {"all_ages_screenshots": [{"filename": f"steam/apps/{appid}/screen.jpg"}]},
        **extra,
    }


def tag(value, negated=False):
    return {"kind": "tag", "value": str(value), "label": str(value), "negated": negated}


class SteamFilterTests(unittest.TestCase):
    def test_numeric_date_and_feature_filters_are_inclusive(self):
        bounds = dict(
            genres=["19"],
            modes=["coop"],
            platforms=["linux"],
            languages=["russian"],
            released_from="2024-01-01",
            released_to="2024-01-01",
            price_min=199.99,
            price_max=199.99,
            discount_min=50,
            discount_max=50,
            rating_min=88,
            rating_max=88,
            reviews_min=123,
            reviews_max=123,
        )
        item = game(1)
        card = steam._card(item, "RU", {}, query(**bounds))
        self.assertEqual((card.price, card.released, card.steam_reviews_percent), ("199,99 руб", "2024-01-01", 88))
        for condition in [
            {"genres": ["122"]},
            {"modes": ["single"]},
            {"platforms": ["mac"]},
            {"languages": ["english"]},
            {"price_min": 200},
            {"discount_max": 49},
            {"reviews_max": 122},
            {"rating_min": 89},
            {"released_from": "2024-01-02"},
            {"released_to": "2023-12-31"},
            {"free": True},
        ]:
            with self.subTest(condition=condition):
                self.assertIsNone(steam._card(item, "RU", {}, query(**condition)))

    def test_unknown_price_or_rating_is_not_zero(self):
        unknown = game(1, best_purchase_option={}, reviews={"summary_filtered": {"review_count": 0}})
        for condition in [{"free": True}, {"price_max": 0}, {"rating_min": 0}, {"discount_max": 0}]:
            self.assertIsNone(steam._card(unknown, "RU", {}, query(**condition)))
        self.assertIsNone(steam._card(unknown, "RU", {}, query()).steam_reviews_percent)
        free = game(2, best_purchase_option={}, is_free=True)
        self.assertEqual(steam._card(free, "RU", {}, query(free=True, price_max=0)).price, "Бесплатно")
        self.assertIsNone(steam._card(dict(free, is_free_temporarily=True), "RU", {}, query(free=True)))
        self.assertIsNone(steam._card(game(3), "KZ", {}, query(price_max=1000)))
        self.assertIsNotNone(steam._card(game(3), "KZ", {}, query(currency="KZT", price_max=1000)))

    def test_nested_or_and_negation_does_not_push_unsafe_global_exclusion(self):
        branch = {"op": "and", "children": [tag(19, True), tag(1667)]}
        expression = {"op": "or", "children": [branch, tag(122)]}
        q = query(expression=expression)
        filters = steam_catalog._filters(q)
        self.assertNotIn("tagids_exclude", filters)
        self.assertEqual(filters["tagids_must_match"], [{"tagids": [122, 1667]}])
        self.assertIsNone(steam._card(game(1), "RU", {}, q))
        self.assertIsNotNone(steam._card(game(1, tagids=[19, 122]), "RU", {}, q))
        inverse = query(expression=dict(expression, negated=True))
        self.assertNotIn("tagids_must_match", steam_catalog._filters(inverse))
        self.assertIsNotNone(steam._card(game(1), "RU", {}, inverse))
        unknown = game(1)
        del unknown["tagids"]
        self.assertIsNone(steam._card(unknown, "RU", {}, inverse))


class SteamSearchTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.enterContext(patch.object(steam_catalog, "_TAGS", {}))
        self.client = await self.enterAsyncContext(httpx.AsyncClient(transport=httpx.MockTransport(self.handle)))
        self.by_region = {"RU": [1, 2, 4], "KZ": [1, 3, 2, 4]}
        self.countries = {"RU": {1: game(1), 2: game(2), 4: game(4)}, "US": {}}
        self.countries["KZ"] = {
            appid: game(
                appid, best_purchase_option={"formatted_final_price": "500 ₸", "final_price_in_cents": "50000"}
            )
            for appid in self.by_region["KZ"]
        }
        self.requests = []

    def handle(self, request: httpx.Request):
        method = request.url.path
        params = request.url.params
        if method == "/search/results/":
            start = int(params["start"])
            self.assertEqual(int(params["count"]), 25)
            self.assertEqual(start % 25, 0)
            ids = self.by_region[params["cc"]]
            rows = "".join(
                f'<a data-ds-itemkey="App_{i}"><span class="title">Game {i}</span></a>'
                for i in ids[start : start + 25]
            )
            return httpx.Response(200, json={"results_html": rows, "total_count": len(ids)})
        data = json.loads(params["input_json"])
        region = data.get("context", {}).get("country_code")
        if "GetTagList" in method:
            name = "Хоррор" if data["language"] == "russian" else "Horror"
            body = {"tags": [{"tagid": 1667, "name": name}]}
        elif "GetGamesByConcurrentPlayers" in method:
            body = {"ranks": [{"appid": i, "concurrent_in_game": 200 - i} for i in range(1, 103)]}
        elif "/Query/" in method:
            self.assertEqual(data["query"]["sort"], 11)
            ids = self.by_region[region]
            start = data["query"]["start"]
            page = ids[start : start + data["query"]["count"]]
            body = {"metadata": {"total_matching_records": len(ids)}, "ids": [{"appid": i} for i in page]}
        elif "GetItems" in method:
            ids = [row["appid"] for row in data["ids"]]
            self.requests.append((region, ids))
            body = {
                "store_items": [
                    self.countries[region].get(
                        i,
                        {
                            "appid": i,
                            "success": 15,
                            "visible": False,
                            "unvailable_for_country_restriction": True,
                        },
                    )
                    for i in reversed(ids)
                ]
            }
        else:
            raise AssertionError(method)
        return httpx.Response(200, json={"response": body})

    async def test_merge_sales_ranking_and_batch_lookup(self):
        first = await steam.search(self.client, query(), 0, 2)
        second = await steam.search(self.client, query(), first.next_offset, 2)
        self.assertEqual(
            [(i.name, i.region) for i in first.items + second.items],
            [
                ("Game 1", "RU"),
                ("Game 3", "KZ"),
                ("Game 2", "RU"),
                ("Game 4", "RU"),
            ],
        )
        self.assertIsNone(second.next_offset)
        self.assertEqual(self.requests, [("RU", [1, 3]), ("KZ", [3]), ("RU", [2, 4])])

    async def test_price_never_triggers_fallback_and_empty_batch_can_continue(self):
        filters = query(currency="KZT", price_max=999)
        first = await steam.search(self.client, filters, 0, 1)
        self.assertEqual(first.items, [])
        self.assertEqual(self.requests, [("RU", [1])])
        second = await steam.search(self.client, filters, first.next_offset, 1)
        self.assertEqual(second.items[0].price, "500 ₸")

    async def test_visible_game_without_purchase_option_uses_kz_price_only_when_available(self):
        self.countries["RU"][1] = game(1, best_purchase_option={})
        self.countries["RU"][2] = game(2, best_purchase_option={})
        self.countries["KZ"][2] = game(2, best_purchase_option={})
        batch = await steam.search(self.client, query(), 0, 4)
        by_name = {item.name: (item.price, item.region) for item in batch.items}
        self.assertEqual(by_name["Game 1"], ("500 ₸", "KZ"))
        self.assertEqual(by_name["Game 2"], (None, "RU"))

    async def test_invalid_store_response_reports_failure_instead_of_empty_search(self):
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(
                lambda req: httpx.Response(200, json={"results_html": "<html></html>", "total_count": 35})
            )
        ) as client:
            with self.assertRaises(ValueError):
                await steam.search(client, query(q="Game"), 0, 12)

    async def test_exact_name_in_kazakhstan_wins_even_with_nonempty_russian_search(self):
        self.by_region["KZ"] = [3, 2, 1, 4]
        result = await steam.search(self.client, query(q="Game 3"), 0, 4)
        self.assertEqual((result.items[0].name, result.items[0].region), ("Game 3", "KZ"))
        self.assertEqual(len(result.items), 4)

    async def test_non_aligned_steam_search_pages_no_duplicates(self):
        ids = list(range(10, 52))
        self.by_region = {"RU": ids, "KZ": ids[::-1]}
        self.countries["RU"] = {i: game(i) for i in ids}
        seen, cursor = [], 0
        for _ in range(15):
            batch = await steam.search(self.client, query(q="Game"), cursor, 12)
            seen.extend(i.name for i in batch.items)
            cursor = batch.next_offset
            if cursor is None:
                break
        self.assertIsNone(cursor)
        self.assertEqual(seen, [f"Game {i}" for i in ids])

    async def test_online_ranking_is_limited_to_top_100_and_filtered_locally(self):
        first = await steam.search(self.client, query(sort="online", q="Game 3"), 0, 4)
        self.assertEqual([(item.region, item.players) for item in first.items], [("KZ", 197)])
        last = await steam.search(self.client, query(sort="online"), 99, 12)
        self.assertIsNone(last.next_offset)
        self.assertEqual(self.requests[-1], ("KZ", [100]))

    async def test_saved_game_keeps_assets_and_legacy_us_coverage(self):
        self.countries["US"][5] = game(5)
        item = await steam.lookup(self.client, 5)
        self.assertEqual([country for country, _ in self.requests], ["RU", "KZ", "US"])
        self.assertEqual(item.url, "https://store.steampowered.com/app/5")
        self.assertTrue(item.images[0].endswith("cover.jpg"))
        self.assertTrue(item.images[1].endswith("screen.jpg"))
        self.assertTrue(item.background_img.endswith("bg.jpg"))
        self.assertEqual(item.tags, ["Кооператив", "Хоррор"])
        self.assertEqual((await steam.suggestions(self.client, "horror"))[0].label, "Хоррор")
