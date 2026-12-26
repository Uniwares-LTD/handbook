<!-- Fill in what you know; delete sections that don't apply. -->

## Outcome

What changed and why. Link related work with ordinary references (for example
"Related to #123"), not closing keywords.

## Decision Card

Verified: head SHA, deployed SHA when deployed, checks with pass counts, live result.
Open decision: options with a recommendation, or "None".
Merge order: dependencies and deploy order, or "Independent".

## Verification

Checks run, read-only review, documentation impact and known limitations.
Cite the head SHA each result belongs to. Label simulated proof as simulated.

### Not run

Each check not run, with the reason, or "None".

### Accepted gaps

Each known limit that remains after merge, its risk and a link to the reviewer's
written acceptance ("pending" until accepted), or "None".

## Before and after (optional)

Same screen, data and viewport on both sides. Attach images through GitHub, without
personal or secret data; never commit them. Backend changes use a before and
after numbers table. Remove if unused.

## Test flow (optional)

Follow Manual QA plans in `docs/guidance/engineering.md` at the retained Handbook
revision. For a heavy flow, identify setup owners and prerequisites. For
records-only verification, name the authorized verifier.

Name the environment, role, entry point, action or supported command, expected
observable result, and acceptance criterion. Mark steps the environment cannot
exercise as unverified. Remove this section if unused.

## Deployment

Before deployment: steps, migrations or configuration, or "None".
After deployment: checks that confirm the live outcome, or "None". Merging is not deployment.

## Policy approval

Admin approval is required for handbook policy changes before merge.

Operator intervention: none.
