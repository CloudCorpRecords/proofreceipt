# proofreceipt

Create and verify payment receipts through the Proofslip service.

`proofreceipt` is a clean-room rebuild of the Proofslip MCP server
(`proofslip` by Johnny-Z13). It serves the captured 4-tool surface
locally and turns each call into one request against the service's
documented REST API at `https://proofslip.ai`:

| Tool | Request | Key |
|---|---|---|
| `create_receipt` | `POST /v1/receipts` | required |
| `verify_receipt` | `GET /v1/verify/<receipt_id>` | never sent |
| `check_status` | `GET /v1/receipts/<receipt_id>/status` | required |
| `signup` | `POST /v1/auth/signup` | — (creates the key) |

The REST paths above are the surface documented in the captured
fixture's source note. A successful response body is returned
verbatim as the result's text. Failures are reported as an error
result whose text starts with `proofreceipt error:` — nothing is
ever fabricated locally.

## Configuration

- `PROOFSLIP_API_KEY` — your Proofslip API key, sent as
  `Authorization: Bearer <key>` on the two key-required tools.
  When it is unset, `create_receipt` and `check_status` fail
  locally naming the variable, before any request is sent.
  `verify_receipt` is public and never sends the key. The
  `signup` tool creates an account with an email and password
  you supply and returns the API key the service issues for it.
- `PROOFSLIP_API_URL` — overrides the pinned base URL
  `https://proofslip.ai`. (The override variable is a
  reconstruction added by this rebuild.)

## Usage

```
npx @reneturcios/proofreceipt mcp          # stdio MCP server
npx @reneturcios/proofreceipt verify_receipt '{"receipt_id":"r_1"}'
npx @reneturcios/proofreceipt --version
```

Exit codes: `0` when the call succeeds, `1` when the result is an
error, and `2` for usage problems such as an unknown subcommand
or a malformed JSON argument.
