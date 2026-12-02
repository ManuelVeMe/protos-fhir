<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Protos architecture
- Use TanStack server routes for the same-path FHIR proxy and server functions for cohort computation; this keeps FHIR credentials server-only on the supported runtime.
- Use standard fhir4 types and pure scoring functions with rule tests; clinical ranking must be independently verifiable.
- Keep synthetic preview fixtures separate from connected FHIR data and never claim preview mutations were saved to FHIR.
- Read and write browser cohort state through the shared validated cache; invalid or unavailable storage must fall back to a fresh cohort without altering clinical rules.
- Return and cache allowlisted computed cohort rows plus aggregate metrics, never FHIR Patient or workflow resources; detailed records are fetched separately to minimise data exposure.
- Share the FHIR method/path allowlist between the proxy and server readers; forbidden requests fail before credentials or upstream calls.
- Classify only the hypertension cohort (diagnosis or RAS/thiazide/DHP prescription) in pure scoring code; non-cohort patients get no group so the worklist and its counts stay cohort-only.
- Quality measures (RAS adherence, BP control) are display-only and must never feed ranking; ranking uses clinical need alone.
- Render routes that read the browser cohort cache client-only (ssr: false); the server cannot see sessionStorage, so SSR would cause hydration mismatches.
- New patients get an auto MR identifier (system http://example.org/fhir/sid/protos-mr, MR- + 8 digits) via newMrIdentifier; record numbers must exist on every created patient.
