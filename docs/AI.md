# AI assistants (MCP)

Bloom serves an [MCP](https://modelcontextprotocol.io) server at `/mcp`, so an assistant can work
with your coffee log in plain language:

- *"What coffees do I have open?"*
- *"How did I brew the Guji last time? It came out sour, what should I change?"*
- *"I just made a V60 with it: 15 g, 250 g of water, 45 seconds of pre-infusion, 3 minutes in
  total. A 4."*
- *"Save that one as a recipe."*
- *"Add this coffee"*, with a photo of the bag. It shows you what it read before saving it.

| Tool | Scope | Purpose |
|------|-------|---------|
| `find_coffees` | `read` | Search by coffee or roaster name; open or frozen ones |
| `get_coffee` | `read` | One coffee with its lots and recipes |
| `list_brews` | `read` | Brews with ratio, extraction, diagnostics and your tasting; yours by default |
| `get_brewing_options` | `read` | Available methods and grinders |
| `log_brew` | `write` | Log a brew, from scratch or from a recipe |
| `rate_brew` | `write` | Add your tasting of a brew, once per brew |
| `save_recipe` | `write` | Save a recipe, by copying a brew or from scratch |
| `add_coffee` | `write` | Add a coffee and your bag of it |
| `add_lot` | `write` | Add a new bag of a coffee that is already there |

No tool edits or deletes anything: fix a mistake in the web UI.

## Set up Bloom

1. Set `API_KEY_PEPPER` (`openssl rand -hex 32`), if you have not already. Without it API keys are
   disabled.
2. Unless the assistant connects through `localhost`, set `FASTAPI_PUBLIC_URL` to the address it
   uses. An address on your network works too: `http://192.168.1.50:8000`.
3. Restart Bloom, then create a key under **API keys** in the user menu. `read` can only look things
   up; add `write` to log brews and tastings, and to add recipes and coffees. The assistant acts as you.

## Claude Code

```bash
claude mcp add --transport http bloom https://bloom.example.com/mcp \
  --header "Authorization: Bearer bloom_..."
```

This adds Bloom only for the folder you run it in. `--scope user` adds it everywhere, but then
Bloom's tools also show up while you work on unrelated projects. Claude Code keeps the key in plain
text in its own configuration. Check the connection with `/mcp`.

### From your phone, with a folder of its own

[Remote Control](https://code.claude.com/docs/en/remote-control) lets the Claude app drive a Claude
Code session that runs on your machine. The session reaches Bloom over your own network, so Bloom
does not have to be on the internet. On a machine that stays on, a folder used only for this keeps
it apart from your other projects.

1. Create the folder (`mkdir -p ~/barista/.claude && cd ~/barista`) and add Bloom from inside it
   with the command above.

2. Tell the assistant its job in `CLAUDE.md`, with your own time zone. A brew time sent without a
   zone is stored as UTC.

   ```markdown
   You are my coffee assistant. Use the Bloom tools and keep answers short: I read them on my phone.

   My time zone is Europe/Madrid. For relative times ("half an hour ago", "this morning at 9"),
   run `date` and send the time with its UTC offset.
   ```

3. In `.claude/settings.json`, allow Bloom's tools, so it does not ask every time, and pick a small,
   fast model, which should be enough to look things up and log brews:

   ```json
   {
     "model": "haiku",
     "effortLevel": "medium",
     "autoCompactWindow": 130000,
     "permissions": { "allow": ["mcp__bloom__*", "Bash(date:*)"] }
   }
   ```

   `autoCompactWindow` makes a long conversation summarise itself before it grows past 100,000 tokens,
   where Haiku gets more expensive. Claude Code does it some 33,000 tokens early, hence the 130,000. Do
   not go much lower: a Remote Control conversation already starts at around 65,000.

   For advice on a brew, or if it mixes up coffees or amounts, switch that conversation to a larger
   model with `/model sonnet`.

4. Run `claude` once in the folder to trust it, check `/mcp`, and exit.

5. Run it as a systemd user service, so it starts with the machine and comes back if it stops.
   `dontAsk` refuses anything you have not allowed instead of asking:

   ```bash
   mkdir -p ~/.config/systemd/user
   cat > ~/.config/systemd/user/barista.service <<EOF
   [Unit]
   Description=Coffee assistant (Claude Code Remote Control)

   [Service]
   WorkingDirectory=%h/barista
   ExecStart=$(command -v claude) remote-control --name Barista --permission-mode dontAsk
   Restart=always
   RestartSec=60

   [Install]
   WantedBy=default.target
   EOF

   systemctl --user daemon-reload
   systemctl --user enable --now barista
   sudo loginctl enable-linger "$USER"   # keep it running while you are logged out
   ```

"Barista" then shows up in the Claude app. If it does not, read the log with
`journalctl --user -u barista`; the usual causes are a folder you have not trusted (step 4) and an
expired login.

The Claude login ends after a while, even if you use it every day. `claude auth status --text` shows
the date. To renew it, run `claude auth login` and then `systemctl --user restart barista`.

To start a conversation from scratch, send `/clear`: the log lives in Bloom, so nothing is lost.

## Other assistants

Any MCP client works if it supports **Streamable HTTP** and can send an `Authorization: Bearer
bloom_...` header. OAuth is not supported, so clients that require it cannot connect.

With a local model, the model server alone (Ollama, for example) is not enough: you also need an
application that speaks MCP, such as Open WebUI or LM Studio, and a model that supports tool
calling. These have not been tested with Bloom; reports are welcome.

## Troubleshooting

| Answer | Likely cause |
|--------|--------------|
| `401` | The key is wrong, expired or revoked, or `API_KEY_PEPPER` is unset or has changed. |
| `421` | The address does not match `FASTAPI_PUBLIC_URL`. |
| `404` or `405` | This version of Bloom has no MCP server yet, or the URL does not end in `/mcp`. |
| Tools missing | The key lacks the `read` or `write` scope. |
