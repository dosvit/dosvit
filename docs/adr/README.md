# Architecture decision records

These records document the accepted architectural decisions and implementation
constraints for the DOSVIT platform.

An accepted ADR is changed by adding a superseding ADR, not by silently
rewriting the original decision. Items under **Required proof** remain delivery
work even though the direction is accepted.

| ADR | Decision |
|---|---|
| [0001](0001-monorepo-and-deployables.md) | Bun/Turborepo modular monolith and deployables |
| [0002](0002-static-nuxt-composition-and-ui-foundations.md) | Static Nuxt features, shadcn-vue public UI, Nuxt UI admin |
| [0003](0003-schema-first-orpc.md) | Schema-first oRPC boundary |
| [0004](0004-database-per-municipality.md) | Platform database plus database per municipality |
| [0005](0005-logto-identity.md) | Self-hosted Logto and local actor projection |
| [0006](0006-files-and-images.md) | S3-compatible objects and Imagor |
| [0007](0007-inngest-jobs.md) | Inngest background jobs |
| [0008](0008-notification-delivery.md) | Feature-owned notifications and SMTP delivery |
| [0009](0009-photon-geocoding.md) | Self-hosted Photon geocoding |
| [0010](0010-tiptap-rich-text.md) | Tiptap and server sanitation |
| [0011](0011-meilisearch-projections.md) | Rebuildable Meilisearch projections |
| [0012](0012-ukrainian-localization.md) | Ukrainian-only initial localization |
| [0013](0013-victoria-observability.md) | OpenTelemetry and Victoria observability |
| [0014](0014-compose-and-kubernetes.md) | Compose development and Kubernetes production |
