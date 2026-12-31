import unittest
from unittest.mock import patch

import httpx
from fastapi import FastAPI

from modules.search import controller
from modules.search.models import Batch, Card, Group, Term, evaluate, matches


def term(label, negated=False):
    return Term(kind="mod", value=label, label=label, negated=negated)


class ExpressionTests(unittest.TestCase):
    def test_scope_and_unknown_membership(self):
        def lookup(item):
            return {"Create": True, "Blood Magic": True}.get(item.value)

        excluded = term("Create", negated=True)
        butchery = term("Butchery")
        blood_magic = term("Blood Magic")
        global_not = Group(op="and", children=[excluded, Group(op="or", children=[butchery, blood_magic])])
        local_not = Group(op="or", children=[Group(op="and", children=[excluded, butchery]), blood_magic])
        self.assertFalse(matches(global_not, lookup))
        self.assertTrue(matches(local_not, lookup))
        self.assertFalse(matches(Group(op="and", negated=True, children=[local_not]), lookup))
        unknown = Group(op="or", negated=True, children=[butchery])
        self.assertIsNone(evaluate(unknown, lookup))
        self.assertFalse(matches(unknown, lookup))
        self.assertTrue(matches(None, lookup))


class SearchTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        app = FastAPI()
        app.include_router(controller.router)
        app.state.search_client = object()
        self.api = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
        self.addAsyncCleanup(self.api.aclose)

    async def test_merge_and_retry_from_failed_position(self):
        def row(source, n):
            return Card(provider=source, name=str(n), url=f"https://example.org/{source}/{n}")

        async def mock(client, query, source, offset, limit):
            if source == "ftb":
                raise TimeoutError
            return Batch(items=[row(source, i) for i in [1, 1, 2]], next_offset=offset + limit)

        query = {"catalog": "modpack"}
        with patch.object(controller.packs, "search", mock):
            page = (await self.api.post("/search", json={"query": query})).json()
            self.assertEqual(page["failed"], {"ftb": 0})
            self.assertEqual(page["offsets"], {"modrinth": 4, "curseforge": 4})
            self.assertEqual([x["provider"] for x in page["items"]], ["curseforge", "modrinth"] * 2)
            page = (await self.api.post("/search", json={"query": query, "offsets": page["offsets"]})).json()
            self.assertFalse(page["failed"])
            self.assertEqual(page["offsets"], {"modrinth": 10, "curseforge": 10})

    async def test_sparse_results_preserve_cursor(self):
        with patch.object(controller.steam, "search", return_value=Batch(items=[], next_offset="9:5")):
            page = await self.api.post("/search", json={"query": {"catalog": "steam"}})
        self.assertEqual(page.json()["offsets"], {"steam": "9:5"})
        with patch.object(controller.steam, "search", return_value=Batch(items=[], next_offset=None)) as run:
            last = await self.api.post(
                "/search", json={"query": {"catalog": "steam"}, "offsets": page.json()["offsets"]}
            )
        self.assertEqual(run.await_args.args[2], "9:5")
        self.assertEqual(last.json()["offsets"], {})

    async def test_invalid_queries_are_rejected_before_fetching(self):
        for query in (
            {"sort": "downloads"},
            {"rating_min": 101},
            {"price_min": 20, "price_max": 15},
            {"released_from": "2026-03-01", "released_to": "2026-01-02"},
            {"expression": {"op": "and", "children": [term("Create").model_dump()]}},
            {"expression": {"op": "or", "children": []}},
        ):
            response = await self.api.post("/search", json={"query": {"catalog": "steam", **query}})
            self.assertEqual(response.status_code, 422)
        for offsets in [{"ftb": 0}, {"steam": -1}, {"steam": "bad"}]:
            response = await self.api.post("/search", json={"query": {"catalog": "steam"}, "offsets": offsets})
            self.assertEqual(response.status_code, 422)
