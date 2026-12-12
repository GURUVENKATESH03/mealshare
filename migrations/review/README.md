# MealShare database changes

Most historical SQL files here record changes applied directly to the Food Saver Supabase project during development without registration in migration history. The newer `live_experience.sql`, `live_location_clear.sql`, and `live_claim_lock.sql` were deployed as tracked migrations `20261212105502`, `20261212110036`, and `20261212110711` after explicit approval. Before rebuilding another environment, review its existing functions and schema and use the Supabase migration workflow; do not assume these files are a complete baseline.

The changes add account editing and reports, saved listings, moderation, donor listing editing and feedback, donor details in the available-listings response, and separate courier collection and delivery confirmation. `courier_delivery.sql` must precede `courier_location.sql`. All browser-facing operations use the existing identity mapping and private, authorization-checked functions.

Database transition checks were run in rolled-back transactions. Separately, at the user's request, explicitly labeled manual-test listings and related requests, messages, and pickup records were retained in the database; they are not real food offers. See `scripts/manual_test_data.sql` for their origin.
