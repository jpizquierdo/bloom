"""Bean-lot CRUD, ownership, and validation."""

import pytest


@pytest.fixture
def bean_id(client, alice_headers):
    return client.post("/beans", headers=alice_headers, json={"name": "Guji", "roaster": "Nomad"}).json()["id"]


def test_create_and_list_lot(client, alice_headers, users, bean_id):
    resp = client.post(
        f"/beans/{bean_id}/lots",
        headers=alice_headers,
        json={"roast_date": "2026-07-01", "purchase_date": "2026-07-05", "weight_grams": 250, "price": "18.50"},
    )
    assert resp.status_code == 201
    lot = resp.json()
    assert lot["bean_id"] == bean_id
    assert lot["weight_grams"] == 250
    assert lot["price"] == "18.50"
    assert lot["is_finished"] is False
    # The buyer is embedded as a nested object, like a bean's owner.
    assert lot["owner"] == {"id": users["alice"].id, "username": "alice"}

    listing = client.get(f"/beans/{bean_id}/lots", headers=alice_headers)
    assert listing.status_code == 200
    assert len(listing.json()) == 1


def test_nullable_lot_fields_cleared_with_null(client, alice_headers, bean_id):
    # All of a lot's fields except is_finished are nullable and can be cleared on PATCH.
    lot = client.post(
        f"/beans/{bean_id}/lots",
        headers=alice_headers,
        json={"roast_date": "2026-07-01", "weight_grams": 250, "price": "18.50"},
    ).json()

    resp = client.patch(
        f"/lots/{lot['id']}",
        headers=alice_headers,
        json={"roast_date": None, "weight_grams": None, "price": None},
    )
    assert resp.status_code == 200
    cleared = resp.json()
    assert cleared["roast_date"] is None
    assert cleared["weight_grams"] is None
    assert cleared["price"] is None


def test_multiple_lots_per_bean(client, alice_headers, bean_id):
    # The same coffee bought twice: two lots under one bean.
    client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={"purchase_date": "2026-06-01"})
    client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={"purchase_date": "2026-07-01"})
    assert len(client.get(f"/beans/{bean_id}/lots", headers=alice_headers).json()) == 2


def test_lots_are_shared_but_owner_scoped_for_writes(client, alice_headers, bob_headers, bean_id):
    lot_id = client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={"weight_grams": 250}).json()["id"]
    # Anyone can read the lot...
    assert client.get(f"/lots/{lot_id}", headers=bob_headers).status_code == 200
    # ...but only its buyer (or an admin) can edit or delete it.
    assert client.patch(f"/lots/{lot_id}", headers=bob_headers, json={"is_finished": True}).status_code == 403
    assert client.delete(f"/lots/{lot_id}", headers=bob_headers).status_code == 403


def test_update_lot_toggle_finished(client, alice_headers, bean_id):
    lot_id = client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={"weight_grams": 250}).json()["id"]
    resp = client.patch(f"/lots/{lot_id}", headers=alice_headers, json={"is_finished": True})
    assert resp.status_code == 200
    assert resp.json()["is_finished"] is True


def test_delete_lot(client, alice_headers, bean_id):
    lot_id = client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={}).json()["id"]
    assert client.delete(f"/lots/{lot_id}", headers=alice_headers).status_code == 204
    assert client.get(f"/lots/{lot_id}", headers=alice_headers).status_code == 404


def test_lot_under_missing_bean_404(client, alice_headers):
    assert client.post("/beans/999/lots", headers=alice_headers, json={}).status_code == 404


def test_nonpositive_weight_422(client, alice_headers, bean_id):
    assert client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={"weight_grams": 0}).status_code == 422


def test_null_is_finished_rejected(client, alice_headers, bean_id):
    # is_finished backs a NOT NULL column: an explicit null is a 422, not a 500.
    lot_id = client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={}).json()["id"]
    assert client.patch(f"/lots/{lot_id}", headers=alice_headers, json={"is_finished": None}).status_code == 422


def test_deleting_a_bean_cascades_to_its_lots(client, alice_headers, bean_id):
    lot_id = client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={}).json()["id"]
    assert client.delete(f"/beans/{bean_id}", headers=alice_headers).status_code == 204
    assert client.get(f"/lots/{lot_id}", headers=alice_headers).status_code == 404


FREEZING = {
    "best_bean_date": "2026-10-01",
    "bag_open_date": "2026-07-08",
    "freeze_date": "2026-07-10",
    "unfreeze_date": "2026-08-01",
    "freezing_storage_type": "vacuum_sealed",
    "frozen_notes": "Split into 20 g doses",
}


def test_additional_and_freezing_fields_default_to_null(client, alice_headers, bean_id):
    lot = client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={}).json()
    for field in FREEZING:
        assert lot[field] is None, field


