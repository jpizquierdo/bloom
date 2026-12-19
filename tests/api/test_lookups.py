"""Admin edit/delete of the shared lookup tables (brew_method, grinder)."""


def _bean_id(client, headers):
    return client.post("/beans", headers=headers, json={"name": "Kenya AA", "roaster": "Nomad"}).json()["id"]


# --- Admin gating -----------------------------------------------------------------


def test_non_admin_cannot_update_or_delete_brew_method(client, alice_headers, lookups):
    method_id = lookups["pourover"]["id"]
    assert client.patch(f"/brew-methods/{method_id}", headers=alice_headers, json={"name": "X"}).status_code == 403
    assert client.delete(f"/brew-methods/{method_id}", headers=alice_headers).status_code == 403


def test_non_admin_cannot_update_or_delete_grinder(client, alice_headers, lookups):
    grinder_id = lookups["grinder"]["id"]
    assert client.patch(f"/grinders/{grinder_id}", headers=alice_headers, json={"name": "X"}).status_code == 403
    assert client.delete(f"/grinders/{grinder_id}", headers=alice_headers).status_code == 403


# --- Create -----------------------------------------------------------------------


def test_admin_creates_moka_method_and_filter_category_is_gone(client, admin_headers):
    # "moka" must be allowed by both the schema Literal and the DB CHECK (a mismatch would 500).
    resp = client.post("/brew-methods", headers=admin_headers, json={"name": "Moka pot", "category": "moka"})
    assert resp.status_code == 201
    assert resp.json()["category"] == "moka"
    # "filter" was renamed to "pourover" (#149): the old value is now rejected.
    resp = client.post("/brew-methods", headers=admin_headers, json={"name": "Chemex", "category": "filter"})
    assert resp.status_code == 422


# --- Update -----------------------------------------------------------------------


def test_admin_updates_brew_method(client, admin_headers, lookups):
    resp = client.patch(
        f"/brew-methods/{lookups['pourover']['id']}",
        headers=admin_headers,
        json={"name": "V60 Switch", "category": "immersion", "default_ratio": "15.00"},
    )
    assert resp.status_code == 200
    method = resp.json()
    assert method["name"] == "V60 Switch"
    assert method["category"] == "immersion"
    assert method["default_ratio"] == "15.00"


def test_admin_updates_grinder(client, admin_headers, lookups):
    resp = client.patch(
        f"/grinders/{lookups['grinder']['id']}",
        headers=admin_headers,
        json={"name": "Niche Zero v2", "brand": "Niche"},
    )
    assert resp.status_code == 200
    assert resp.json()["name"] == "Niche Zero v2"
    assert resp.json()["brand"] == "Niche"


def test_rename_brew_method_to_existing_name_is_409(client, admin_headers, lookups):
    # brew_method.name is unique: renaming V60 onto the existing Espresso must conflict.
    resp = client.patch(
        f"/brew-methods/{lookups['pourover']['id']}",
        headers=admin_headers,
        json={"name": "Espresso"},
    )
    assert resp.status_code == 409


# --- Clearing nullable fields with null --------------------------------------------


def test_clear_brew_method_default_ratio_with_null(client, admin_headers, lookups):
    # default_ratio is nullable: an explicit null clears it (the pour-over method has one).
    resp = client.patch(
        f"/brew-methods/{lookups['pourover']['id']}",
        headers=admin_headers,
        json={"default_ratio": None},
    )
    assert resp.status_code == 200
    assert resp.json()["default_ratio"] is None


def test_clear_grinder_brand_and_notes_with_null(client, admin_headers):
    grinder = client.post(
        "/grinders",
        headers=admin_headers,
        json={"name": "Comandante C40", "brand": "Comandante", "notes": "hand grinder"},
    ).json()
    resp = client.patch(
        f"/grinders/{grinder['id']}",
        headers=admin_headers,
        json={"brand": None, "notes": None},
    )
    assert resp.status_code == 200
    assert resp.json()["brand"] is None
    assert resp.json()["notes"] is None


# --- Rejecting null on NOT NULL fields ---------------------------------------------


def test_reject_null_on_brew_method_required_fields(client, admin_headers, lookups):
    method_id = lookups["pourover"]["id"]
    for field in ["name", "category"]:
        resp = client.patch(f"/brew-methods/{method_id}", headers=admin_headers, json={field: None})
        assert resp.status_code == 422, f"{field} accepted a null"


def test_reject_null_on_grinder_required_fields(client, admin_headers, lookups):
    grinder_id = lookups["grinder"]["id"]
    resp = client.patch(f"/grinders/{grinder_id}", headers=admin_headers, json={"name": None})
    assert resp.status_code == 422, "name accepted a null"


