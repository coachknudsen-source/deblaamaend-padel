-- 002 Træning (applied in Supabase as migration "padel_training", 2026-12-15)
-- Tables: padel_training_days (Rantz/City booked), padel_training_signups (ja/nej, ordered by created_at),
--         padel_training_bookers (max 2 per day), padel_tournaments (state jsonb, running/done),
--         padel_tournament_results (points/wins/draws/losses/bonus per player).
-- padel_players gained: guest boolean, sort_order int.
-- RPCs: padel_training_signup, padel_training_court, padel_training_booker, padel_add_guest,
--       padel_player_admin (rename/guest/delete/up/down; admin), padel_tournament_save, padel_tournament_get,
--       padel_tournament_delete; padel_data returns tdays/tsignups/tbookers/tournaments/tresults.
-- All tables: RLS on, no grants to anon/authenticated; access only through the SECURITY DEFINER functions.

-- padel_badminton (15 dec 2026): padel_players.sports text[] (padel/badminton), padel_tournaments.sport,
--   new RPCs padel_tournament_create(p_token,p_day,p_state,p_sport), padel_add_guest(p_token,p_name,p_sport),
--   padel_player_sports(p_token,p_player_id,p_sports). padel_data filters by me.sports:
--   matches only for padel; training days by weekday (monday = badminton); tournaments by sport.
-- padel_match_address (15 dec 2026): padel_matches.address; padel_save_match + padel_data include address.
-- padel_login_password_again (15 dec 2026): all players use a password again (first login sets it); admin resets via padel_update_player(p_reset_password).
-- padel_session_idle_4h (15 dec 2026): padel_auth expires sessions after 4 h inactivity (last_seen refreshed every 2 min).
-- padel_booking_details (16 dec 2026): training_days.door_code/price, players.phone, padel_training_payments; RPCs padel_training_details, padel_set_phone, padel_training_paid. padel_login search_path fixed to include extensions (pgcrypto).
-- padel_extra_training (16 dec 2026): training_days.extra/start_time/created_by; RPCs padel_training_add, padel_training_cancel. Padel = all non-Monday days.
-- padel_push (16 dec 2026): padel_push_subs/config/log (VAPID keys in padel_push_config), RPCs padel_push_subscribe/unsubscribe/status; edge function padel-push (verify_jwt=false, checks session itself).

-- padel_push_service_role_grants (16. dec): edge-funktionen padel-push kører som service_role,
-- som manglede SELECT på padel_-tabellerne (alle kald gav 401). Giver select på de tabeller den læser,
-- insert på padel_push_log og update(active) på padel_push_subs. anon/authenticated har stadig ingen rettigheder.

-- padel_calendar_feed (16. dec): padel_cal_tokens (hemmelig kalendernøgle pr. spiller, kun læseadgang til ICS-feedet,
-- kan ikke bruges til login) + padel_cal_link(p_token, p_reset). Edge-funktion padel-cal (verify_jwt false) serverer feedet.

-- padel_training_beer (16. dec): padel_training_days.beer_by (hvem tager øl med) + padel_training_beer(p_token, p_day, p_take).
-- Kun padel, kun kommende dage. Man kan ikke tage øllen fra en anden (admin kan). padel_data returnerer tdays.beer.
