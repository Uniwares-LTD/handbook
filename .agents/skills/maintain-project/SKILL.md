---
name: maintain-project
description: "Adopts the Handbook in a repository or reconciles an existing integration: local guidance, source map, selected skills, tracking setup and organization access. Use when onboarding a repository, updating its Handbook integration, or setting up project tracking or team access."
---

# Maintain Project

Read [bootstrap](../../../docs/bootstrap.md), [onboarding](../../../docs/onboarding.md)
and [project ownership](../../../docs/project-guidance.md) at the task revision.

Inputs: the authorized destination, existing instructions and accepted adaptations,
canonical project documents, stack evidence and integration metadata. Inspect before
writing; an existing checkout or project link does not establish adoption authority.

For authorized local initialization or maintenance:

1. Resolve project identity and the canonical remote from repository evidence and the
   [hosting and migration policy](../../../docs/work-policy.md#repository-hosting-and-migration).
2. Reconcile guidance and the compact project-owned source map; link existing sources.
3. Select relevant technology skills; preserve local constraints and explain conflicts.
   Compare each accepted repository decision record with the Handbook rules being
   adopted. When the adoption reverses or narrows one, add a new decision record in the
   same change stating what changed, why and the Handbook rule it follows; on the earlier
   record change only its status and supersession link, then update any decision index.
   Where the repository keeps an approved local exception, change no record and report
   the exception and its approval. Never reverse a decision record silently.
4. Reconcile bootstrap files and native entrypoints following the README route.
   Use explicit sync; never overwrite customized wrappers or replace project AGENTS.md.
   For the shared reviewer, reconcile the copied helper and use source-aware
   sync and drift checks. Preserve consumer-owned reviewer roles.
   Use maintain-docs to start the adoption documents and offer the starter templates.
   After a Handbook change to copied text, carry it to every adopter under
   [the carry-over rule](../../../docs/onboarding.md#carry-copied-text-to-every-repository).
5. Run offline readiness/drift checks and the appropriate setup/check/doctor command.
   Keep baseline availability separate from advisory local readiness.
6. Report changes, provenance, checks, limitations and remaining human acceptance.
   List each superseded decision record with its successor, each approved local
   exception kept, and the records checked with no conflict.

External project creation or enrollment proposals are optional when relevant to the
user's goal. They are not required for local setup and grant no external-write authority.
Do not create projects, credentials, issues or backlogs to demonstrate this workflow.
Derived-project creation remains offline and copies only permitted bootstrap material.

Completion: local guidance, source-map routing and selected entrypoints are reconciled,
checks are reported honestly, and unresolved conflicts/unknowns have clear next actions.
Use existing documentation/learning/issue skills for subsequent focused maintenance.

## Organization-owned work tracking

When tracking setup is authorized, follow [project operations](../../../docs/project.md).
Resolve the repository organization, inventory accessible projects and accepted queues,
and distinguish missing access from no projects. On first selection offer reuse, dedicated
repository project or organization-wide project, defaulting to organization-wide. Ask the
issue language (English by default, or Persian) and confirm the durable branches proposed
from the repository's default and `_`-prefixed branches; record both in the repository
preferences declared in handbook.json. Retain later recorded choices.
Keep identity/mappings and policy references in consumer-owned tracking metadata.
Preview exact project/field/view/link changes and conflicts before applying authorized
operations; verify readback and disclose manual steps, including the browser-only
workflow configuration. Tracking setup is complete only when its setup acceptance in
project operations is met; otherwise report it as partial. Preserve custom content, permissions,
existing items and legacy queues. No demonstration issues or implicit migration.
Before a local workflow override, assess promoting the improvement to shared guidance;
record a local rationale when specialization is necessary. Shared publication is separate.

## Organization access

For team and permission inventory or setup, follow
[organization access](../../../docs/organization-access.md). Run its read-only access
check and report unknowns from missing Owner access or token scope. Present the gaps and an exact change
list; apply only the authorized list, read back by repeating the inventory and disclose
browser-only steps and partial setup. Report memberships but never add, remove or
promote people unless the human named them in the authorized list. Record the result
and exceptions where organization access directs.
