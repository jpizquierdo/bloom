"""The web UI's page is revalidated on every visit, so an update is never hidden by a browser cache."""

from fastapi import FastAPI
from fastapi.testclient import TestClient

from bloom import main


def test_pages_are_revalidated_but_assets_are_not(tmp_path, monkeypatch):
    (tmp_path / "index.html").write_text("<!doctype html>")
    (tmp_path / "app.js").write_text("1")
    monkeypatch.setattr(main, "STATIC_DIR", tmp_path)
    app = FastAPI()
    main.mount_frontend(app)
    client = TestClient(app)

    # "/brews/3" is a client-side route, answered with index.html.
    for path in ("/", "/brews/3"):
        response = client.get(path, headers={"Accept": "text/html"})
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-cache"

    # Asset names are hashed, so the browser may keep them.
    assert "cache-control" not in client.get("/app.js").headers
