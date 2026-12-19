# Explorer safety checks

`bun run verify` type-checks the models and runs [TLA-ts](https://tla-ts.com/llms.txt) locally. The actions change inputs, and the invariants call the application's TypeScript with those inputs. No live catalog, browser or external checker is required.

## Reproduce the comparison

Use a clean checkout of this PR with Node 26 and Bun (tested with 26.15.1 and 1.4.4). Commit `3ee891d` adds the checks to `37568df` without changing production code. Run these commands from the repository root. The first two checks **should fail**. The models, tests and lockfile stay the same on both sides.

```sh
git worktree add --detach ../or-free-before 3ee891d647445aa71d9af81e056ec7c302e04ff3
(cd ../or-free-before && bun install --frozen-lockfile && bun run verify)  # exit 12
(cd ../or-free-before && bun run test:run)                                 # exit 1
bun install --frozen-lockfile
bun run verify                                                            # exit 0
bun run test:run                                                          # exit 0
```

The script runs `tsc -p verification` then `tla 'verification/*.tla.ts' -frame -strictThrows -continue -noTE` with `tla@0.0.22`. `-frame` lists the inferred actions, domains and properties. `-continue` keeps exploring after a violation. To narrow a run, use e.g. `./node_modules/.bin/tla verification/providers.tla.ts -frame -strictThrows -continue -noTE`.

| Run | Generated | Distinct | States left on queues | Failing states | Vitest |
| --- | ---: | ---: | ---: | ---: | ---: |
| Before | 9,353 | 647 | 0 | 129 | 49 passed, 12 failed |
| Fixed | 9,333 | 647 | 0 | 0 | 61 passed |

Both runs exhausted each graph. The provider model generates 20 fewer successors because `toggleModel()` now returns early in the 20 newly ineligible states. Selecting first and refreshing later can still reach stale selections. The checker visits the same 36 provider states in both runs.

## Reproduce the failing states

Start each trace in the named model's initial state. The check runs after each call. `ProgramCode` locations in the raw output refer to generated TLA+, not TypeScript. Use the action names below to find the exports in `verification/*.tla.ts`; the last column gives the production decision sites at `37568df` (paths relative to `src/lib` unless specified).

| Invariant (failing states before → after) | Steps and observed failure | Production location |
| --- | --- | --- |
| [sharePreservesFilters](links.tla.ts#L62) (56 → 0) | `selectFacet("a,b")` or `selectFacet(" a ")` → share and restore. A single parameter splits or loses spaces, with either provider mode, with or without tools, for all seven sort keys. | `urlState.ts:52,108,126,152` |
| [configContainsOnlyFreeSelections](providers.tla.ts#L80) (20 → 0) | `refreshProviders("1","0")` → `toggleModel()` admits a conflicting ID to config. Either order of zero and `1` or `-1` fails, with or without `loadPrimary()` first. With the primary, `(-1,1)` and `(-1,-1)` also fail. Eligibility already fails before the toggle. | `orca.ts:134,178,196`, `openrouter.ts:168`, `opencode.ts:46` |
| [onlyConfirmedZeroIsFree](rates.tla.ts#L25) (3 → 0) | `externalCost(-1)`, `describePrice("$.08")`, or both → zero prompt and request still count as free. | `pricing.ts:48,136-143` |
| [selectionMatchesPolicy](selection.tla.ts#L30) (30 → 0) | `reportContext("0")` → `setStrict(true)` admits an invalid provider. Also `""`, `"unknown"`, `"-1"`, `"1.5"`, for today or tomorrow and each pricing combination that otherwise admits the model. | `models.ts:73,152` |
| [knownPricesFirstAndOrdered](sort.tla.ts#L19) (11 → 0) | `insertRate("",0)` into `[2,0]` → unknown precedes known prices. Empty or `"unknown"` at index 0 or 1 fails with or without `reverse()`. `"-1"` fails at all three indices ascending. | `filterSort.ts:48,59-60` |
| [paidTierIsDecisive](sources.tla.ts#L52) (6 → 0) | `orca("variable-first")` supplies tiers `[-1,1]`. Assessment stops at `-1` and returns unverified instead of paid. With `openRouter("text")` first, merging can even return free. | `pricing.ts:73`, `openrouter.ts:168` |
| [mediaNeedsEvidence](sources.tla.ts#L57) (3 → 0) | `openRouter("audio")` → `modelsDev("text")` drops unpriced audio and returns free. Also fails with `orca("zero")` or `orca("variable-first")` between those steps. | `openrouter.ts:110-112`, `pricing.ts:118-130` |
| [zeroTextIsFree](sources.tla.ts#L61) (2 → 0) | `openRouter("text")` → `orca("variable-first")` → optionally `modelsDev("text")`. Text with a conflicting paid tier appears free. Both states also fail `paidTierIsDecisive`. | `pricing.ts:73`, `openrouter.ts:168` |
| [toolbarCanDisplaySort](toolbar.tla.ts#L46) (1 → 0) | `sortBy("prompt_price")` → no corresponding option, so the browser shows Newest. | `src/components/Toolbar.tsx:38-45,119` |

### Three states break two rules each

The combined run prints the first violated invariant per state. The three `sources` rules share a graph: the combined run prints 6 tier failures and 2 media failures. Checking the rules separately shows 6 tier, 3 media and 2 text failures in those **same eight states**. This gives 132 failing state/invariant pairs across nine rules, not 132 independent bugs. To repeat in either checkout, export one predicate at a time, keeping the actions and predicate bodies unchanged:

```sh
for rule in paidTierIsDecisive mediaNeedsEvidence zeroTextIsFree; do
  spec=$(mktemp verification/check-XXXXXX.ts)
  awk -v rule="$rule" '/^export function (paidTierIsDecisive|mediaNeedsEvidence|zeroTextIsFree)/ && !index($0,rule) {sub(/^export /,"")} {print}' verification/sources.tla.ts > "$spec"
  ./node_modules/.bin/tla "$spec" -frame -strictThrows -continue -noTE
  echo "$rule exit: $?"
  rm "$spec"
done
```

## Bounds and assumptions

These are eight independent finite state graphs, not their Cartesian product. Each starts from one state. The checker explores reachable states breadth-first without a step cutoff. Depth includes the initial state. The fixture has one ordinary ID, zero token prices, text output and no expiry unless overridden. Dates use 2026-02-09 UTC.

| Model | Distinct / depth | Inputs |
| --- | ---: | --- |
| [filters](filters.tla.ts) | 54 / 4 | Five rows expiring yesterday, today, in 30 or 31 days, or never. Three expiry modes × three moderation modes × minimum context 0 or 101–105. `filtersIntersect` passed both runs. |
| [links](links.tla.ts) | 112 / 5 | `text`, `a,b`, `a+b` or `" a "` × optional tools × seven sort keys × two provider modes, opposite fallback, query `a + b?`. |
| [providers](providers.tla.ts) | 36 / 4 | Two ORCA providers with request fees 0, 1 or -1 each × primary present/absent × selected/unselected. |
| [rates](rates.tla.ts) | 180 / 5 | Prompt 0, 1, -1, empty or null × request 0, 0.01 or unknown × external cost 0, 1 or -1 × description `$0`, `$0.08`, `$.08` or `1 USD`. |
| [selection](selection.tla.ts) | 192 / 6 | Context `8192`, `1`, `0`, `-1`, empty, `unknown`, `1.5` or null × yesterday/today/tomorrow × paid, strict and free-only flags. |
| [sort](sort.tla.ts) | 30 / 3 | Insert 0, 1, -1, empty or unknown at three positions in `[2,0]` × both directions. |
| [sources](sources.tla.ts) | 36 / 4 | OpenRouter and models.dev each pending/text/audio × ORCA pending, `[0]`, `[-1,1]` or `[1,-1]`. |
| [toolbar](toolbar.tla.ts) | 7 / 2 | All seven `SortKey` values. |

The policy assumes that a conflicting explicit alternate rate blocks verified-free status; an omitted alternate rate alone does not. A charge in the primary price data beats uncertainty. Strict mode requires a positive whole provider context. Unknown or variable prompt prices sort last in both directions.

- Source updates are atomic snapshots. The model calls the real adapter, merge, pricing, derivation and config functions. It represents the eligible-ID intersection from `src/App.tsx:42,109` and `src/components/ConfigGenerator.tsx:41-48` rather than mounting the app. The ORCA cache upgrade is covered by Vitest only.
- `links` substitutes ordered pairs for `URLSearchParams`, which the checker lacks. Vitest exercises native encoding for all five facet lists and checks legacy comma-separated links. `toolbar` inspects the stateless JSX once per key outside the state graph; the DOM test checks the selected value.
- The checks cover safety within these domains. They do not prove liveness, network or cache scheduling, React effects, Worker behavior, upstream billing accuracy, arbitrary input formats, or the whole application. A pass says nothing about properties that are not asserted.
