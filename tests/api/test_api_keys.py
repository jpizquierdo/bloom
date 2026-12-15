"""Personal API keys: creation, scopes, revocation, expiry, and what a key may never do."""

import hashlib
import hmac
from datetime import UTC, datetime, timedelta

import pytest

from bloom.core.config import get_settings
from bloom.db.models.api_key import ApiKey

PEPPER = "p" * 32


@pytest.fixture(autouse=True)
def pepper(monkeypatch):
    """Enable API keys for every test here."""
    settings = get_settings()
    monkeypatch.setattr(settings, "API_KEY_PEPPER", PEPPER)
    return settings


def _create(client, headers, **overrides):
    payload = {"name": "Home Assistant", "scopes": ["read"]}
    payload.update(overrides)
    return client.post("/api-keys", headers=headers, json=payload)


def _key_headers(client, headers, **overrides) -> dict:
    resp = _create(client, headers, **overrides)
    assert resp.status_code == 201, resp.text
    return {"Authorization": f"Bearer {resp.json()['key']}"}


def test_create_shows_secret_once_and_stores_only_an_hmac(client, db, alice_headers):
    resp = _create(client, alice_headers, scopes=["write", "read", "read"])
    assert resp.status_code == 201, resp.text
    body = resp.json()
    secret = body["key"]
    assert secret.startswith("bloom_")
    # The clear prefix is "bloom_" plus six random characters.
    assert body["prefix"] == secret[:12]
    assert body["scopes"] == ["read", "write"]  # deduplicated and sorted
    assert body["expires_at"] is None  # never expires
    assert body["last_used_at"] is None and body["revoked_at"] is None

    row = db.get(ApiKey, body["id"])
    assert row.token_hash == hmac.new(PEPPER.encode(), secret.encode(), hashlib.sha256).hexdigest()

    listed = client.get("/api-keys", headers=alice_headers).json()
    assert [k["id"] for k in listed] == [body["id"]]
    assert "key" not in listed[0]


def test_each_user_sees_only_their_own_keys(client, alice_headers, bob_headers):
    _create(client, alice_headers)
    assert client.get("/api-keys", headers=bob_headers).json() == []


def test_read_key_reads_as_its_owner_but_cannot_write(client, db, users, alice_headers):
    key = _key_headers(client, alice_headers)
    me = client.get("/auth/me", headers=key)
    assert me.status_code == 200
    assert me.json()["id"] == users["alice"].id
    assert client.get("/beans", headers=key).status_code == 200

    resp = client.post("/beans", headers=key, json={"name": "Kenya AA", "roaster": "Nomad"})
    assert resp.status_code == 403
    assert "write" in resp.json()["detail"]


def test_write_only_key_cannot_read(client, alice_headers):
    key = _key_headers(client, alice_headers, scopes=["write"])
    assert client.get("/beans", headers=key).status_code == 403


def test_write_key_creates_rows_owned_by_its_user(client, users, alice_headers):
    key = _key_headers(client, alice_headers, scopes=["read", "write"])
    resp = client.post("/beans", headers=key, json={"name": "Kenya AA", "roaster": "Nomad"})
    assert resp.status_code == 201, resp.text
    assert resp.json()["owner"]["id"] == users["alice"].id


def test_admin_key_has_no_admin_rights(client, admin_headers, bob_headers):
    # An admin session may edit bob's bean; the same admin's write key may not (owner-only writes).
    bean = client.post("/beans", headers=bob_headers, json={"name": "Kenya AA", "roaster": "Nomad"}).json()
    key = _key_headers(client, admin_headers, scopes=["read", "write"])
    assert client.patch(f"/beans/{bean['id']}", headers=key, json={"name": "Renamed"}).status_code == 403
    assert client.patch(f"/beans/{bean['id']}", headers=admin_headers, json={"name": "Renamed"}).status_code == 200
    # Admin-only routes refuse it too.
    assert client.get("/users", headers=key).status_code == 403
    assert client.post("/brew-methods", headers=key, json={"name": "V60", "category": "filter"}).status_code == 403


def test_key_cannot_manage_keys(client, alice_headers):
    key = _key_headers(client, alice_headers, scopes=["read", "write"])
    assert client.get("/api-keys", headers=key).status_code == 403
    assert _create(client, key).status_code == 403
    own_id = client.get("/api-keys", headers=alice_headers).json()[0]["id"]
    assert client.delete(f"/api-keys/{own_id}", headers=key).status_code == 403


