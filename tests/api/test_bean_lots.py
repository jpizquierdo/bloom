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
