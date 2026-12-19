"""Brew creation, the domain EY calculation, ratio/diagnostics, and validation."""

import pytest

from bloom.schemas.common import (
    MAX_BREW_TIME_SECONDS,
    MAX_BREWING_MASS_GRAMS,
    MAX_BREWING_NOTES_LENGTH,
    MAX_GRIND_SETTING_LENGTH,
    MAX_TDS_PERCENT,
    MAX_WATER_TEMP_CELSIUS,
)


@pytest.fixture
def bean_id(client, alice_headers):
    return client.post("/beans", headers=alice_headers, json={"name": "Kenya AA", "roaster": "Nomad"}).json()["id"]


def test_brew_on_finished_lot_is_allowed(client, alice_headers, lookups, bean_id):
    # Brewing from a finished lot does not block logging (retroactive logging);
    # the service only emits a warning.
    lot_id = client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={"is_finished": True}).json()["id"]
    resp = client.post(
        "/brews",
        headers=alice_headers,
        json={"bean_id": bean_id, "lot_id": lot_id, "method_id": lookups["pourover"]["id"], "dose_grams": "15"},
    )
    assert resp.status_code == 201
    assert resp.json()["lot_id"] == lot_id


def test_brew_without_a_lot_is_allowed(client, alice_headers, lookups, bean_id):
    # The lot is optional: a brew can name only the coffee.
    resp = client.post(
        "/brews",
        headers=alice_headers,
        json={"bean_id": bean_id, "method_id": lookups["pourover"]["id"], "dose_grams": "15"},
    )
    assert resp.status_code == 201
    assert resp.json()["lot_id"] is None


def test_brew_with_lot_from_another_bean_422(client, alice_headers, lookups, bean_id):
    # A lot must belong to the brew's bean, else the reference is unprocessable.
    other_bean = client.post("/beans", headers=alice_headers, json={"name": "Other", "roaster": "Nomad"}).json()["id"]
    other_lot = client.post(f"/beans/{other_bean}/lots", headers=alice_headers, json={}).json()["id"]
    resp = client.post(
        "/brews",
        headers=alice_headers,
        json={"bean_id": bean_id, "lot_id": other_lot, "method_id": lookups["pourover"]["id"], "dose_grams": "15"},
    )
    assert resp.status_code == 422


def test_brew_embeds_author(client, alice_headers, lookups, bean_id):
    # The brew carries its author as a nested object so the UI can show who
    # pulled it without resolving the (admin-only) user list.
    resp = client.post(
        "/brews",
        headers=alice_headers,
        json={"bean_id": bean_id, "method_id": lookups["pourover"]["id"], "dose_grams": "15"},
    )
    assert resp.status_code == 201
    author = resp.json()["author"]
    assert author["username"] == "alice"
    assert author["id"] == resp.json()["user_id"]


def test_extraction_yield_computed_on_read(client, alice_headers, lookups, bean_id):
    resp = client.post(
        "/brews",
        headers=alice_headers,
        json={
            "bean_id": bean_id,
            "method_id": lookups["pourover"]["id"],
            "dose_grams": "15",
            "water_grams": "250",
            "yield_grams": "250",
            "tds_percent": "1.35",
        },
    )
    assert resp.status_code == 201
    brew = resp.json()
    # (1.35 * 250) / 15 = 22.50
    assert brew["extraction_yield_percent"] == "22.50"
    # pour-over ratio = water / dose = 250 / 15 = 16.67
    assert brew["ratio"] == "16.67"
    assert brew["diagnostics"] == {"strength": "within", "extraction": "above"}


def test_extraction_yield_null_without_yield_mass(client, alice_headers, lookups, bean_id):
    resp = client.post(
        "/brews",
        headers=alice_headers,
        json={
            "bean_id": bean_id,
            "method_id": lookups["pourover"]["id"],
            "dose_grams": "18",
            "tds_percent": "1.30",
        },
    )
    assert resp.status_code == 201
    assert resp.json()["extraction_yield_percent"] is None


