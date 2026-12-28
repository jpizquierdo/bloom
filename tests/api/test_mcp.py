"""The MCP server: who may call it, what each tool returns, and which errors reach the assistant."""

import json
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from bloom.core.config import get_settings
from bloom.db import init_db
from bloom.db.models.api_key import ApiKey
from bloom.main import create_app
from bloom.mcp import server
from bloom.services import api_key_service, users_service

READ_TOOLS = {"find_coffees", "get_coffee", "list_brews", "get_brewing_options"}
WRITE_TOOLS = {"log_brew", "rate_brew", "save_recipe", "add_coffee", "add_lot"}


@pytest.fixture(autouse=True)
def mcp_app(monkeypatch, session_factory):
    """Run the app's lifespan (the MCP server needs it) on the test database, without migrating."""
    monkeypatch.setattr(get_settings(), "API_KEY_PEPPER", "p" * 32)
    monkeypatch.setattr(get_settings(), "JWT_SECRET", "j" * 32)
    monkeypatch.setattr(init_db, "init_db", lambda: None)
    monkeypatch.setattr(server, "SessionLocal", session_factory)
    # FastMCP only accepts known hosts, and "testserver" is not one.
    with TestClient(create_app(), base_url="http://localhost") as test_client:
        yield test_client


@pytest.fixture
def key_for(db, users):
    def _key(name="alice", scopes=("read", "write")) -> str:
        return api_key_service.create_key(db, users[name], name="Assistant", scopes=scopes, expires_at=None)[1]

    return _key


