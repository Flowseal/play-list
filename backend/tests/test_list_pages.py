"""Run from backend with TEST_MONGO_URI pointing at a disposable MongoDB 7."""
import asyncio
import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

import httpx
from beanie import init_beanie
from pymongo import AsyncMongoClient

from handlers import JWT
from main import app
from models.lists import ItemVote, ListItem, ListItemMetadata, UserList, ListMember, ListView, ListInviteLink
from modules.lists.list_service import ListService
from modules.search.models import Card
from repositories.list_repository import ListRepository


@unittest.skipUnless(os.getenv("TEST_MONGO_URI"), "Set TEST_MONGO_URI for MongoDB integration tests")
class ListPageTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        mongo = AsyncMongoClient(os.environ["TEST_MONGO_URI"])
        db = mongo[f"test_lists_{uuid4().hex}"]
        self.addAsyncCleanup(mongo.close)
        self.addAsyncCleanup(mongo.drop_database, db.name)
        await init_beanie(database=db, document_models=[UserList, ListItem, ListItemMetadata, ItemVote, ListMember, ListView, ListInviteLink])
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
        self.addAsyncCleanup(self.client.aclose)
        upstream = httpx.AsyncClient(transport=httpx.MockTransport(lambda req: self.fail("Unexpected upstream request")))
        self.addAsyncCleanup(upstream.aclose)
        self.enterContext(patch.object(app.state, "search_client", upstream, create=True))
        self.collection = await UserList(name="Тест", owner_id="owner", is_public=True).insert()
        self.path = f"/lists/{self.collection.id}"
        self.start = datetime(2026, 1, 1, tzinfo=timezone.utc)

        for i in range(25):
            steam = i < 20
            source = "steam" if steam else "modpack"
            url = f"https://store.steampowered.com/app/{i}" if steam else (
                f"https://www.curseforge.com/minecraft/modpacks/{i}"
            )
            item = await ListItem(
                list_id=str(self.collection.id), url=url, added_by_user_id="contributor",
                created_at=self.start + timedelta(days=i),
            ).insert()
            await ListItemMetadata(
                item_id=f"{source}:{i}", normalized_url=url, name=f"Item {i}",
                source_type=source, description="Test",
                steam_reviews_percent=99-i if steam else None,
                modpack_downloads=i if not steam else None,
                tags=(["Инди"] if i % 2 == 0 else []) + (["Кооп"] if i % 3 == 0 else []),
            ).insert()
            if i == 1:
                await ItemVote(item_id=str(item.id), user_id="voter", vote_type="like").insert()

    async def get(self, suffix=""):
        response = await self.client.get(self.path + suffix)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    async def test_pages_and_preview(self):
        summary = await self.get()
        self.assertEqual(summary["source_counts"], {"steam": 20, "modpack": 5, "other": 0})
        pages = [await self.get(f"/items?page={i}") for i in range(1, 4)]
        self.assertEqual([len(page["items"]) for page in pages], [12, 12, 1])
        self.assertEqual(len({item["id"] for page in pages for item in page["items"]}), 25)
        self.assertEqual(pages[0]["items"][0]["metadata"]["name"], "Item 24")
        for query in ("page=0", "page_size=51", "sort=invalid", "source=invalid"):
            response = await self.client.get(self.path + "/items?" + query)
            self.assertEqual(response.status_code, 422)

    async def test_filters_and_order_before_pagination(self):
        self.assertEqual(set(await self.get("/items/tags")), {"Инди", "Кооп"})
        likes = await self.get("/items?sort=likes&page_size=1")
        self.assertEqual(likes["items"][0]["likes"], 1)
        rating = await self.get("/items?source=steam&sort=rating&page_size=2&page=2")
        self.assertEqual(rating["total"], 20)
        self.assertEqual([item["metadata"]["name"] for item in rating["items"]], ["Item 2", "Item 3"])
        tags = await self.get("/items?source=steam&player=Кооп&genre=инди&page_size=2")
        self.assertEqual(tags["total"], 4)
        self.assertEqual(len(tags["items"]), 2)
        both = await self.get("/items?genre=Инди&genre=Кооп&genre_mode=and")
        either = await self.get("/items?genre=Инди&genre=Кооп&genre_mode=or")
        self.assertEqual(both["total"], 5)
        self.assertEqual(either["total"], 17)
        none = await self.get("/items?genre=missing")
        self.assertEqual(none["total"], 0)

    async def test_batched_summaries(self):
        empty = await UserList(name="Empty", owner_id="other").insert()
        await ListMember(list_id=str(empty.id), user_id="owner", can_add=False).insert()
        service = ListService(list_repository=ListRepository())
        result = await service.get_my_lists("owner")
        own, shared = result.lists
        self.assertEqual(own.source_counts, {"steam": 20, "modpack": 5, "other": 0})
        self.assertTrue(own.can_add)
        self.assertEqual(shared.items_count, 0)
        self.assertFalse(shared.can_add)

    def login(self, user_id):
        self.client.cookies.set("access_token", JWT.create_token({"type": "access", "user_id": user_id}))

    async def test_membership_is_private_batched_and_works_with_legacy_items(self):
        steam = "https://store.steampowered.com/app/12"
        pack = "https://www.curseforge.com/minecraft/modpacks/23"
        missing = "https://store.steampowered.com/app/120"
        urls = [steam, pack, missing, steam]
        path = "/lists/membership"
        self.assertEqual((await self.client.post(path, json={"urls": urls})).status_code, 401)
        self.login("owner")
        # A shared list is writable, but isn't one of the user's own lists.
        shared = await UserList(name="Shared", owner_id="someone").insert()
        await ListMember(list_id=str(shared.id), user_id="owner", can_add=True).insert()
        await ListItem(list_id=str(shared.id), url=missing, added_by_user_id="owner").insert()
        # No source_key field, legacy trailing slug and query.
        collection = ListItem.get_pymongo_collection()
        await collection.update_one({"url": steam}, {"$unset": {"source_key": ""}, "$set": {"url": steam + "/title?foo"}})
        response = await self.client.post(path, json={"urls": urls})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["lists_by_url"], {
            steam: [str(self.collection.id)], pack: [str(self.collection.id)], missing: [],
        })
        self.assertEqual((await self.client.post(path, json={"urls": [steam] * 101})).status_code, 422)
        self.assertEqual((await self.client.post(self.path + "/items", json={"url": steam})).status_code, 409)

    async def test_concurrent_add_preserves_unread_and_is_unique_per_list(self):
        self.login("owner")
        previous = (await self.get("/items?page_size=2"))["items"][1]
        await self.client.post(self.path + "/view", json={"item_id": previous["id"]})
        url = "https://store.steampowered.com/app/620"
        card = Card(name="Portal 2", provider="steam", url=url, region="KZ", steam_reviews_percent=98)
        with patch("modules.lists.list_item_metadata_parser.steam.lookup", return_value=card):
            responses = await asyncio.gather(*[
                self.client.post(self.path + "/items", json={"url": url + suffix})
                for suffix in ("", "/Portal_2/", "?l=russian")
            ])
        self.assertEqual(sorted(r.status_code for r in responses), [200, 409, 409])
        summary = await self.get()
        self.assertEqual(summary["items_count"], 26)
        self.assertEqual(summary["new_items_count"], 1)
        self.assertEqual(summary["last_seen_item_id"], previous["id"])
        other = await UserList(name="Other", owner_id="owner").insert()
        result = await self.client.post(f"/lists/{other.id}/items", json={"url": url})
        self.assertEqual(result.status_code, 200, result.text)
        marks = await self.client.post("/lists/membership", json={"urls": [url]})
        self.assertCountEqual(marks.json()["lists_by_url"][url], [str(self.collection.id), str(other.id)])
        self.login("visitor")
        denied = await self.client.post(self.path + "/items", json={"url": url})
        self.assertEqual(denied.status_code, 403)

    async def test_pack_providers_share_filters_but_not_identifiers(self):
        self.login("owner")
        mr = "https://modrinth.com/modpack/aBc123Zy"
        ftb = "https://www.feed-the-beast.com/modpacks/23"
        packs = [
            ("_modrinth", "https://modrinth.com/modpack/my-pack", mr, "modrinth"),
            ("_ftb", ftb + "-example", ftb, "ftb"),
        ]
        for method, url, canonical, provider in packs:
            card = Card(name=provider, provider=provider, url=canonical, tags=["Magic"], modpack_downloads=200)
            with patch(f"modules.lists.list_item_metadata_parser.ListItemMetadataParser.{method}", return_value=card):
                result = await self.client.post(self.path + "/items", json={"url": url})
            self.assertEqual(result.status_code, 200, result.text)
            self.assertEqual(result.json()["url"], canonical)
            duplicate = await self.client.post(self.path + "/items", json={"url": canonical})
            self.assertEqual(duplicate.status_code, 409)

        self.assertEqual((await self.get())["source_counts"], {"steam": 20, "modpack": 7, "other": 0})
        tags = await self.get("/items/tags?source=modpack")
        self.assertIn("Magic", tags)
        page = await self.get("/items?source=modpack&genre=Magic&sort=rating")
        self.assertCountEqual([row["url"] for row in page["items"]], [mr, ftb])
        marks = await self.client.post("/lists/membership", json={"urls": [mr, ftb, mr.lower()]})
        self.assertEqual(marks.json()["lists_by_url"], {
            mr: [str(self.collection.id)], ftb: [str(self.collection.id)], mr.lower(): [],
        })

    async def test_view_marker_is_per_user_monotonic_and_survives_deletion(self):
        self.login("owner")
        newest, previous, older = (await self.get("/items?page_size=3"))["items"]
        self.assertIsNone((await self.get())["last_seen_item_id"])
        for item in (previous, previous, older):
            result = await self.client.post(self.path + "/view", json={"item_id": item["id"]})
            self.assertEqual(result.status_code, 204, result.text)

        await ListItem.get_pymongo_collection().delete_one({"url": previous["url"]})
        summary = await self.get()
        self.assertEqual(summary["last_seen_item_id"], previous["id"])
        self.assertEqual(summary["new_items_count"], 1)
        self.assertEqual((await self.client.get("/lists/my")).json()["lists"][0]["new_items_count"], 1)
        self.assertEqual(await ListView.count(), 1)
        self.login("visitor")
        self.assertIsNone((await self.get())["last_seen_item_id"])
        self.assertEqual((await self.get())["new_items_count"], 0)
        await self.client.post(self.path + "/view", json={"item_id": newest["id"]})
        self.assertEqual((await self.get())["new_items_count"], 0)
        self.login("owner")
        self.assertEqual((await self.get())["new_items_count"], 1)
        self.assertEqual((await self.client.delete(self.path)).status_code, 204)
        self.assertEqual(await ListView.count(), 0)

    async def test_empty_list_and_validation(self):
        empty = await UserList(name="Empty", owner_id="owner").insert()
        path = f"/lists/{empty.id}"
        self.assertEqual((await self.client.post(path + "/view", json={"item_id": None})).status_code, 401)
        self.login("visitor")
        self.assertEqual((await self.client.post(path + "/view", json={"item_id": None})).status_code, 403)
        self.login("owner")
        foreign = (await self.get("/items"))["items"][0]
        for item_id, status in [(foreign["id"], 404), ("invalid", 422), (None, 204)]:
            response = await self.client.post(path + "/view", json={"item_id": item_id})
            self.assertEqual(response.status_code, status, response.text)
        await ListItem(list_id=str(empty.id), url="https://example.org", added_by_user_id="visitor").insert()
        self.assertEqual((await self.client.get(path)).json()["new_items_count"], 1)

    async def test_private_list(self):
        self.collection.is_public = False
        await self.collection.save()
        for suffix in ("", "/items", "/items/tags"):
            response = await self.client.get(self.path + suffix)
            self.assertEqual(response.status_code, 403)