def test_additional_and_freezing_fields_round_trip_and_clear(client, alice_headers, bean_id):
    resp = client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json=FREEZING)
    assert resp.status_code == 201
    lot = resp.json()
    assert {field: lot[field] for field in FREEZING} == FREEZING

    # Every one of them is nullable, so an explicit null clears it.
    cleared = client.patch(f"/lots/{lot['id']}", headers=alice_headers, json=dict.fromkeys(FREEZING)).json()
    assert all(cleared[field] is None for field in FREEZING)


def test_unknown_freezing_storage_type_422(client, alice_headers, bean_id):
    resp = client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={"freezing_storage_type": "fridge"})
    assert resp.status_code == 422


def test_frozen_notes_length_is_capped(client, alice_headers, bean_id):
    resp = client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={"frozen_notes": "x" * 1001})
    assert resp.status_code == 422


def test_unfreeze_before_freeze_rejected_on_create(client, alice_headers, bean_id):
    resp = client.post(
        f"/beans/{bean_id}/lots",
        headers=alice_headers,
        json={"freeze_date": "2026-07-10", "unfreeze_date": "2026-07-09"},
    )
    assert resp.status_code == 422


def test_unfreeze_before_stored_freeze_rejected_on_patch(client, alice_headers, bean_id):
    # The PATCH only sends unfreeze_date; the check must compare it with the stored freeze_date.
    lot_id = client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={"freeze_date": "2026-07-10"}).json()["id"]
    assert client.patch(f"/lots/{lot_id}", headers=alice_headers, json={"unfreeze_date": "2026-07-09"}).status_code == 422
    # Same day is fine: frozen and taken out the same day.
    assert client.patch(f"/lots/{lot_id}", headers=alice_headers, json={"unfreeze_date": "2026-07-10"}).status_code == 200


def test_unfreeze_without_freeze_rejected(client, alice_headers, bean_id):
    # An "unfrozen" bag that was never frozen is incoherent data.
    resp = client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json={"unfreeze_date": "2026-07-10"})
    assert resp.status_code == 422

    # Clearing only freeze_date would leave the stored unfreeze_date orphaned...
    lot_id = client.post(f"/beans/{bean_id}/lots", headers=alice_headers, json=FREEZING).json()["id"]
    assert client.patch(f"/lots/{lot_id}", headers=alice_headers, json={"freeze_date": None}).status_code == 422
    # ...while clearing both together is fine.
    resp = client.patch(f"/lots/{lot_id}", headers=alice_headers, json={"freeze_date": None, "unfreeze_date": None})
    assert resp.status_code == 200


def _lot(client, headers, bean_id, **fields):
    return client.post(f"/beans/{bean_id}/lots", headers=headers, json=fields).json()


def test_manual_freeze_gets_a_code_and_clearing_the_date_drops_it(client, alice_headers, bean_id):
    # Every lot with a freeze date carries a code, wherever the date was set.
    created = _lot(client, alice_headers, bean_id, freeze_date="2026-12-01")
    assert len(created["frozen_id"]) == 6

    plain = _lot(client, alice_headers, bean_id)
    assert plain["frozen_id"] is None
    patched = client.patch(f"/lots/{plain['id']}", headers=alice_headers, json={"freeze_date": "2026-12-01"}).json()
    assert len(patched["frozen_id"]) == 6

    # Unfreezing keeps the code (the bag still has it written on it)...
    unfrozen = client.patch(f"/lots/{plain['id']}", headers=alice_headers, json={"unfreeze_date": "2026-12-05"}).json()
    assert unfrozen["frozen_id"] == patched["frozen_id"]
    # ...but clearing the freeze date means it was never frozen, so the code goes.
    cleared = client.patch(f"/lots/{plain['id']}", headers=alice_headers, json={"freeze_date": None, "unfreeze_date": None}).json()
    assert cleared["frozen_id"] is None


def test_freeze_in_portions_keeps_the_rest_in_the_lot(client, alice_headers, bean_id):
    lot = _lot(client, alice_headers, bean_id, roast_date="2026-11-28", weight_grams=250, price="18.00")
    resp = client.post(
        f"/lots/{lot['id']}/freeze",
        headers=alice_headers,
        json={"freeze_date": "2026-12-01", "freezing_storage_type": "vacuum_sealed", "portions": [100, 100]},
    )
    assert resp.status_code == 200
    original, *portions = resp.json()

    # The lot keeps the 50 g not frozen, with its share of the price, and stays open.
    assert original["id"] == lot["id"]
    assert original["weight_grams"] == 50
    assert original["price"] == "3.60"
    assert original["freeze_date"] is None and original["frozen_id"] is None

    # Two new lots, frozen, each with its own code, copying the bag's dates.
    assert [p["weight_grams"] for p in portions] == [100, 100]
    assert [p["price"] for p in portions] == ["7.20", "7.20"]
    assert all(p["freeze_date"] == "2026-12-01" and p["freezing_storage_type"] == "vacuum_sealed" for p in portions)
    assert all(p["roast_date"] == "2026-11-28" for p in portions)
    assert len({p["frozen_id"] for p in portions}) == 2
    # The bag and its portions share one group.
    assert len({original["frozen_group_id"], *(p["frozen_group_id"] for p in portions)}) == 1

    assert len(client.get(f"/beans/{bean_id}/lots", headers=alice_headers).json()) == 3