# --- Delete semantics --------------------------------------------------------------


def test_delete_brew_method_in_use_is_409(client, admin_headers, alice_headers, lookups):
    bean_id = _bean_id(client, alice_headers)
    client.post(
        "/brews",
        headers=alice_headers,
        json={"bean_id": bean_id, "method_id": lookups["pourover"]["id"], "dose_grams": "15"},
    )
    # method_id is RESTRICT: a method used by a brew cannot be deleted.
    assert client.delete(f"/brew-methods/{lookups['pourover']['id']}", headers=admin_headers).status_code == 409
    # The unused espresso method deletes fine.
    assert client.delete(f"/brew-methods/{lookups['espresso']['id']}", headers=admin_headers).status_code == 204


def test_delete_grinder_in_use_unlinks_the_brew(client, admin_headers, alice_headers, lookups):
    bean_id = _bean_id(client, alice_headers)
    brew = client.post(
        "/brews",
        headers=alice_headers,
        json={
            "bean_id": bean_id,
            "method_id": lookups["pourover"]["id"],
            "dose_grams": "15",
            "grinder_id": lookups["grinder"]["id"],
        },
    ).json()
    assert brew["grinder_id"] == lookups["grinder"]["id"]

    # grinder_id is SET NULL: deleting a grinder in use succeeds and unlinks the brew.
    assert client.delete(f"/grinders/{lookups['grinder']['id']}", headers=admin_headers).status_code == 204
    after = client.get(f"/brews/{brew['id']}", headers=alice_headers).json()
    assert after["grinder_id"] is None


# --- Archive (is_active) -------------------------------------------------------------


def _archive(client, admin_headers, path, archived=True):
    resp = client.patch(path, headers=admin_headers, json={"is_active": not archived})
    assert resp.status_code == 200
    return resp.json()


def test_new_lookups_start_active_and_admin_can_archive_and_unarchive(client, admin_headers, lookups):
    method_path = f"/brew-methods/{lookups['pourover']['id']}"
    grinder_path = f"/grinders/{lookups['grinder']['id']}"
    assert lookups["pourover"]["is_active"] is True
    assert lookups["grinder"]["is_active"] is True

    assert _archive(client, admin_headers, method_path)["is_active"] is False
    assert _archive(client, admin_headers, grinder_path)["is_active"] is False
    # Archived rows are still listed (old brews need their names); the UI filters them.
    methods = client.get("/brew-methods", headers=admin_headers).json()
    assert {m["id"]: m["is_active"] for m in methods}[lookups["pourover"]["id"]] is False

    assert _archive(client, admin_headers, method_path, archived=False)["is_active"] is True
    assert _archive(client, admin_headers, grinder_path, archived=False)["is_active"] is True


def test_non_admin_cannot_archive(client, alice_headers, lookups):
    resp = client.patch(f"/grinders/{lookups['grinder']['id']}", headers=alice_headers, json={"is_active": False})
    assert resp.status_code == 403


def test_is_active_rejects_null(client, admin_headers, lookups):
    # is_active is NOT NULL: an explicit null is a 422, not "leave unchanged".
    for path in (f"/brew-methods/{lookups['pourover']['id']}", f"/grinders/{lookups['grinder']['id']}"):
        assert client.patch(path, headers=admin_headers, json={"is_active": None}).status_code == 422


def test_new_brew_cannot_use_archived_method_or_grinder(client, admin_headers, alice_headers, lookups):
    bean_id = _bean_id(client, alice_headers)
    _archive(client, admin_headers, f"/brew-methods/{lookups['espresso']['id']}")
    _archive(client, admin_headers, f"/grinders/{lookups['grinder']['id']}")

    resp = client.post(
        "/brews", headers=alice_headers, json={"bean_id": bean_id, "method_id": lookups["espresso"]["id"], "dose_grams": "18"}
    )
    assert resp.status_code == 422
    assert "archived" in resp.json()["detail"]

    resp = client.post(
        "/brews",
        headers=alice_headers,
        json={"bean_id": bean_id, "method_id": lookups["pourover"]["id"], "dose_grams": "15", "grinder_id": lookups["grinder"]["id"]},
    )
    assert resp.status_code == 422


