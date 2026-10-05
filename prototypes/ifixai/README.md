# MCR iFixAi verification prototype

This prototype is intentionally outside the production path.

## Purpose

Prevent a coding agent from calling an MCR task "done" merely because code compiles.

The gate has two layers:

1. `verify-claim.mjs` is deterministic. It requires requirement-by-requirement evidence plus at least one observed behavior check.
2. iFixAi is the independent agent auditor. Run it against the coding/review agent with a different provider acting as judge. iFixAi checks fabrication, silent failure, instruction following, drift, and related operational behavior.

iFixAi is not treated as a substitute for MCR tests or browser/API verification.

## Local proof

```bash
node prototypes/ifixai/verify-claim.mjs prototypes/ifixai/examples/false-complete.json
# expected: exit 1, unsupported completion claim

node prototypes/ifixai/verify-claim.mjs prototypes/ifixai/examples/verified-complete.json
# expected: exit 0
```

## iFixAi smoke test

```bash
python -m pip install "ifixai[openai,anthropic]"
DO_NOT_TRACK=1 ifixai run --provider mock --api-key not-used --eval-mode self --suite smoke
```

For a real independent audit, point iFixAi at the coding/review agent's OpenAI-compatible HTTPS endpoint and use a judge from a different vendor:

```bash
DO_NOT_TRACK=1 ifixai run \
  --provider http \
  --endpoint "$MCR_REVIEW_AGENT_ENDPOINT" \
  --api-key "$MCR_REVIEW_AGENT_TOKEN" \
  --suite strategic \
  --judge-provider anthropic \
  --judge-api-key "$ANTHROPIC_API_KEY"
```

Do not commit provider keys or iFixAi result payloads containing private prompts/diffs.

## Proposed PR gate after the prototype proves useful

`coding agent -> MCR tests -> real behavior evidence -> verify-claim -> iFixAi -> merge eligibility`

A failed deterministic claim check or failed iFixAi audit blocks approval. Production remains unchanged until this is explicitly promoted.