def test_freezing_everything_turns_the_lot_into_the_first_portion(client, alice_headers, bean_id):
    lot = _lot(client, alice_headers, bean_id, weight_grams=300, price="10.00")
    original, *portions = client.post(
        f"/lots/{lot['id']}/freeze", headers=alice_headers, json={"freeze_date": "2026-12-01", "portions": [100, 100, 100]}
    ).json()

    # No empty lot left behind: the lot itself is the first frozen portion.
    assert original["id"] == lot["id"]
    assert original["weight_grams"] == 100 and original["freeze_date"] == "2026-12-01" and original["frozen_id"]
    # 10.00 / 3: the rounding cent stays with the lot, so the total is still 10.00.
    assert original["price"] == "3.34"
    assert [p["price"] for p in portions] == ["3.33", "3.33"]
    assert len(client.get(f"/beans/{bean_id}/lots", headers=alice_headers).json()) == 3


def test_freeze_without_price_keeps_prices_empty(client, alice_headers, bean_id):
    lot = _lot(client, alice_headers, bean_id, weight_grams=250)
    original, portion = client.post(
        f"/lots/{lot['id']}/freeze", headers=alice_headers, json={"freeze_date": "2026-12-01", "portions": [100]}
    ).json()
    assert original["price"] is None and portion["price"] is None


def test_refreezing_an_unfrozen_lot_reuses_its_group(client, alice_headers, bean_id):
    lot = _lot(client, alice_headers, bean_id, weight_grams=250)
    first = client.post(f"/lots/{lot['id']}/freeze", headers=alice_headers, json={"freeze_date": "2026-12-01", "portions": [250]}).json()[0]
    client.patch(f"/lots/{lot['id']}", headers=alice_headers, json={"unfreeze_date": "2026-12-05"})

    original, portion = client.post(
        f"/lots/{lot['id']}/freeze", headers=alice_headers, json={"freeze_date": "2026-12-06", "portions": [100]}
    ).json()
    assert portion["frozen_group_id"] == first["frozen_group_id"] == original["frozen_group_id"]


@pytest.mark.parametrize(
    ("lot_fields", "portions", "status"),
    [
        ({"weight_grams": 250, "is_finished": True}, [100], 409),  # finished bag
        ({"weight_grams": 250, "freeze_date": "2026-12-01"}, [100], 409),  # already in the freezer
        ({}, [100], 422),  # no weight to split
        ({"weight_grams": 250}, [200, 100], 422),  # portions add up to more than the bag
        ({"weight_grams": 250}, [0], 422),  # empty portion
        ({"weight_grams": 250}, [], 422),  # no portions
    ],
)
def test_freeze_rejections(client, alice_headers, bean_id, lot_fields, portions, status):
    lot = _lot(client, alice_headers, bean_id, **lot_fields)
    resp = client.post(f"/lots/{lot['id']}/freeze", headers=alice_headers, json={"freeze_date": "2026-12-01", "portions": portions})
    assert resp.status_code == status
    # Nothing was split on a rejection.
    assert len(client.get(f"/beans/{bean_id}/lots", headers=alice_headers).json()) == 1


def test_only_the_buyer_can_freeze_a_lot(client, alice_headers, bob_headers, bean_id):
    lot = _lot(client, alice_headers, bean_id, weight_grams=250)
    resp = client.post(f"/lots/{lot['id']}/freeze", headers=bob_headers, json={"freeze_date": "2026-12-01", "portions": [100]})
    assert resp.status_code == 403


def test_find_lot_by_bag_code(client, alice_headers, bob_headers, bean_id):
    lot = _lot(client, alice_headers, bean_id, weight_grams=150, freeze_date="2026-12-01")
    code = lot["frozen_id"]

    # Any user can look a code up, and gets the lot with its coffee (for the search card).
    resp = client.get("/lots", headers=bob_headers, params={"frozen_id": code})
    assert resp.status_code == 200
    [found] = resp.json()
    assert found["id"] == lot["id"]
    assert found["bean"]["name"] == "Guji"
    assert found["bean"]["roaster"]["name"] == "Nomad"

    # Typed back from a handwritten label: case and surrounding spaces do not matter.
    assert [hit["id"] for hit in client.get("/lots", headers=alice_headers, params={"frozen_id": f" {code.upper()} "}).json()] == [
        lot["id"]
    ]


def test_unknown_bag_code_returns_an_empty_list(client, alice_headers):
    assert client.get("/lots", headers=alice_headers, params={"frozen_id": "zzzzzz"}).json() == []


def test_lot_lookup_needs_a_code(client, alice_headers):
    # /lots is a lookup, not a listing of every lot.
    assert client.get("/lots", headers=alice_headers).status_code == 422
