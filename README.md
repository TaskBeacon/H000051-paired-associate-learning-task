# H000051 Paired-Associate Learning Task

## Audit update, 2026-12-12

The final summary excludes practice. Accuracy includes timeouts as errors. Correct RT is unavailable without correct responses. Recognition order uses a separate seeded shuffle (salt 71). The four response positions are numbered. Earlier schedules and combined summaries differ.


Browser companion for the canonical `T000051-paired-associate-learning-task`.

## Contract

- Runtime: `psyflow-web`
- Variant: `html`
- TAPS contract: `v0.2.0`
- Canonical source: `T000051-paired-associate-learning-task`

## Preserved Flow

1. Instruction screen.
2. Practice list and two scored lists.
3. Each list presents study trials first, then four-choice recognition trials.
4. Practice trials include study/test feedback; list summaries report study accuracy, test accuracy, mean test RT, and timeouts.

## Development

Run shared runtime checks from `../psyflow-web`:

```bash
npm run typecheck
```