@pytest.fixture
def rpc(mcp_app):
    def _rpc(key, method, params=None):
        headers = {"Accept": "application/json, text/event-stream"}
        if key:
            headers["Authorization"] = f"Bearer {key}"
        return mcp_app.post("/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}})

    return _rpc


def _result(response) -> dict:
    assert response.status_code == 200, response.text
    data = next(line for line in response.text.splitlines() if line.startswith("data: "))
    return json.loads(data.removeprefix("data: "))["result"]


@pytest.fixture
def call(rpc):
    """Call a tool and return its result."""

    def _call(key, tool, **arguments) -> dict:
        result = _result(rpc(key, "tools/call", {"name": tool, "arguments": arguments}))
        assert not result["isError"], result
        return result["structuredContent"]

    return _call


@pytest.fixture
def call_error(rpc):
    """Call a tool that must fail and return the message the assistant reads."""

    def _call(key, tool, **arguments) -> str:
        result = _result(rpc(key, "tools/call", {"name": tool, "arguments": arguments}))
        assert result["isError"], result
        return result["content"][0]["text"]

    return _call


@pytest.fixture
def bean(client, alice_headers) -> dict:
    return client.post("/beans", headers=alice_headers, json={"name": "Guji Natural", "roaster": "Nomad Coffee"}).json()


def _tools(rpc, key) -> set[str]:
    return {tool["name"] for tool in _result(rpc(key, "tools/list"))["tools"]}


# --- Access ---


def test_requires_a_live_api_key(rpc, db, users, key_for, alice_headers):
    assert rpc(None, "tools/list").status_code == 401
    assert rpc("bloom_wrong", "tools/list").status_code == 401
    # A browser session token is valid for the REST API but not here.
    assert rpc(alice_headers["Authorization"].removeprefix("Bearer "), "tools/list").status_code == 401

    key = key_for()
    assert rpc(key, "tools/list").status_code == 200
    api_key_service.revoke_all_for_user(db, users["alice"].id)
    db.commit()
    assert rpc(key, "tools/list").status_code == 401


def test_a_deactivated_owner_is_refused(rpc, db, users, key_for):
    key = key_for("bob")
    users_service.update_user(db, users["bob"].id, admin=users["admin"], is_active=False)
    assert rpc(key, "tools/list").status_code == 401


def test_scopes_decide_which_tools_exist(rpc, key_for, call_error, bean, lookups):
    assert _tools(rpc, key_for()) == READ_TOOLS | WRITE_TOOLS
    read_key = key_for(scopes=("read",))
    assert _tools(rpc, read_key) == READ_TOOLS
    assert _tools(rpc, key_for(scopes=("write",))) == WRITE_TOOLS
    # Hidden is not enough: calling one by name must fail too.
    brew = {"bean_id": bean["id"], "method_id": lookups["pourover"]["id"], "dose_grams": 15}
    assert "log_brew" in call_error(read_key, "log_brew", brew=brew)


def test_every_tool_asks_to_be_loaded_upfront(rpc, key_for):
    # Without it Claude Code hides the parameters until the model asks for them, and Haiku did not.
    tools = _result(rpc(key_for(), "tools/list"))["tools"]
    assert [tool["_meta"].get("anthropic/alwaysLoad") for tool in tools] == [True] * len(READ_TOOLS | WRITE_TOOLS)


def test_using_a_tool_stamps_the_key(call, db, key_for):
    call(key_for(), "get_brewing_options")
    assert db.query(ApiKey).one().last_used_at is not None


# --- Reading ---


def test_find_coffees_by_name_or_roaster(call, client, alice_headers, key_for, bean):
    client.post("/beans", headers=alice_headers, json={"name": "Kenya AA", "roaster": "Right Side"})
    key = key_for()

    def names(**arguments):
        return [coffee["name"] for coffee in call(key, "find_coffees", **arguments)["items"]]

    assert names() == ["Kenya AA", "Guji Natural"]  # newest first
    assert names(query="guji") == ["Guji Natural"]
    assert names(query="right side") == ["Kenya AA"]
    # Words may be split between the coffee and the roaster, in any order.
    assert names(query="nomad guji") == ["Guji Natural"]
    assert names(query="nomad kenya") == []
    assert names(query="%") == []  # not a wildcard

    page = call(key, "find_coffees", limit=1)
    assert (len(page["items"]), page["total"]) == (1, 2)
    assert page["items"][0]["roaster"] == "Right Side"


def test_find_open_and_frozen_coffees(call, client, alice_headers, key_for, bean):
    frozen = client.post("/beans", headers=alice_headers, json={"name": "Frozen", "roaster": "Nomad Coffee"}).json()
    client.post(f"/beans/{bean['id']}/lots", headers=alice_headers, json={"weight_grams": 250})
    client.post(f"/beans/{frozen['id']}/lots", headers=alice_headers, json={"weight_grams": 250, "freeze_date": "2026-12-01"})
    key = key_for()
    assert [c["id"] for c in call(key, "find_coffees", open_lot=True)["items"]] == [bean["id"]]
    assert [c["id"] for c in call(key, "find_coffees", frozen_lot=True)["items"]] == [frozen["id"]]


def test_get_coffee_with_lots_and_recipes(call, call_error, client, alice_headers, key_for, bean, lookups):
    client.post(f"/beans/{bean['id']}/lots", headers=alice_headers, json={"weight_grams": 250})
    recipe = {"name": "House V60", "method_id": lookups["pourover"]["id"], "grinder_id": lookups["grinder"]["id"], "dose_grams": "15"}
    no_grinder = {"name": "No grinder", "method_id": lookups["espresso"]["id"], "dose_grams": "18"}
    for payload in (recipe, no_grinder):
        assert client.post(f"/beans/{bean['id']}/recipes", headers=alice_headers, json=payload).status_code == 201

    coffee = call(key_for(), "get_coffee", bean_id=bean["id"])
    assert coffee["roaster"]["name"] == "Nomad Coffee"
    assert [lot["weight_grams"] for lot in coffee["lots"]] == [250]
    assert {(r["name"], r["method"], r["grinder"]) for r in coffee["recipes"]} == {
        ("House V60", "V60", "Niche Zero"),
        ("No grinder", "Espresso", None),
    }
    assert call_error(key_for(), "get_coffee", bean_id=9999) == "Bean not found"


def test_brewing_options_leave_out_archived_ones(call, client, admin_headers, key_for, lookups):
    client.patch(f"/brew-methods/{lookups['espresso']['id']}", headers=admin_headers, json={"is_active": False})
    options = call(key_for(), "get_brewing_options")
    assert [method["name"] for method in options["methods"]] == ["V60"]
    assert [grinder["name"] for grinder in options["grinders"]] == ["Niche Zero"]


# --- Logging ---


def test_log_and_rate_a_brew_then_read_it_back(call, call_error, key_for, bean, lookups):
    key = key_for()
    brew = call(
        key,
        "log_brew",
        brew={
            "bean_id": bean["id"],
            "method_id": lookups["pourover"]["id"],
            "grinder_id": lookups["grinder"]["id"],
            "grind_setting": "24",
            "dose_grams": 15,
            "water_grams": 250,
            "bloom_seconds": 45,
            "brew_time_seconds": 180,
        },
    )
    assert (brew["coffee"], brew["roaster"], brew["method"], brew["grinder"]) == ("Guji Natural", "Nomad Coffee", "V60", "Niche Zero")
    assert brew["ratio"] == "16.67"  # 250 / 15
    assert brew["author"]["username"] == "alice"

    tasting = call(key, "rate_brew", brew_id=brew["id"], tasting={"overall": 4, "acidity": 5, "descriptors": ["peach"]})
    assert (tasting["overall"], tasting["acidity"], tasting["sweetness"]) == (4, 5, None)
    assert "already tasted" in call_error(key, "rate_brew", brew_id=brew["id"], tasting={"overall": 3})

    assert call(key, "list_brews")["items"][0]["my_tasting"]["overall"] == 4

    # The log is shared, but by default each person sees their own brews.
    bob = key_for("bob")
    assert call(bob, "list_brews")["total"] == 0
    [seen_by_bob] = call(bob, "list_brews", everyone=True)["items"]
    assert (seen_by_bob["id"], seen_by_bob["my_tasting"]) == (brew["id"], None)


def test_log_a_brew_from_a_recipe(call, client, alice_headers, key_for, bean, lookups):
    recipe = client.post(
        f"/beans/{bean['id']}/recipes",
        headers=alice_headers,
        json={"name": "Espresso", "method_id": lookups["espresso"]["id"], "dose_grams": "18", "yield_grams": "40", "brew_time_seconds": 28},
    ).json()
    brew = call(key_for(), "log_brew", brew={"recipe_id": recipe["id"], "brew_time_seconds": 31})
    assert (brew["recipe_id"], brew["bean_id"], brew["method"]) == (recipe["id"], bean["id"], "Espresso")
    # The time was overridden; the rest comes from the recipe.
    assert (brew["dose_grams"], brew["yield_grams"], brew["brew_time_seconds"]) == ("18.00", "40.00", 31)


def test_a_brew_defaults_to_the_users_open_bag(call, client, alice_headers, bob_headers, key_for, bean, lookups):
    def lot(headers, **fields) -> int:
        resp = client.post(f"/beans/{bean['id']}/lots", headers=headers, json={"weight_grams": 250, **fields})
        assert resp.status_code == 201, resp.text
        return resp.json()["id"]

    key = key_for()
    brew = {"bean_id": bean["id"], "method_id": lookups["pourover"]["id"], "dose_grams": 15}

    # None of these is Alice's bag in use, though all were bought later than the one that is.
    lot(alice_headers, purchase_date="2026-12-20", is_finished=True)
    frozen = lot(alice_headers, purchase_date="2026-12-21", freeze_date="2026-12-22")
    lot(bob_headers, purchase_date="2026-12-23")
    assert call(key, "log_brew", brew=brew)["lot_id"] is None

    in_use = lot(alice_headers, purchase_date="2026-12-01")
    assert call(key, "log_brew", brew=brew)["lot_id"] == in_use
    # A bag the user names wins.
    assert call(key, "log_brew", brew={**brew, "lot_id": frozen})["lot_id"] == frozen
    # A thawed bag is in use again, and it is the newest.
    thawed = lot(alice_headers, purchase_date="2026-12-24", freeze_date="2026-12-24", unfreeze_date="2026-12-26")
    assert call(key, "log_brew", brew=brew)["lot_id"] == thawed

    recipe = client.post(
        f"/beans/{bean['id']}/recipes",
        headers=alice_headers,
        json={"name": "V60", "method_id": lookups["pourover"]["id"], "dose_grams": "15"},
    ).json()
    assert call(key, "log_brew", brew={"recipe_id": recipe["id"]})["lot_id"] == thawed


def test_null_means_not_mentioned_when_brewing_from_a_recipe(call, client, alice_headers, key_for, bean, lookups):
    # The tool's schema shows null as the default of every optional field, so assistants may send it.
    recipe = client.post(
        f"/beans/{bean['id']}/recipes",
        headers=alice_headers,
        json={
            "name": "V60",
            "method_id": lookups["pourover"]["id"],
            "grinder_id": lookups["grinder"]["id"],
            "dose_grams": "15",
            "water_grams": "250",
        },
    ).json()
    brew = call(key_for(), "log_brew", brew={"recipe_id": recipe["id"], "bean_id": None, "water_grams": None, "grinder_id": None})
    assert (brew["water_grams"], brew["grinder"], brew["ratio"]) == ("250.00", "Niche Zero", "16.67")


def test_a_brew_time_without_an_offset_is_utc(call, key_for, bean, lookups):
    key = key_for()
    base = {"bean_id": bean["id"], "method_id": lookups["pourover"]["id"], "dose_grams": 15}
    # Assistants send the user's offset when they know it; needing one would mean asking the user every time.
    for sent, stored_hour in {"2026-12-27T09:00:00+01:00": 8, "2026-12-27T09:00:00": 9}.items():
        brew = call(key, "log_brew", brew={**base, "brewed_at": sent})
        assert datetime.fromisoformat(brew["brewed_at"]) == datetime(2026, 12, 27, stored_hour, tzinfo=UTC)


def test_the_assistant_is_told_why_a_brew_was_refused(call, call_error, key_for, bean, lookups):
    key = key_for()
    base = {"bean_id": bean["id"], "method_id": lookups["pourover"]["id"], "dose_grams": 15}
    assert "either recipe_id" in call_error(key, "log_brew", brew={"bean_id": bean["id"]})
    assert "omit bean_id" in call_error(key, "log_brew", brew={**base, "recipe_id": 1})
    # A misspelt field must not be dropped in silence.
    assert "yield" in call_error(key, "log_brew", brew={**base, "yield": 40})
    # A service rule: the bloom is part of the total time.
    assert "bloom time" in call_error(key, "log_brew", brew={**base, "bloom_seconds": 60, "brew_time_seconds": 30})
    assert call(key, "list_brews")["total"] == 0


# --- Recipes ---


def test_save_a_brew_as_a_recipe(call, call_error, key_for, bean, lookups):
    key = key_for()
    brew = call(
        key,
        "log_brew",
        brew={
            "bean_id": bean["id"],
            "method_id": lookups["pourover"]["id"],
            "grinder_id": lookups["grinder"]["id"],
            "grind_setting": "24",
            "dose_grams": 15,
            "water_grams": 250,
            "bloom_seconds": 45,
            "brew_time_seconds": 180,
            "notes": "a bit sour",
        },
    )
    # A null is "not mentioned", so it must not erase what the brew had.
    saved = call(key, "save_recipe", recipe={"name": "House V60", "brew_id": brew["id"], "grind_setting": "22", "water_grams": None})
    assert (saved["bean_id"], saved["method_id"], saved["grinder_id"]) == (bean["id"], brew["method_id"], brew["grinder_id"])
    assert (saved["dose_grams"], saved["water_grams"], saved["bloom_seconds"], saved["brew_time_seconds"]) == ("15.00", "250.00", 45, 180)
    assert saved["grind_setting"] == "22"  # overridden
    assert saved["notes"] is None  # those were about that cup

    [recipe] = call(key, "get_coffee", bean_id=bean["id"])["recipes"]
    assert (recipe["id"], recipe["name"], recipe["owner"]["username"]) == (saved["id"], "House V60", "alice")
    assert call_error(key, "save_recipe", recipe={"name": "x", "brew_id": 9999}) == "Brew not found"


def test_save_a_recipe_from_scratch(call, call_error, key_for, bean, lookups):
    key = key_for()
    recipe = {"name": "Espresso", "bean_id": bean["id"], "method_id": lookups["espresso"]["id"], "dose_grams": 18}
    saved = call(key, "save_recipe", recipe={**recipe, "yield_grams": 40})
    assert (saved["bean_id"], saved["dose_grams"], saved["yield_grams"]) == (bean["id"], "18.00", "40.00")

    assert "either brew_id" in call_error(key, "save_recipe", recipe={"name": "x", "bean_id": bean["id"]})
    assert "omit bean_id" in call_error(key, "save_recipe", recipe={**recipe, "brew_id": 1})
    assert "yield" in call_error(key, "save_recipe", recipe={**recipe, "yield": 40})


# --- Adding coffees ---


def test_add_a_coffee_with_its_bag(call, key_for):
    key = key_for()
    coffee = call(
        key,
        "add_coffee",
        coffee={
            "name": "Tarrazú",
            "roaster": "JR Roasters",
            "origin_country": "Costa Rica",
            "process": "washed",
            "sca_score": 84,
            "lot": {"roast_date": "2026-12-18", "weight_grams": 250},
        },
    )
    assert (coffee["name"], coffee["roaster"]["name"], coffee["sca_score"]) == ("Tarrazú", "JR Roasters", "84.00")
    assert (coffee["variety"], coffee["ean"], coffee["blend"]) == (None, None, "unknown")  # not told, so not assumed
    [lot] = coffee["lots"]
    assert (lot["roast_date"], lot["weight_grams"], lot["owner"]["username"]) == ("2026-12-18", 250, "alice")

    # The bag is optional.
    assert call(key, "add_coffee", coffee={"name": "Kenya AA", "roaster": "jr roasters"})["lots"] == []


def test_a_known_coffee_only_gets_a_new_bag(call, call_error, client, alice_headers, key_for, bean):
    key = key_for("bob")
    again = {"name": "guji natural", "roaster": "Nomad Coffee", "lot": {"weight_grams": 250}}
    # The refusal carries the id that add_lot needs, and leaves nothing behind.
    assert f"already exists (bean {bean['id']}) — use it instead" in call_error(key, "add_coffee", coffee=again)
    assert call(key, "get_coffee", bean_id=bean["id"])["lots"] == []

    lot = call(key, "add_lot", bean_id=bean["id"], lot={"weight_grams": 250, "price": 18.5})
    assert (lot["bean_id"], lot["price"], lot["owner"]["username"]) == (bean["id"], "18.50", "bob")
    assert call_error(key, "add_lot", bean_id=9999, lot={}) == "Bean not found"


def test_a_bad_bag_does_not_leave_a_coffee_behind(call, call_error, key_for):
    key = key_for()
    bad_lots = (
        {"weight_grams": 0},
        {"roast_date": "18/12/26"},
        {"freeze_date": "2026-12-20"},  # freezing is not offered
        # More than the columns hold: the insert would fail once the coffee is already saved.
        {"price": 250_000},
        {"weight_grams": 3_000_000_000},
    )
    for lot in bad_lots:
        assert next(iter(lot)) in call_error(key, "add_coffee", coffee={"name": "Tarrazú", "roaster": "JR Roasters", "lot": lot})
    assert call(key, "find_coffees")["total"] == 0
