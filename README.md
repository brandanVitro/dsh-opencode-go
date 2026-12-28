# dsh-opencode-go

An OpenCode Go plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). It keeps Go inference on the subscription endpoints with a stable session ID, refreshes the Go model catalog into your DSH profile, and shows your Go usage windows in the plugin page.

## What it does

- **Keeps Go traffic on Go endpoints.** Every request to the `opencode-go` routes is checked against `https://opencode.ai/inference|zen/go/...`. A base URL that would silently send subscription traffic to Console pay-as-you-go billing is rejected before the request leaves DSH.
- **Sends a stable session ID.** Each conversation call carries an `x-opencode-session` header built from the DSH session ID, so OpenCode treats one DSH conversation as one Go session. Standalone probes get a one-off random ID instead.
- **Refreshes the subscription catalog.** Reads the public Go model list and writes the eligible models into the current profile, using DSH's own adapters.
- **Shows usage.** Reports the five-hour, weekly and monthly Go usage windows with reset times.

## Requirements

- DeepSeek Harness `^0.4.0-rc.1` (declared as `engines.dsh`; verified against `0.4.0-rc.1`).
- An OpenCode Go subscription and its API key.
- No additional libraries. The package uses only Node built-ins and the DSH runtime it is mounted into.

## Install

For the web app, run the following command and restart DSH. Substitute your profile name for `web` if needed.

```sh
dsh plugin --profile web add github:brandanVitro/dsh-opencode-go
```

To pin a version, append `#` and the full commit hash to the repository name. To install a checkout instead, replace the repository name with the absolute path to the checkout. You can also use **Plugins → Add plugin** in the web app.

## First run

1. Open **Plugins → Installed → OpenCode Go**. Check that the component is running.
2. Click **Refresh models**. A new profile gets three Go provider groups from the bundle. If your profile already defines providers, a refresh adds any missing Go groups and preserves unrelated providers. The public catalog needs no key.
3. Save your OpenCode Go API key in DSH as `OPENCODE_GO_API_KEY`. Click **Show usage** to check access. The plugin reads the key at request time. Keep it out of your profile patches and repository.
4. Choose a Go model in the model picker. Installing the plugin leaves your default model and helper tasks unchanged.

For headless use, make `OPENCODE_GO_API_KEY` available in the process environment if the profile disables the DSH credential store. Select a Go model in the profile. The plugin page requires the web or desktop UI.

## Plugin page

Open **Plugins → Installed → OpenCode Go**.

- **Refresh models** reads the public Go catalog and updates the active profile's Go groups. It keeps only paid subscription chat models that are marked as not used for training. Models DSH already bundles keep their built-in adapters and their saved session routes; models DSH does not bundle are placed on the Chat Completions or Responses adapter when the catalog marks that protocol. The refresh stops and keeps your current models when it would remove the default model, empty a group, change a saved model's protocol, remove more than a quarter of the list, or when the catalog looks incomplete. It writes nothing when the list is already current.
- **Show usage** asks OpenCode Go for your usage windows. Only percentages and reset times are sent to the plugin page. The plugin never polls; press **Refresh usage** for a new snapshot.
- **The switch at the top of the page** turns the plugin off or on for this profile. Turning it off removes the panel, the URL check and the session header. The plugin leaves your saved key and explicit profile settings in place.

## Model routes

The plugin manages three provider groups in `llm-pi-ai`:

| Group | Protocol | Notes |
|---|---|---|
| `opencode-go` | each model's own protocol and endpoint | The built-in Go provider. |
| `opencode-go-chat` | `openai-completions` at `https://opencode.ai/inference/go/openai/v1` | For catalog models missing from DSH's bundled list. |
| `opencode-go-responses` | `openai-responses` at the same base URL | For catalog models that use the Responses protocol. |

All three reference `OPENCODE_GO_API_KEY`. The plugin never copies a URL, header, credential or unrelated setting out of a catalog listing.

## Limitations

- The refreshed list is only as good as the public Go catalog; model availability, prices and limits can change without notice.
- Models on the two extra groups can fail when the plugin is switched off, because they rely on the session header this plugin adds.
- `Refresh models` edits the current profile's configuration through DSH's config editor. If another change touches the same settings during a refresh, the refresh asks you to try again instead of overwriting it.
- Before removing the plugin, switch away from Go as your default model. Removing the bundle removes its built-in settings. Any overrides you saved in your profile remain.

## Tests

Run `node --test` from a checkout with Node 22 or later. The tests use synthetic data and need no key or network access.

## License

[MIT](LICENSE)