def test_extraction_yield_recomputed_on_update(client, alice_headers, lookups, bean_id):
    # Regression: EY used to be computed only at create, so adding the
    # measurements afterwards left it null. It is now derived on read, so a later
    # edit that supplies TDS + yield is reflected immediately.
    brew = client.post(
        "/brews",
        headers=alice_headers,
        json={"bean_id": bean_id, "method_id": lookups["pourover"]["id"], "dose_grams": "15"},
    ).json()
    assert brew["extraction_yield_percent"] is None

    resp = client.patch(
        f"/brews/{brew['id']}",
        headers=alice_headers,
        json={"yield_grams": "250", "tds_percent": "1.35"},
    )
    assert resp.status_code == 200
    # (1.35 * 250) / 15 = 22.50 — no explicit EY was ever sent.
    assert resp.json()["extraction_yield_percent"] == "22.50"


def test_extraction_yield_field_is_read_only(client, alice_headers, lookups, bean_id):
    # A client-supplied EY is ignored: the value always follows the measurements.
    resp = client.post(
        "/brews",
        headers=alice_headers,
        json={
            "bean_id": bean_id,
            "method_id": lookups["pourover"]["id"],
            "dose_grams": "15",
            "yield_grams": "250",
            "tds_percent": "1.35",
            "extraction_yield_percent": "20.00",
        },
    )
    # The bogus 20.00 is dropped; the computed 22.50 wins.
    assert resp.json()["extraction_yield_percent"] == "22.50"


def test_espresso_ratio_uses_yield(client, alice_headers, lookups, bean_id):
    resp = client.post(
        "/brews",
        headers=alice_headers,
        json={
            "bean_id": bean_id,
            "method_id": lookups["espresso"]["id"],
            "dose_grams": "18",
            "yield_grams": "36",
        },
    )
    assert resp.json()["ratio"] == "2.00"


def test_dose_zero_rejected(client, alice_headers, lookups, bean_id):
    resp = client.post(
        "/brews",
        headers=alice_headers,
        json={"bean_id": bean_id, "method_id": lookups["pourover"]["id"], "dose_grams": "0"},
    )
    assert resp.status_code == 422


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("dose_grams", str(MAX_BREWING_MASS_GRAMS + 1)),
        ("yield_grams", str(MAX_BREWING_MASS_GRAMS + 1)),
        ("water_grams", str(MAX_BREWING_MASS_GRAMS + 1)),
        ("water_temp_celsius", str(MAX_WATER_TEMP_CELSIUS + 1)),
        ("brew_time_seconds", MAX_BREW_TIME_SECONDS + 1),
        ("tds_percent", str(MAX_TDS_PERCENT + 1)),
        ("grind_setting", "x" * (MAX_GRIND_SETTING_LENGTH + 1)),
        ("notes", "x" * (MAX_BREWING_NOTES_LENGTH + 1)),
    ],
)
def test_brew_rejects_values_outside_safe_input_limits(client, alice_headers, lookups, bean_id, field, value):
    response = client.post(
        "/brews",
        headers=alice_headers,
        json={
            "bean_id": bean_id,
            "method_id": lookups["pourover"]["id"],
            "dose_grams": "15",
            field: value,
        },
    )
    assert response.status_code == 422


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("dose_grams", str(MAX_BREWING_MASS_GRAMS + 1)),
        ("tds_percent", str(MAX_TDS_PERCENT + 1)),
        ("notes", "x" * (MAX_BREWING_NOTES_LENGTH + 1)),
    ],
)
def test_brew_update_enforces_input_limits(client, alice_headers, lookups, bean_id, field, value):
    brew = client.post(
        "/brews",
        headers=alice_headers,
        json={"bean_id": bean_id, "method_id": lookups["pourover"]["id"], "dose_grams": "15"},
    ).json()
    response = client.patch(f"/brews/{brew['id']}", headers=alice_headers, json={field: value})
    assert response.status_code == 422