def test_revoked_key_stops_working_and_stays_listed(client, alice_headers):
    key = _key_headers(client, alice_headers)
    key_id = client.get("/api-keys", headers=alice_headers).json()[0]["id"]
    assert client.delete(f"/api-keys/{key_id}", headers=alice_headers).status_code == 204
    assert client.get("/beans", headers=key).status_code == 401
    listed = client.get("/api-keys", headers=alice_headers).json()
    assert listed[0]["revoked_at"] is not None
    # Revoking again is a no-op.
    assert client.delete(f"/api-keys/{key_id}", headers=alice_headers).status_code == 204


def test_revoking_someone_elses_key_is_404(client, alice_headers, bob_headers):
    key_id = _create(client, alice_headers).json()["id"]
    assert client.delete(f"/api-keys/{key_id}", headers=bob_headers).status_code == 404


def test_overlapping_keys_rotate_independently(client, alice_headers):
    old = _key_headers(client, alice_headers, name="old")
    new = _key_headers(client, alice_headers, name="new")
    old_id = next(k["id"] for k in client.get("/api-keys", headers=alice_headers).json() if k["name"] == "old")
    client.delete(f"/api-keys/{old_id}", headers=alice_headers)
    assert client.get("/beans", headers=old).status_code == 401
    assert client.get("/beans", headers=new).status_code == 200


def test_expired_key_is_refused(client, db, alice_headers):
    soon = datetime.now(UTC) + timedelta(days=1)
    resp = _create(client, alice_headers, expires_at=soon.isoformat())
    assert resp.status_code == 201
    key = {"Authorization": f"Bearer {resp.json()['key']}"}
    assert client.get("/beans", headers=key).status_code == 200

    db.get(ApiKey, resp.json()["id"]).expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    assert client.get("/beans", headers=key).status_code == 401


def test_invalid_payloads_are_422(client, alice_headers):
    past = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    assert _create(client, alice_headers, expires_at=past).status_code == 422
    assert _create(client, alice_headers, expires_at="2030-01-01T00:00:00").status_code == 422  # no timezone
    assert _create(client, alice_headers, scopes=[]).status_code == 422
    assert _create(client, alice_headers, scopes=["admin"]).status_code == 422
    assert _create(client, alice_headers, name="   ").status_code == 422


def test_inactive_owner_key_is_refused(client, admin_headers, users, alice_headers):
    key = _key_headers(client, alice_headers)
    client.patch(f"/users/{users['alice'].id}", headers=admin_headers, json={"is_active": False})
    assert client.get("/beans", headers=key).status_code == 401


def test_password_change_does_not_end_keys(client, db, users, alice_headers):
    # Keys have their own lifecycle; only session JWTs are cut by a password change.
    from bloom.services import users_service

    key = _key_headers(client, alice_headers)
    users_service.set_password(db, db.merge(users["alice"]), "newpassword1")
    assert client.get("/beans", headers=key).status_code == 200
    assert client.get("/beans", headers=alice_headers).status_code == 401


def test_keys_work_with_local_login_disabled(client, pepper, monkeypatch, alice_headers):
    key = _key_headers(client, alice_headers)
    monkeypatch.setattr(pepper, "DISABLE_LOCAL_AUTH", True)
    assert client.get("/auth/me", headers=key).status_code == 200


def test_last_used_is_recorded(client, alice_headers):
    key = _key_headers(client, alice_headers)
    client.get("/beans", headers=key)
    assert client.get("/api-keys", headers=alice_headers).json()[0]["last_used_at"] is not None


def test_unknown_key_is_401(client, users):
    assert client.get("/beans", headers={"Authorization": "Bearer bloom_not-a-real-key"}).status_code == 401


def test_changing_the_pepper_invalidates_keys(client, pepper, monkeypatch, alice_headers):
    key = _key_headers(client, alice_headers)
    monkeypatch.setattr(pepper, "API_KEY_PEPPER", "q" * 32)
    assert client.get("/beans", headers=key).status_code == 401


def test_without_pepper_keys_are_disabled(client, pepper, monkeypatch, alice_headers):
    key = _key_headers(client, alice_headers)
    monkeypatch.setattr(pepper, "API_KEY_PEPPER", None)
    assert client.get("/beans", headers=key).status_code == 401
    assert client.get("/api-keys", headers=alice_headers).status_code == 404
    assert _create(client, alice_headers).status_code == 404
    assert client.get("/auth/config").json()["api_keys_enabled"] is False
