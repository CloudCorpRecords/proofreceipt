# BUILD REPORT — proofreceipt

Clean-room rebuild of `proofslip` (Johnny-Z13/proofslip), a hosted
payment-receipt service. Hand-built for Publish Wave 42 (the
original Batch 7 build tree was deleted by the 2026-11-27 storage
cleanup; this tree was rebuilt from the surviving spec record and
parity fixture). Package: `@reneturcios/proofreceipt` 0.1.0,
registry name `io.github.CloudCorpRecords/proofreceipt`.

## Surface built

Kept captured surface: **4 tools** (the fixture authority —
`harness/fixtures/proofslip-tools-original.json`): create_receipt,
verify_receipt, check_status, signup. Served tool literals are the
fixture's objects verbatim (generated programmatically from the
fixture, never retyped); tools are registered via the MCP SDK
low-level Server API, not McpServer+zod.

## Wire

The fixture's `_source` pins the documented REST surface, and the
client implements exactly it, against `https://proofslip.ai`
(overridable via PROOFSLIP_API_URL, a labelled reconstruction):

- create_receipt → POST /v1/receipts (Bearer key required)
- verify_receipt → GET /v1/verify/<receipt_id> (public, no key)
- check_status → GET /v1/receipts/<receipt_id>/status (Bearer key)
- signup → POST /v1/auth/signup (creates the caller's own account
  and returns the API key the service issues for it)

The key comes from PROOFSLIP_API_KEY. create_receipt and
check_status fail locally naming the variable, before any request,
when it is unset — the original build's documented behaviour.
Successful response bodies pass through verbatim as the result
text; failures render as `proofreceipt error:` isError results.

## Hold history

proofreceipt was one of the eight Batch 7 builds whose tests live
under `tests/` plural in the original tree (the shape deferral).
This rebuild is generated in the standard factory shape with the
suite under `test/`, per REGATE-DECISIONS-2026-12-15.md §8.