def test_null_dose_rejected(client, alice_headers, lookups, bean_id):
    brew = client.post(
        "/brews",
        headers=alice_headers,
        json={"bean_id": bean_id, "method_id": lookups["pourover"]["id"], "dose_grams": "15"},
    ).json()
    # dose_grams is NOT NULL: omit it to leave it alone, never null it out.
    resp = client.patch(f"/brews/{brew['id']}", headers=alice_headers, json={"dose_grams": None})
    assert resp.status_code == 422


def test_null_brewed_at_rejected(client, alice_headers, lookups, bean_id):
    brew = client.post(
        "/brews",
        headers=alice_headers,
        json={"bean_id": bean_id, "method_id": lookups["pourover"]["id"], "dose_grams": "15"},
    ).json()
    # brewed_at is NOT NULL (server default now()): an explicit null is a 422, not a DB error.
    resp = client.patch(f"/brews/{brew['id']}", headers=alice_headers, json={"brewed_at": None})
    assert resp.status_code == 422


def test_nullable_brew_fields_cleared_with_null(client, alice_headers, lookups, bean_id):
    # Optional measurements are set on create, then cleared back to null on PATCH.
    brew = client.post(
        "/brews",
        headers=alice_headers,
        json={
            "bean_id": bean_id,
            "method_id": lookups["pourover"]["id"],
            "dose_grams": "15",
            "water_grams": "250",
            "grind_setting": "2.5",
            "notes": "bloomed 30s",
        },
    ).json()
    assert brew["grind_setting"] == "2.5"

    resp = client.patch(
        f"/brews/{brew['id']}",
        headers=alice_headers,
        json={"water_grams": None, "grind_setting": None, "notes": None},
    )
    assert resp.status_code == 200
    cleared = resp.json()
    assert cleared["water_grams"] is None
    assert cleared["grind_setting"] is None
    assert cleared["notes"] is None


def test_unknown_method_404(client, alice_headers, bean_id):
    resp = client.post(
        "/brews",
        headers=alice_headers,
        json={"bean_id": bean_id, "method_id": 9999, "dose_grams": "15"},
    )
    assert resp.status_code == 404


def _brew(client, headers, lookups, bean_id, **fields):
    return client.post(
        "/brews",
        headers=headers,
        json={"bean_id": bean_id, "method_id": lookups["pourover"]["id"], "dose_grams": "15", **fields},
    )


def test_bloom_time_is_optional_and_stored(client, alice_headers, lookups, bean_id):
    assert _brew(client, alice_headers, lookups, bean_id).json()["bloom_seconds"] is None
    brew = _brew(client, alice_headers, lookups, bean_id, bloom_seconds=45, brew_time_seconds=180).json()
    assert brew["bloom_seconds"] == 45


def test_bloom_cannot_outlast_the_brew(client, alice_headers, lookups, bean_id):
    # The bloom is the first part of the brew time.
    assert _brew(client, alice_headers, lookups, bean_id, bloom_seconds=200, brew_time_seconds=180).status_code == 422
    # Same length is fine (a brew that is all bloom is odd, but not contradictory).
    assert _brew(client, alice_headers, lookups, bean_id, bloom_seconds=180, brew_time_seconds=180).status_code == 201
    # Without a total time there is nothing to compare against.
    assert _brew(client, alice_headers, lookups, bean_id, bloom_seconds=45).status_code == 201
    assert _brew(client, alice_headers, lookups, bean_id, bloom_seconds=0).status_code == 422


def test_bloom_patch_is_checked_against_the_stored_brew_time(client, alice_headers, lookups, bean_id):
    brew_id = _brew(client, alice_headers, lookups, bean_id, brew_time_seconds=180).json()["id"]
    assert client.patch(f"/brews/{brew_id}", headers=alice_headers, json={"bloom_seconds": 200}).status_code == 422
    assert client.patch(f"/brews/{brew_id}", headers=alice_headers, json={"bloom_seconds": 40}).status_code == 200
    # Shortening the total below the stored bloom is caught too.
    assert client.patch(f"/brews/{brew_id}", headers=alice_headers, json={"brew_time_seconds": 30}).status_code == 422