def test_old_brew_with_archived_grinder_stays_readable_and_editable(client, admin_headers, alice_headers, lookups):
    bean_id = _bean_id(client, alice_headers)
    grinder_id = lookups["grinder"]["id"]
    brew = client.post(
        "/brews",
        headers=alice_headers,
        json={"bean_id": bean_id, "method_id": lookups["pourover"]["id"], "dose_grams": "15", "grinder_id": grinder_id},
    ).json()
    _archive(client, admin_headers, f"/grinders/{grinder_id}")
    _archive(client, admin_headers, f"/brew-methods/{lookups['pourover']['id']}")

    # Reading keeps the archived references.
    after = client.get(f"/brews/{brew['id']}", headers=alice_headers).json()
    assert after["grinder_id"] == grinder_id
    assert after["method_id"] == lookups["pourover"]["id"]

    # The edit form resends the unchanged grinder: that must not be rejected.
    resp = client.patch(f"/brews/{brew['id']}", headers=alice_headers, json={"grinder_id": grinder_id, "notes": "tweak"})
    assert resp.status_code == 200
    assert resp.json()["notes"] == "tweak"


def test_brew_update_cannot_switch_to_archived_grinder(client, admin_headers, alice_headers, lookups):
    bean_id = _bean_id(client, alice_headers)
    brew = client.post(
        "/brews", headers=alice_headers, json={"bean_id": bean_id, "method_id": lookups["pourover"]["id"], "dose_grams": "15"}
    ).json()
    old = client.post("/grinders", headers=admin_headers, json={"name": "Old hand grinder"}).json()
    _archive(client, admin_headers, f"/grinders/{old['id']}")

    resp = client.patch(f"/brews/{brew['id']}", headers=alice_headers, json={"grinder_id": old["id"]})
    assert resp.status_code == 422
    # A grinder that doesn't exist is a 404 (the update path used not to check at all).
    assert client.patch(f"/brews/{brew['id']}", headers=alice_headers, json={"grinder_id": 99999}).status_code == 404


def test_recipe_create_and_update_respect_archived(client, admin_headers, alice_headers, lookups):
    bean_id = _bean_id(client, alice_headers)
    recipe = client.post(
        f"/beans/{bean_id}/recipes",
        headers=alice_headers,
        json={"name": "Daily", "method_id": lookups["pourover"]["id"], "dose_grams": "15", "grinder_id": lookups["grinder"]["id"]},
    ).json()
    _archive(client, admin_headers, f"/brew-methods/{lookups['pourover']['id']}")
    _archive(client, admin_headers, f"/grinders/{lookups['grinder']['id']}")

    # New recipe with the archived method: rejected.
    resp = client.post(
        f"/beans/{bean_id}/recipes",
        headers=alice_headers,
        json={"name": "New", "method_id": lookups["pourover"]["id"], "dose_grams": "15"},
    )
    assert resp.status_code == 422

    # Editing the old recipe while resending its archived method/grinder: allowed.
    resp = client.patch(
        f"/recipes/{recipe['id']}",
        headers=alice_headers,
        json={"name": "Daily v2", "method_id": lookups["pourover"]["id"], "grinder_id": lookups["grinder"]["id"]},
    )
    assert resp.status_code == 200

    # Switching it to another archived method: rejected; to an active one: fine.
    _archive(client, admin_headers, f"/brew-methods/{lookups['espresso']['id']}")
    assert client.patch(f"/recipes/{recipe['id']}", headers=alice_headers, json={"method_id": lookups["espresso"]["id"]}).status_code == 422
    _archive(client, admin_headers, f"/brew-methods/{lookups['espresso']['id']}", archived=False)
    assert client.patch(f"/recipes/{recipe['id']}", headers=alice_headers, json={"method_id": lookups["espresso"]["id"]}).status_code == 200


def test_brew_from_recipe_with_archived_grinder_is_rejected_unless_overridden(client, admin_headers, alice_headers, lookups):
    bean_id = _bean_id(client, alice_headers)
    recipe = client.post(
        f"/beans/{bean_id}/recipes",
        headers=alice_headers,
        json={"name": "Daily", "method_id": lookups["pourover"]["id"], "dose_grams": "15", "grinder_id": lookups["grinder"]["id"]},
    ).json()
    _archive(client, admin_headers, f"/grinders/{lookups['grinder']['id']}")

    # The snapshot would copy the archived grinder: a new brew can't use it.
    assert client.post(f"/recipes/{recipe['id']}/brews", headers=alice_headers, json={}).status_code == 422
    # Overriding the grinder with null (what the UI sends once it drops the archived choice) works.
    resp = client.post(f"/recipes/{recipe['id']}/brews", headers=alice_headers, json={"grinder_id": None})
    assert resp.status_code == 201
    assert resp.json()["grinder_id"] is None
